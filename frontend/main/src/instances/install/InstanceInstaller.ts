/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Installation / mise à jour d'une instance (un canal) à partir du latest.yml :
 * une entrée = un provider, dans l'ordre game-base → game-details.
 * Chaque entrée réussie est enregistrée dans l'état de l'installation : une
 * synchronisation interrompue reprend où elle s'est arrêtée.
 */

import fs from "fs";
import path from "path";

import type {
  Channel,
  GamePlatform,
  InstanceSyncProgress,
  InstanceSyncResult,
  ReleaseEntry,
} from "@shared/types";

import { type Lang, type Translate, translator } from "../../lib/errors/messages.js";
import { isPathInside } from "../../lib/fs/paths.js";
import { entryDirectory, entryDirectoriesForEntry, installPathsForEntry } from "../local/instance-paths.js";
import {
  buildRow,
  type InstanceInspector,
  TIERS,
} from "../local/InstanceInspector.js";
import { locateSteamGame, type SteamGame } from "../local/steam/steam-library.js";
import type { ParamResolver } from "../remote/ParamResolver.js";
import { listFiles, removeWithPlan } from "./files/fs-ops.js";
import { commitStaged } from "./files/staging.js";
import { abandonEntryBackup, beginEntryBackup, clearRollbacks, discardEntryBackup, type EntryBackup, finishEntryBackup } from "./files/rollback.js";
import {
  clearGameSourceDir,
  DEPOT_DIR,
  GameSourceError,
  type GuideLanguage,
  readGameSourceDir,
  toSteamSourceIssue,
} from "./game-source.js";
import { clearDepotFileList, listedFiles, writeDepotFileList } from "./depot/depot-filelist.js";
import { HashCache } from "./files/hash-cache.js";
import { transfers } from "../../lib/net/transfer-control.js";
import { resumeInterruptedCommits } from "./files/staging.js";
import { appendInstallLog } from "./state/install-log.js";
import {
  readInstallState,
  readInstanceSettings,
  recordInstalledEntry,
  removeInstalledEntry,
} from "./state/install-store.js";
import { loadEntryContent } from "./files/local-content.js";
import { planEntryUpdate } from "./files/preserve.js";
import { ArchiveCache } from "./providers/archive-cache.js";
import { depotSteamProvider, hashProvider, steamLibraryProvider } from "./providers/hash.js";
import {
  thunderstoreProvider,
  thunderstoreUninstall,
} from "./providers/thunderstore.js";
import { nexusProvider, nexusUninstall } from "./providers/nexus.js";
import { curseforgeProvider, curseforgeUninstall } from "./providers/curseforge.js";
import type { InstallIO, Provider, Uninstaller } from "./providers/types.js";
import { zipProvider } from "./providers/zip.js";
import { emptyProvider } from "./providers/empty.js";
import { errorText, errorTexts, LocalizedError } from "../../lib/errors/localized-error.js";
import { asDiskFullError } from "../../lib/fs/disk-space.js";

const DEFAULT_PROVIDERS: Record<string, Provider> = {
  zip_url: zipProvider,
  empty: emptyProvider,
  hash_url: hashProvider,
  steam_library: steamLibraryProvider,
  depot_steam: depotSteamProvider,
  thunderstore_modpack_url: thunderstoreProvider,
  nexus_modpack_url: nexusProvider,
  curseforge_modpack_url: curseforgeProvider,
};

const DEFAULT_UNINSTALLERS: Record<string, Uninstaller> = {
  thunderstore_modpack_url: thunderstoreUninstall,
  nexus_modpack_url: nexusUninstall,
  curseforge_modpack_url: curseforgeUninstall,
  // Les autres types ne savent pas quels fichiers leur appartiennent : seul l'état est oublié.
};

export interface InstallerOptions {
  inspector: InstanceInspector;
  resolver: ParamResolver;
  platform: GamePlatform;
  io: InstallIO;
  providers?: Record<string, Provider>;
  uninstallers?: Record<string, Uninstaller>;
  /** Langue de l'interface (mode d'emploi Steam) ; défaut : français. */
  language?: () => Promise<GuideLanguage> | GuideLanguage;
  /** Clé API Nexus Mods du joueur (réglage local). */
  nexusApiKey?: () => Promise<string> | string;
  /** Clé API CurseForge du joueur (réglage local). */
  curseforgeApiKey?: () => Promise<string> | string;
  /** Ouvre une page externe (utilisée pour les téléchargements Nexus gratuits). */
  openExternal?: (url: string) => Promise<void>;
  /** Garder la version précédente d'une entrée mise à jour (rollback). Défaut : oui. */
  keepBackups?: () => Promise<boolean> | boolean;
  /** Retrouve le jeu dans la bibliothèque Steam du joueur (injectable pour les tests). */
  steamLocator?: (appId: number) => Promise<SteamGame | null>;
  /** Octets libres du disque contenant ce dossier (injectable pour les tests). */
  freeSpace?: (directory: string) => number;
}

export interface SyncOptions {
  /** Retélécharge aussi les fichiers modifiés ou manquants des entrées `hash_url`. */
  repair?: boolean;
  onProgress?: (progress: InstanceSyncProgress) => void;
  signal?: AbortSignal;
}

/** Octets libres du disque qui contient `directory` (ou son premier parent existant). */
const diskFreeBytes = (directory: string): number => {
  let current = path.resolve(directory);
  while (!fs.existsSync(current) && path.dirname(current) !== current)
    current = path.dirname(current);
  const stats = fs.statfsSync(current);
  return stats.bavail * stats.bsize;
};

/** Les téléchargements partiels (`.zip`, `.part`, `.meta`) survivent 7 jours pour être repris. */
const PARTIAL_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const isPartial = (name: string): boolean => /\.(zip|part|meta)$/.test(name);

const cleanTempDir = (tempDir: string): void => {
  let names: string[];
  try {
    names = fs.readdirSync(tempDir);
  } catch {
    return;
  }
  for (const name of names) {
    const file = path.join(tempDir, name);
    const stale = Date.now() - fs.statSync(file).mtimeMs > PARTIAL_MAX_AGE_MS;
    if (!isPartial(name) || stale)
      fs.rmSync(file, { recursive: true, force: true });
  }
};

/** Intervalle minimal entre deux événements de progression envoyés à l'interface. */
const PROGRESS_INTERVAL_MS = 250;

export class InstanceInstaller {
  /** Une seule synchronisation à la fois par installation. */
  private readonly running = new Set<string>();

  constructor(private readonly options: InstallerOptions) {}

  /** Une synchronisation est-elle en cours dans ce dossier d'installation ? */
  isBusy(installDir: string): boolean {
    return this.running.has(path.resolve(installDir));
  }

  async sync(
    id: string,
    channel: Channel,
    { onProgress, signal, repair = false }: SyncOptions = {},
  ): Promise<InstanceSyncResult> {
    const { inspector, resolver, platform, io } = this.options;
    inspector.invalidate(id);
    const providers = this.options.providers ?? DEFAULT_PROVIDERS;

    const loaded = await inspector.load(id, channel);
    const { installDir } = loaded.locations;
    // « Launch only » : rien à installer
    if (loaded.config.launchOnly) return { installed: [], failed: [], works: true };
    if (!loaded.release) {
      throw loaded.errors.length > 0 ? new Error(loaded.errors.join(" ; ")) : new LocalizedError("err.latestUnavailable");
    }

    const lang: Lang = (await this.options.language?.()) ?? "fr";
    const base = translator(lang);
    // Les messages de progression gardent leur clé + variables : le renderer les traduit à l'affichage
    // (changer de langue en cours de téléchargement met le bouton à jour tout de suite).
    const known = new Map<string, { key: string; vars?: Record<string, string | number> }>();
    const t: Translate = (key, vars) => {
      const text = base(key, vars);
      known.set(text, { key, vars });
      return text;
    };
    const lockKey = path.resolve(installDir);
    if (this.running.has(lockKey)) throw new LocalizedError("install.alreadyRunning");
    this.running.add(lockKey);
    transfers.setPaused(false); // une pause oubliée ne doit jamais bloquer la synchro suivante

    const result: InstanceSyncResult = {
      installed: [],
      failed: [],
      works: false,
    };
    const hashes = new HashCache(installDir);
    const tempDir = path.join(installDir, ".tmp");

    const syncStartedAt = Date.now();
    try {
      resumeInterruptedCommits(tempDir); // bascule coupée au lancement précédent : on la termine avant de nettoyer
      cleanTempDir(tempDir); // restes d'une synchro interrompue (les téléchargements partiels sont gardés)
      fs.mkdirSync(tempDir, { recursive: true });

      const settings = {
        ...loaded.config.defaultSettings,
        ...readInstanceSettings(installDir),
      };
      const state = readInstallState(installDir);
      const modified = repair
        ? new Set(
            (
              await inspector.report(id, channel, { verify: true, fresh: true })
            ).entries
              .filter((row) => row.status === "modified")
              .map((row) => row.name),
          )
        : new Set<string>();

      // Entrées à traiter, dans l'ordre.
      const todo: {
        name: string;
        entry: ReleaseEntry;
        tier: (typeof TIERS)[number];
        error?: string;
        remove?: boolean;
      }[] = [];
      for (const tier of TIERS) {
        for (const [name, entry] of Object.entries(
          loaded.release[tier] ?? {},
        )) {
          const prefix = `latest.${tier}.${name}`;
          const entryErrors = loaded.releaseErrors.filter(
            (error) =>
              error.startsWith(`${prefix}.`) || error.startsWith(`${prefix} `),
          );
          const row = buildRow(
            name,
            tier,
            entry,
            entryErrors,
            state.entries[name],
            settings,
          );
          if (row.status === "invalid") {
            todo.push({ name, entry, tier, error: entryErrors.join(" ; ") });
          } else if (row.pendingRemoval) {
            todo.push({ name, entry, tier, remove: true });
          } else if (
            row.status === "outdated" ||
            row.status === "not-installed" ||
            modified.has(name)
          ) {
            todo.push({ name, entry, tier });
          }
        }
      }

      // Première installation du jeu : l'espace disque exigé par l'index doit être disponible.
      if (
        loaded.requiredSpaceMb &&
        todo.some(
          (item) =>
            item.tier === "game-base" &&
            !item.remove &&
            !state.entries[item.name],
        )
      ) {
        const free = (this.options.freeSpace ?? diskFreeBytes)(installDir);
        if (free < loaded.requiredSpaceMb * 1024 ** 2) {
          throw new LocalizedError("err.diskSpace", { free: Math.floor(free), needed: loaded.requiredSpaceMb * 1024 ** 2 });
        }
      }

      // Progression : au plus une mise à jour toutes les PROGRESS_INTERVAL_MS (le renderer ne suit pas
      // des dizaines d'événements par seconde) ; début / fin / erreur / 100 % passent toujours.
      const startedAt = Date.now();
      let lastProgress = 0;
      const emit = ({
        texts,
        ...progress
      }: Omit<InstanceSyncProgress, "id" | "channel" | "elapsedMs"> & {
        texts?: Record<Lang, string>;
      }) => {
        const now = Date.now();
        const frequent =
          !["start", "done", "error"].includes(progress.step) &&
          progress.transfer?.percent !== 100;
        if (frequent) {
          if (now - lastProgress < PROGRESS_INTERVAL_MS) return;
          lastProgress = now;
        }
        // Journal : début / fin / erreur de chaque entrée (pas la progression des téléchargements).
        if (
          progress.step === "start" ||
          progress.step === "done" ||
          progress.step === "error"
        ) {
          const entry = progress.entry ?? "";
          if (progress.step === "start") {
            appendInstallLog(installDir, "log.entryStart", {
              index: progress.index ?? 0,
              total: progress.total ?? 0,
              entry,
              message: progress.message ?? "",
            });
          } else if (progress.step === "done") {
            // Un message à la fin d'une entrée = entrée optionnelle retirée.
            appendInstallLog(
              installDir,
              progress.message ? "log.entryRemoved" : "log.entryDone",
              { entry },
            );
          } else if (progress.message === t("progress.cancelled")) {
            appendInstallLog(
              installDir,
              "log.entryCancelled",
              { entry },
              "WARN",
            );
          } else {
            appendInstallLog(
              installDir,
              "log.entryError",
              { entry, message: progress.message ?? "" },
              "ERROR",
              { texts },
            );
          }
        }
        const message = progress.message !== undefined ? known.get(progress.message) : undefined;
        onProgress?.({
          id,
          channel,
          elapsedMs: now - startedAt,
          ...progress,
          ...(message && { messageKey: message.key, messageVars: message.vars }),
        });
      };
      // Archives partagées : combien d'entrées utilisent chaque lien (supprimée après la dernière).
      const archiveUses = new Map<string, number>();
      for (const item of todo) {
        if (item.remove || item.error) continue;
        const link =
          item.entry.type === "zip_url" ? item.entry.content : item.entry.zip;
        if (typeof link === "string")
          archiveUses.set(
            link,
            (archiveUses.get(link) ?? 0) +
              (Array.isArray(item.entry.folder_in_zip) ? installPathsForEntry(item.entry).length : 1),
          );
      }
      const archives = new ArchiveCache(archiveUses);

      appendInstallLog(
        installDir,
        "log.start",
        { channel, repair: repair ? 1 : 0, count: todo.length },
        "INFO",
        { separator: true },
      );

      let index = 0;
      let backup: EntryBackup | undefined;
      for (const item of todo) {
        if (signal?.aborted) {
          result.cancelled = true;
          break;
        }
        index++;
        const common = { entry: item.name, index, total: todo.length };
        emit({
          ...common,
          step: "start",
          message: `${item.name} (${item.entry.version})`,
        });

        try {
          if (item.error) throw new LocalizedError("err.entryInvalid", { error: item.error });

          if (item.remove) {
            // Entrée optionnelle désactivée par le joueur : on retire ses mods puis on l'oublie.
            const uninstall = (this.options.uninstallers ??
              DEFAULT_UNINSTALLERS)[String(item.entry.type)];
            const previous = state.entries[item.name];
            const previousPaths = previous?.paths ?? (previous?.path ? [previous.path] : [item.entry.path]);
            for (const previousPath of previousPaths) {
              await uninstall?.({
                entryDir: entryDirectory(installDir, previousPath),
                previousOwned: previous?.owned ?? [],
              });
            }
            removeInstalledEntry(installDir, item.name);
            clearRollbacks(installDir, item.name); // plus rien à restaurer pour une entrée retirée
            result.installed.push(item.name);
            emit({
              ...common,
              step: "done",
              message: t("progress.removed", { label: item.name }),
            });
            continue;
          }
          const provider = providers[String(item.entry.type)];
          if (!provider)
            throw new LocalizedError("err.typeUnsupported", {
              type: String(item.entry.type),
            });

          const entryDirs = entryDirectoriesForEntry(installDir, item.entry);
          const entryDir = entryDirs[0];
          const previous = state.entries[item.name];
          const previousPaths = previous?.paths ?? (previous?.path ? [previous.path] : undefined);
          const targetPaths = installPathsForEntry(item.entry);
          // Dossiers changés depuis l'installation : réinstallation complète.
          const pathChanged = previousPaths !== undefined &&
            (previousPaths.length !== targetPaths.length || previousPaths.some((itemPath, index) => itemPath !== targetPaths[index]));
          const previousOwnedByPath = entryDirs.map((_, pathIndex) =>
            previousPaths?.includes(targetPaths[pathIndex]) ? previous?.owned ?? [] : [],
          );
          const plan = planEntryUpdate(
            item.entry,
            pathChanged ? undefined : previous?.version,
          );

          // Mise à jour d'une entrée déjà installée (version ou hash différent, pas une réparation) : ce que la bascule
          // remplace ou retire est mis de côté pour permettre le retour à la version précédente (rollback.ts).
          const isUpdate =
            previous !== undefined &&
            !pathChanged &&
            (previous.version !== String(item.entry.version) || previous.hash !== item.entry.hash);
          const keepBackup = isUpdate && (await this.options.keepBackups?.()) !== false;
          backup = keepBackup || entryDirs.length > 1
            ? beginEntryBackup(installDir, item.name, entryDirs)
            : undefined;
          const discardAt = (target: string) => (backup ? backup.discard(target) : fs.rmSync(target, { recursive: true, force: true }));
          const discard = (target: string, targetIndex?: number) => {
            if (targetIndex !== undefined) {
              const targetDir = entryDirs[targetIndex];
              if (!targetDir) throw new Error(`Destination d'installation inconnue : ${targetIndex}`);
              if (!isPathInside(targetDir, target)) {
                throw new Error(`Suppression hors du dossier de l'entrée : ${target}`);
              }
              discardAt(target);
              return;
            }
            const relative = path.relative(entryDir, target);
            if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
              throw new Error(`Suppression hors du dossier de l'entrée : ${target}`);
            }
            for (const targetDir of entryDirs) {
              discardAt(relative === "" ? targetDir : path.join(targetDir, relative));
            }
          };

          // Rien n'est retiré ni écrit dans l'installation avant que tout soit prêt (voir staging.ts).
          let removed = false;
          const beforeCommit = () => {
            if (removed) return;
            removed = true;
            for (const targetDir of entryDirs) {
              removeWithPlan(targetDir, item.entry.gameFolderToRemove ?? [], plan, discardAt);
            }
          };

          const provided = await provider({
            name: item.name,
            entry: item.entry,
            entryDir,
            entryDirs,
            tempDir,
            plan,
            platform,
            resolver,
            io,
            hashes,
            previousOwned: previousOwnedByPath[0] ?? [],
            previousOwnedByPath,
            signal,
            freeSpace: (directory) => {
              try {
                return (this.options.freeSpace ?? diskFreeBytes)(directory);
              } catch {
                return undefined;
              }
            },
            archives,
            nexusApiKey: async () => (await this.options.nexusApiKey?.()) ?? "",
            curseforgeApiKey: async () => (await this.options.curseforgeApiKey?.()) ?? "",
            openExternal: async (url) => {
              if (!this.options.openExternal) throw new LocalizedError("err.externalOpenUnavailable");
              await this.options.openExternal(url);
            },
            steam: async () => {
              // Dossier indiqué par le joueur (ou téléchargé par DepotDownloader) : prioritaire.
              const chosen = readGameSourceDir(installDir);
              if (chosen) {
                // Téléchargement par différence : si un fichier listé manque, le dossier est incomplet (coupure…),
                // on l'oublie et DepotDownloader repasse au lieu d'annoncer une « mauvaise version ».
                const incomplete =
                  isPathInside(path.join(installDir, DEPOT_DIR), chosen) &&
                  listedFiles(installDir).some((file) => !fs.existsSync(path.join(chosen, ...file.split("/"))));
                if (!incomplete) return { dir: chosen, buildId: "", chosen: true };
                clearGameSourceDir(installDir);
              }
              // depot_steam : jamais la bibliothèque Steam, seulement le jeu téléchargé par DepotDownloader.
              if (item.entry.type === "depot_steam") return null;
              return loaded.config.steamAppId === undefined
                ? null
                : (this.options.steamLocator ?? locateSteamGame)(
                    loaded.config.steamAppId,
                  );
            },
            loadContent: () =>
              loadEntryContent(
                resolver,
                item.entry,
                installDir,
                loaded.release,
              ),
            onSourceNeeded: (files, total) => {
              // Seulement pour un jeu Steam qui peut passer par DepotDownloader
              if (item.entry.depot !== undefined) writeDepotFileList(installDir, files, total);
              else clearDepotFileList(installDir);
            },
            beforeCommit,
            commit: (stage, options = {}) => {
              const indexes = options.targetIndex === undefined
                ? entryDirs.map((_, targetIndex) => targetIndex)
                : [options.targetIndex];
              for (const targetIndex of indexes) {
                const targetDir = entryDirs[targetIndex];
                if (!targetDir) throw new Error(`Destination d'installation inconnue : ${targetIndex}`);
                const needsCopy = options.accept !== undefined || (options.targetIndex === undefined && entryDirs.length > 1);
                let targetStage = stage;
                if (needsCopy) {
                  targetStage = `${stage}.target-${targetIndex}`;
                  fs.rmSync(targetStage, { recursive: true, force: true });
                  fs.mkdirSync(targetStage, { recursive: true });
                  for (const relative of listFiles(stage)) {
                    if (options.accept && !options.accept(relative, targetIndex)) continue;
                    const source = path.join(stage, ...relative.split("/"));
                    const destination = path.join(targetStage, ...relative.split("/"));
                    fs.mkdirSync(path.dirname(destination), { recursive: true });
                    const mode = fs.statSync(source).mode & 0o777;
                    fs.copyFileSync(source, destination);
                    fs.chmodSync(destination, mode);
                  }
                }
                fs.mkdirSync(targetDir, { recursive: true });
                commitStaged(targetStage, targetDir, options.onFile, backup);
              }
              if (indexes.length > 1 || options.accept || (options.targetIndex !== undefined && indexes.length > 0)) {
                fs.rmSync(stage, { recursive: true, force: true });
              }
            },
            discard,
            t,
            report: (step, message, transfer) =>
              emit({ ...common, step, message, transfer }),
          });

          beforeCommit();
          if (pathChanged && previousPaths !== undefined) {
            const uninstall = (this.options.uninstallers ??
              DEFAULT_UNINSTALLERS)[String(item.entry.type)];
            for (const previousPath of previousPaths.filter((oldPath) => !targetPaths.includes(oldPath))) {
              await uninstall?.({
                entryDir: entryDirectory(installDir, previousPath),
                previousOwned: previous?.owned ?? [],
              });
            }
          }
          recordInstalledEntry(installDir, item.name, {
            version: String(item.entry.version),
            hash: provided.hash,
            owned: provided.owned,
            path: item.entry.path,
            paths: targetPaths,
          });
          if (backup && keepBackup && previous) {
            finishEntryBackup(installDir, item.name, backup, {
              fromVersion: previous.version,
              fromHash: previous.hash,
              fromOwned: previous.owned,
              fromPath: previous.path,
              fromPaths: previousPaths,
              toVersion: String(item.entry.version),
              toHash: item.entry.hash,
              entryDir: path.relative(installDir, entryDir).split(path.sep).join("/"),
              entryDirs: entryDirs.map((directory) => path.relative(installDir, directory).split(path.sep).join("/")),
            });
          } else if (backup) {
            discardEntryBackup(installDir, item.name);
          }
          backup = undefined;
          result.installed.push(item.name);
          emit({ ...common, step: "done" });
        } catch (error) {
          // Échec ou annulation : ce qui avait été mis de côté est remis, l'installation reste comme avant
          if (backup) {
            try {
              abandonEntryBackup(installDir, item.name, backup);
            } catch {
              /* au pire la sauvegarde reste en .rollback, sans effet sur le jeu */
            }
            backup = undefined;
          }
          // Annulation demandée : on s'arrête sans compter d'échec (l'entrée reprendra à la prochaine synchro).
          if (signal?.aborted) {
            result.cancelled = true;
            emit({
              ...common,
              step: "error",
              message: t("progress.cancelled"),
            });
            break;
          }
          const failure = asDiskFullError(error);
          const message = errorText(failure, lang);
          const steamIssue =
            error instanceof GameSourceError
              ? toSteamSourceIssue(error, {
                  entry: item.name,
                  appId: loaded.config.steamAppId,
                  branch: item.entry["steam-beta"],
                  depotAvailable:
                    item.entry.depot !== undefined &&
                    loaded.config.steamAppId !== undefined,
                  depotOnly: item.entry.type === "depot_steam",
                  language: lang,
                })
              : undefined;
          const nexusKey =
            error instanceof LocalizedError && (error.key === "err.nexusKeyMissing" || error.key === "err.nexusKeyInvalid")
              ? error.key === "err.nexusKeyMissing" ? "missing" : "invalid"
              : undefined;
          const curseforgeKey =
            error instanceof LocalizedError && (error.key === "err.curseforgeKeyMissing" || error.key === "err.curseforgeKeyInvalid")
              ? error.key === "err.curseforgeKeyMissing" ? "missing" : "invalid"
              : undefined;
          result.failed.push({
            name: item.name,
            error: message,
            ...(steamIssue ? { steamIssue } : {}),
            ...(nexusKey ? { nexusKey } : {}),
            ...(curseforgeKey ? { curseforgeKey } : {}),
          });
          emit({
            ...common,
            step: "error",
            message,
            texts: errorTexts(failure),
          });
          // Les entrées suivantes reposent sur la base : on s'arrête si elle échoue.
          if (item.tier === "game-base") break;
        }
      }
    } finally {
      appendInstallLog(
        installDir,
        "log.summary",
        {
          seconds: Math.round((Date.now() - syncStartedAt) / 1000),
          ok: result.installed.length,
          failed: result.failed.length,
          cancelled: result.cancelled ? 1 : 0,
        },
        result.failed.length > 0 ? "WARN" : "INFO",
      );
      hashes.prune();
      hashes.save();
      // Tout est passé : plus rien à garder. Sinon on garde les partiels pour reprendre.
      if (result.failed.length === 0 && !result.cancelled) {
        fs.rmSync(tempDir, { recursive: true, force: true });
        // Le jeu téléchargé par DepotDownloader a été copié et vérifié : il ne sert plus (plusieurs Go).
        const depot = path.join(installDir, DEPOT_DIR);
        const source = readGameSourceDir(installDir);
        if (source && isPathInside(depot, source))
          clearGameSourceDir(installDir);
        fs.rmSync(depot, { recursive: true, force: true });
      } else cleanTempDir(tempDir);
      this.running.delete(lockKey);
      transfers.setPaused(false);
    }

    inspector.invalidate(id);
    result.works = (await inspector.report(id, channel)).summary.works;
    return result;
  }
}
