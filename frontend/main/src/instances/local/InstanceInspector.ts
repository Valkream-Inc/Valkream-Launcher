/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Rapport d'une installation (instance + canal) : ce que le remote déclare,
 * ce qui est installé, ce qui est à jour. Alimente les onglets Mods et Debug.
 * Ne lève jamais pour une config distante cassée : les problèmes sont dans le rapport.
 */

import fs from "fs";
import path from "path";

import type {
  ChangelogIndex,
  Channel,
  Contributor,
  EntryReport,
  GamePlatform,
  InstanceReport,
  ModDisplay,
  InstanceSettingValue,
  ReleaseConfig,
  ReleaseEntry,
  ReleaseTier,
} from "@shared/types";

import { variantContext } from "../remote/variant-context.js";
import type { VariantContext } from "../remote/variants.js";
import type { InstanceMainConfig } from "../instances.types.js";
import { entryDirectoriesForEntry, installLocations, type InstallLocations } from "./instance-paths.js";
import { loadRemoteIndex } from "../remote/InstanceRegistry.js";
import { readInstallState, readInstanceSettings, SETTINGS_FILE, STATE_FILE } from "../install/state/install-store.js";
import { HashCache } from "../install/files/hash-cache.js";
import { verifyManifest, type Manifest } from "../install/state/manifest.js";
import type { ParamResolver } from "../remote/ParamResolver.js";
import { resolvePreserved } from "../install/files/preserve.js";
import { loadEntryContent } from "../install/files/local-content.js";
import { flattenRelease, RELEASE_TIERS } from "../remote/release-options.js";
import { validateReleaseConfig } from "../remote/validate.js";
import { LocalizedError } from "../../lib/errors/localized-error.js";
import { errorMessage } from "../../lib/format/guards.js";

export interface InspectorOptions {
  configs: readonly InstanceMainConfig[];
  resolver: ParamResolver;
  platform: GamePlatform;
  /** Racine des données du launcher (`<racine>/instances/<id>/<canal>`). */
  rootPath: () => string;
  /** Durée de réutilisation d'un rapport (ms, 0 = désactivé) tant que l'état et les réglages n'ont pas changé. */
  reportTtlMs?: number;
}

/** Ce que le remote déclare pour une installation, avant comparaison au disque. */
export interface LoadedInstance {
  config: InstanceMainConfig;
  locations: InstallLocations;
  release: ReleaseConfig | undefined;
  /** Erreurs de validation du latest.yml (`latest.<niveau>.<entrée>.<champ> : …`). */
  releaseErrors: string[];
  releaseSource: "online" | "cache" | "none";
  /** Espace libre minimal (Mo) exigé par l'index avant une première installation. */
  requiredSpaceMb?: number;
  mods: ModDisplay[];
  contributors: Contributor[];
  /** Notes de version par version (vide si l'index n'en publie pas). */
  changelog: ChangelogIndex;
  errors: string[];
}

export const TIERS: readonly ReleaseTier[] = RELEASE_TIERS;

/** Fichiers dont un changement invalide un rapport gardé en cache (état d'installation et réglages). */
const fingerprintOf = (installDir: string): string =>
  [STATE_FILE, SETTINGS_FILE]
    .map((name) => {
      const stat = fs.statSync(path.join(installDir, name), { throwIfNoEntry: false });
      return stat ? `${stat.size}:${stat.mtimeMs}` : "-";
    })
    .join("|");

interface CachedReport {
  at: number;
  fingerprint: string;
  value: Promise<InstanceReport>;
}

export class InstanceInspector {
  private readonly reports = new Map<string, CachedReport>();

  constructor(private readonly options: InspectorOptions) {}

  /** Oublie les rapports gardés (tous, ou ceux d'une instance) : à appeler après une opération sur l'installation. */
  invalidate(id?: string): void {
    for (const key of [...this.reports.keys()]) if (id === undefined || key.startsWith(`${id}|`)) this.reports.delete(key);
  }

  /** Charge ce que le remote déclare pour un canal (index, latest.yml, mods, contributeurs). */
  async load(id: string, channel: Channel): Promise<LoadedInstance> {
    const { configs, resolver, platform, rootPath } = this.options;
    const config = configs.find((item) => item.id === id);
    if (!config) throw new LocalizedError("err.unknownInstance", { id });

    const locations = installLocations(rootPath(), config, channel, platform);
    const errors: string[] = [];
    const loaded: LoadedInstance = {
      config,
      locations,
      release: undefined,
      releaseErrors: [],
      releaseSource: "none",
      mods: [],
      contributors: [],
      changelog: {},
      errors,
    };

    // 1. index.config.json du jeu : activation, lien du canal, mods et contributeurs.
    const context = variantContext(channel, platform);
    const load = await loadRemoteIndex(resolver, config.indexUrl, id, context);
    let releaseLink: string | undefined;

    if (load.kind !== "ok") {
      errors.push(...load.errors.map((error) => `index : ${error}`));
    } else {
      const { index } = load;
      if (index.enabled[platform] !== true) {
        errors.push(`instance désactivée pour la plateforme ${platform}`);
      }
      releaseLink = index.channels?.[channel];
      loaded.requiredSpaceMb = index.requiredSpaceMb;
      loaded.mods = await this.loadList<ModDisplay>(index.mods, "mods", context, errors);
      loaded.contributors = await this.loadList<Contributor>(index.contributors, "contributeurs", context, errors);
      loaded.changelog = await this.loadChangelog(index.changelog, context, errors);
    }

    // 2. latest.yml du canal (jeu « launch only » : aucun, rien n'est installé).
    if (config.launchOnly) return loaded;
    if (!releaseLink) {
      errors.push(`le canal « ${channel} » n'est pas proposé par le remote`);
      return loaded;
    }

    try {
      const fetched = await resolver.getYaml<unknown>(releaseLink, { channel: context.channel, language: context.language });
      loaded.releaseSource = fetched.source === "cache" ? "cache" : "online";
      // Plateforme choisie et liens de données lus, puis validation de ce qui sera réellement installé.
      const flat = await flattenRelease(fetched.value, platform, resolver, config.entryPaths, context);
      loaded.releaseErrors = [
        ...flat.errors,
        ...validateReleaseConfig(flat.release).errors,
      ];
      loaded.release = flat.release;
    } catch (error) {
      errors.push(`latest : ${errorMessage(error)}`);
    }
    return loaded;
  }

  /**
   * Rapport d'une instance. Avec `reportTtlMs` (> 0), un rapport récent est réutilisé tant que l'état d'installation
   * et les réglages n'ont pas changé (et partagé entre appels simultanés) ; `verify` / `fresh` relisent toujours le disque.
   */
  async report(
    id: string,
    channel: Channel,
    { verify = false, fresh = false }: { verify?: boolean; fresh?: boolean } = {},
  ): Promise<InstanceReport> {
    const ttl = this.options.reportTtlMs ?? 0;
    if (ttl <= 0 || verify || fresh) return this.buildReport(id, channel, { verify, fresh });
    const key = `${id}|${channel}`;
    const config = this.options.configs.find((item) => item.id === id);
    const installDir = config ? installLocations(this.options.rootPath(), config, channel, this.options.platform).installDir : "";
    const fingerprint = fingerprintOf(installDir);
    const cached = this.reports.get(key);
    if (cached && cached.fingerprint === fingerprint && Date.now() - cached.at < ttl) return structuredClone(await cached.value);
    const value = this.buildReport(id, channel, {});
    const entry: CachedReport = { at: Date.now(), fingerprint, value };
    this.reports.set(key, entry);
    // Une erreur n'est pas gardée ; le rapport rendu est une copie (les appelants peuvent le modifier)
    value.catch(() => this.reports.get(key) === entry && this.reports.delete(key));
    return structuredClone(await value);
  }

  private async buildReport(
    id: string,
    channel: Channel,
    { verify = false, fresh = false }: { verify?: boolean; fresh?: boolean },
  ): Promise<InstanceReport> {
    const loaded = await this.load(id, channel);
    const { config, locations, release, releaseErrors } = loaded;
    const settings = { ...config.defaultSettings, ...readInstanceSettings(locations.installDir) };

    const report: InstanceReport = {
      id,
      channel,
      installDir: locations.installDir,
      steamAppId: config.steamAppId,
      launchOnly: config.launchOnly === true ? true : undefined,
      releaseSource: loaded.releaseSource,
      entries: [],
      summary: {
        total: 0,
        upToDate: 0,
        outdated: 0,
        notInstalled: 0,
        modified: 0,
        skipped: 0,
        invalid: 0,
        blocking: [],
        works: false,
      },
      installedCount: 0,
      mods: loaded.mods,
      contributors: loaded.contributors,
      changelog: loaded.changelog,
      settings,
      executable: locations.executable
        ? { path: locations.executable, exists: fs.existsSync(locations.executable) }
        : undefined,
      errors: loaded.errors,
    };

    if (config.launchOnly) {
      report.summary.works = report.errors.length === 0;
      return report;
    }

    const state = readInstallState(locations.installDir);
    // Les hash déjà calculés sont réutilisés tant que le fichier n'a pas changé (`fresh` : tout relire).
    const hashes = verify ? new HashCache(locations.installDir) : undefined;
    report.installedCount = Object.keys(state.entries).length;
    if (!release || typeof release !== "object") return finalize(report);
    report.releaseVersion = String(release.version ?? "");

    // 3. Une ligne par entrée.
    for (const tier of TIERS) {
      const entries = release[tier];
      if (!entries || typeof entries !== "object") continue;

      for (const [name, entry] of Object.entries(entries)) {
        const prefix = `latest.${tier}.${name}`;
        const entryErrors = releaseErrors
          .filter((error) => error.startsWith(`${prefix}.`) || error.startsWith(`${prefix} `))
          .map((error) => error.slice(prefix.length + 1).trim());

        const row = buildRow(name, tier, entry, entryErrors, state.entries[name], settings);

        if (verify && row.status === "up-to-date" && !row.rolledBack && (entry?.type === "hash_url" || entry?.type === "steam_library" || entry?.type === "depot_steam")) {
          await this.verifyEntry(row, entry, locations.installDir, hashes!, fresh, release);
        }
        report.entries.push(row);
      }
    }

    // Erreurs de validation qui ne portent sur aucune entrée (version, clé inconnue…).
    for (const error of releaseErrors) {
      if (!new RegExp(`^latest\\.(${RELEASE_TIERS.join("|")})\\.[^.\\s]+`).test(error)) {
        report.errors.push(error);
      }
    }

    hashes?.save();
    return finalize(report);
  }

  /** Index des notes de version : un objet `{ "X.Y.Z": notes }` ; une version aux notes vides est ignorée. */
  private async loadChangelog(param: unknown, context: VariantContext, errors: string[]): Promise<ChangelogIndex> {
    if (param === undefined) return {};
    try {
      const { value } = await this.options.resolver.getJson<unknown>(param as string | object, context);
      if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("objet attendu");
      return Object.fromEntries(Object.entries(value).filter(([version, notes]) => /^\d+\.\d+\.\d+$/.test(version) && notes !== null && notes !== ""));
    } catch (error) {
      errors.push(`changelog : ${errorMessage(error)}`);
      return {};
    }
  }

  private async loadList<T extends { name: string }>(
    param: unknown,
    label: string,
    context: VariantContext,
    errors: string[],
  ): Promise<T[]> {
    if (param === undefined) return [];
    try {
      const { value } = await this.options.resolver.getJson<unknown>(param as string | unknown[], context);
      if (!Array.isArray(value)) throw new Error("tableau attendu");
      return value.filter(
        (item): item is T =>
          item !== null && typeof item === "object" && typeof (item as T).name === "string",
      );
    } catch (error) {
      errors.push(`${label} : ${errorMessage(error)}`);
      return [];
    }
  }

  private async verifyEntry(
    row: EntryReport,
    entry: ReleaseEntry,
    installDir: string,
    hashes: HashCache,
    fresh: boolean,
    release: ReleaseConfig,
  ): Promise<void> {
    try {
      const content = entry.content;
      if (content === undefined || Array.isArray(content)) return;
      const manifest = await loadEntryContent<Manifest>(this.options.resolver, entry, installDir, release);
      const directories = entryDirectoriesForEntry(installDir, entry);
      const differences = await Promise.all(
        directories.map((directory) =>
          verifyManifest(directory, manifest, entry.to_ignore ?? [], (file) => hashes.hash(file, { fresh })),
        ),
      );
      const diff = {
        missing: [...new Set(differences.flatMap((item) => item.missing))],
        changed: [...new Set(differences.flatMap((item) => item.changed))],
      };
      row.files = diff;
      if (diff.missing.length > 0 || diff.changed.length > 0) row.status = "modified";
    } catch (error) {
      row.errors.push(`vérification : ${errorMessage(error)}`);
    }
  }
}

/** L'entrée a été remise à sa version précédente et le remote propose toujours la version quittée. */
const isRolledBack = (
  installed: { rolledBack?: { version: string; hash?: string } },
  declaredVersion: string,
  declaredHash: string | undefined,
): boolean => installed.rolledBack !== undefined && installed.rolledBack.version === declaredVersion && installed.rolledBack.hash === declaredHash;

export const buildRow = (
  name: string,
  tier: ReleaseTier,
  entry: ReleaseEntry,
  entryErrors: string[],
  installed: { version: string; hash?: string; path?: string; paths?: string[]; rolledBack?: { version: string; hash?: string } } | undefined,
  settings: Record<string, InstanceSettingValue>,
): EntryReport => {
  const optionalSetting = entry?.optional?.setting;
  const skipped = optionalSetting !== undefined && settings[optionalSetting] !== true;
  const declaredVersion = String(entry?.version ?? "");
  const installedPaths = installed?.paths ?? (installed?.path !== undefined ? [installed.path] : undefined);
  const declaredPaths = entry.installPaths ?? [entry.path];

  let status: EntryReport["status"];
  if (entryErrors.length > 0) status = "invalid";
  else if (skipped && installed) status = "outdated"; // désactivée mais encore installée : à retirer
  else if (skipped) status = "skipped";
  else if (!installed) status = "not-installed";
  else if (isRolledBack(installed, declaredVersion, entry?.hash)) status = "up-to-date"; // retour en arrière : version du remote non reproposée
  else if (
    installed.version !== declaredVersion ||
    // Destinations changées depuis l'installation : réinstallation (sinon rien ne bouge)
    (installedPaths !== undefined &&
      (installedPaths.length !== declaredPaths.length || installedPaths.some((item, index) => item !== declaredPaths[index]))) ||
    (entry.hash !== undefined && installed.hash !== entry.hash)
  ) {
    status = "outdated";
  } else status = "up-to-date";

  return {
    name,
    tier,
    type: String(entry?.type ?? ""),
    path: String(entry?.path ?? ""),
    ...(entry.installPaths ? { installPaths: entry.installPaths } : {}),
    declaredVersion,
    installedVersion: installed?.version,
    declaredHash: entry?.hash,
    installedHash: installed?.hash,
    status,
    optionalSetting,
    pendingRemoval: skipped && installed ? true : undefined,
    rolledBack: installed && isRolledBack(installed, declaredVersion, entry?.hash) ? true : undefined,
    preserved: resolvePreserved(
      Array.isArray(entry?.gameFolderToPreserve) ? entry.gameFolderToPreserve : undefined,
      installed?.version,
    ),
    toIgnore: Array.isArray(entry?.to_ignore) ? entry.to_ignore : [],
    errors: entryErrors,
  };
};

const finalize = (report: InstanceReport): InstanceReport => {
  const summary = report.summary;
  summary.total = report.entries.length;

  for (const entry of report.entries) {
    switch (entry.status) {
      case "up-to-date":
        summary.upToDate++;
        break;
      case "outdated":
        summary.outdated++;
        break;
      case "not-installed":
        summary.notInstalled++;
        break;
      case "modified":
        summary.modified++;
        break;
      case "skipped":
        summary.skipped++;
        break;
      case "invalid":
        summary.invalid++;
        break;
    }
    const failing = !["up-to-date", "skipped"].includes(entry.status);
    if (failing) summary.blocking.push(entry.name);
  }

  summary.works =
    report.errors.length === 0 && summary.invalid === 0 && summary.blocking.length === 0;
  return report;
};
