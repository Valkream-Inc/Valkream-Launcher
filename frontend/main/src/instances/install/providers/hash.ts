/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * `hash_url` : l'entrée est un manifeste `{ fichier: sha256 }`. Seuls les fichiers
 * absents ou différents sont récupérés ; chacun est vérifié avant d'être mis en place (4 téléchargements en parallèle).
 * `zip` (optionnel) : archive de tous les fichiers. Quand plus de la moitié des fichiers
 * est à récupérer (installation complète), elle est téléchargée en une fois ; les fichiers
 * absents de l'archive ou au mauvais hash sont repris un par un via `hash-folder`.
 * Les fichiers sont préparés dans un dossier temporaire puis basculés d'un coup (atomique) ;
 * un téléchargement interrompu est repris à la synchronisation suivante.
 * `to_ignore` : jamais vérifié ni touché. Fichiers conservés : gardés s'ils existent.
 * Les hash du disque passent par le cache de l'installation (`HashCache`).
 *
 * `steam_library` : même manifeste, mais les fichiers viennent d'abord de l'installation Steam du
 * joueur (copie, jamais modifiée) : on n'héberge pas le jeu. Un fichier de Steam au mauvais hash
 * (autre version du jeu) est refusé ; un fichier absent de Steam est pris dans `hash-folder` s'il
 * est déclaré (nos propres fichiers). Si la version ne correspond pas : erreur explicite avec les
 * `buildid` installé / attendu.
 *
 * `depot_steam` : comme `steam_library`, mais la bibliothèque Steam du joueur n'est jamais consultée : le jeu
 * vient toujours de DepotDownloader (`<installation>/.depot/game`, version exacte du depot déclaré).
 */

import fs from "fs";
import path from "path";

import { createHash } from "crypto";

import { GameSourceError } from "../game-source.js";
import { LocalizedError } from "../../../lib/errors/localized-error.js";
import { hashFile, manifestHash, type Manifest } from "../state/manifest.js";
import { runPool } from "../../../lib/net/concurrency.js";
import { copyFileWithProgress } from "../../../lib/fs/copy-progress.js";
import { resolveInside } from "../../../lib/fs/paths.js";
import { matchesAny, normalizeRelative } from "../../../lib/format/patterns.js";
import { shouldWriteFile } from "../files/preserve.js";
import { stageFile } from "../files/staging.js";
import { fetchArchive } from "./archive.js";
import { createGlobalProgress } from "./global-progress.js";
import { progressOf } from "../state/progress.js";
import type { Provider, ProviderContext } from "./types.js";

/**
 * Fichiers préparés en parallèle (les transferts réellement simultanés sont régulés par
 * la porte adaptative de `downloadFile` : elle monte tant que le serveur suit et recule sur 429).
 */
const DOWNLOAD_CONCURRENCY = 16;

/** Requêtes de taille simultanées (HEAD) avant le téléchargement. */
const SIZE_CONCURRENCY = 8;

/** Part de fichiers à récupérer au-delà de laquelle on préfère l'archive aux fichiers un par un. */
const ZIP_MIN_RATIO = 0.5;

const encodePath = (relative: string): string =>
  relative.split("/").map(encodeURIComponent).join("/");

/** Récupère l'archive (zip ou tar.gz) et en extrait seulement `files` ; retourne le dossier d'extraction. */
const extractFromZip = async (
  context: ProviderContext,
  zipUrl: string,
  files: ReadonlySet<string>,
  folderInZip: string | undefined,
  targetIndex: number,
): Promise<string> => {
  const extractDir = path.join(context.tempDir, `${context.name}.unzipped.${targetIndex}`);
  await fetchArchive(
    context,
    zipUrl,
    extractDir,
    (relative) => files.has(relative),
    `${context.name} : archive`,
    undefined,
    folderInZip,
  );
  return extractDir;
};

const createHashProvider = (source: "remote" | "steam" | "depot"): Provider => async (context) => {
  const { entry, entryDir, entryDirs, tempDir, plan, platform, resolver, io, hashes, name, signal, beforeCommit } = context;

  const content = entry.content;
  if (content === undefined || Array.isArray(content)) {
    throw new LocalizedError("err.manifestMissing", { name, platform });
  }
  const manifest = await context.loadContent<Manifest>();

  // Intégrité du manifeste lui-même : le hash déclaré par le latest.yml fait foi.
  const computed = manifestHash(manifest, plan.ignored);
  if (entry.hash !== undefined && entry.hash.toLowerCase() !== computed) {
    throw new LocalizedError("err.manifestMismatch", { name });
  }

  const folderLink = entry["hash-folder"];
  const baseUrl = folderLink !== undefined ? String(folderLink).replace(/\/*$/, "/") : undefined;
  const steamGame = source !== "remote" ? await context.steam() : null;
  const mismatched: string[] = [];
  for (const targetDir of entryDirs) fs.mkdirSync(targetDir, { recursive: true });

  const wanted = Object.entries(manifest)
    .map(([file, hash]) => [normalizeRelative(file), hash.toLowerCase()] as const)
    .filter(([file]) => !matchesAny(file, plan.ignored));

  // Fichiers à récupérer : absents ou différents (et pas conservés).
  // La vérification des fichiers déjà présents (plusieurs Go) a sa propre progression, en octets.
  const toFetch: (readonly [string, string])[] = [];
  const existing = wanted.map(([file]) =>
    entryDirs.map((targetDir) => {
      try {
        return fs.statSync(resolveInside(targetDir, file)).size;
      } catch {
        return 0;
      }
    }),
  );
  const verifyTotal = existing.flat().reduce((sum, size) => sum + size, 0);
  const verifyStartedAt = Date.now();
  let verified = 0;
  for (const [index, item] of wanted.entries()) {
    const [file, expected] = item;
    let needsFetch = false;
    for (const [pathIndex, targetDir] of entryDirs.entries()) {
      const destination = resolveInside(targetDir, file);
      const exists = existing[index][pathIndex] > 0 || fs.existsSync(destination);
      if (exists && (await hashes.hash(destination)) === expected) {
        verified += existing[index][pathIndex];
      } else if (shouldWriteFile(file, plan, exists)) {
        needsFetch = true;
      } else {
        verified += existing[index][pathIndex];
      }
      if (verifyTotal > 0) context.report("verify", context.t("progress.verify", { label: name }), progressOf(verified, verifyTotal, verifyStartedAt));
    }
    if (needsFetch) toFetch.push(item);
  }

  // Source de jeu absente alors qu'il reste des fichiers à fournir : on dit lesquels (mise à jour par différence :
  // DepotDownloader ne téléchargera que ceux-là, les fichiers déjà identiques au hash en ligne ne bougent pas).
  if (source !== "remote" && !steamGame && toFetch.length > 0) {
    context.onSourceNeeded?.(
      toFetch.map(([file]) => file),
      wanted.length,
    );
    throw new GameSourceError(source === "depot" ? "err.depotRequired" : "err.steamMissing", { name }, "missing", {
      expectedBuild: entry.buildid,
    });
  }

  // Un fichier vérifié rejoint le dossier de préparation ; la bascule dans l'entrée se fait à la fin.
  const stage = path.join(tempDir, `${name}.stage`);
  fs.rmSync(stage, { recursive: true, force: true });
  const expectedByFile = new Map(toFetch);
  const stageVerified = (file: string, partial: string): void => stageFile(partial, stage, file);

  // Installation complète : une archive vaut mieux que des centaines de petits fichiers.
  const zipUrl = entry.zip;
  const unzippedDirs: (string | undefined)[] = entryDirs.map(() => undefined);
  if (zipUrl !== undefined && toFetch.length > 0 && toFetch.length > wanted.length * ZIP_MIN_RATIO) {
    const folders = Array.isArray(entry.folder_in_zip)
      ? entry.folder_in_zip
      : [typeof entry.folder_in_zip === "string" ? entry.folder_in_zip : undefined];
    const count = Array.isArray(entry.folder_in_zip) ? entryDirs.length : 1;
    for (let index = 0; index < count; index++) {
      const extracted = await extractFromZip(
        context,
        zipUrl,
        new Set(toFetch.map(([file]) => file)),
        folders[index],
        index,
      );
      if (count === 1) unzippedDirs.fill(extracted);
      else unzippedDirs[index] = extracted;
    }
  }

  // Steam / depot : AVANT toute copie, chaque fichier du joueur est vérifié par son hash. Un fichier invalide (autre version)
  // est repris dans `hash-folder` s'il est déclaré ; sinon l'installation s'arrête tout de suite avec la
  // liste des fichiers en cause (rien n'est copié pour rien).
  const steamUsable = new Set<string>();
  const throwVersionMismatch = (): never => {
    if (entry.depot !== undefined) {
      context.onSourceNeeded?.(
        toFetch.map(([file]) => file),
        wanted.length,
      );
    }
    // `build` : texte traduit à la construction du message (fr par défaut), voir `GameSourceError`.
    throw new GameSourceError(
      entry.buildid === undefined ? "err.versionMismatch" : steamGame?.buildId ? "err.versionMismatchBuild" : "err.versionMismatchBuildUnknown",
      {
        name,
        count: mismatched.length,
        files: mismatched.slice(0, 3).join(", "),
        expected: String(entry.buildid ?? ""),
        installed: steamGame?.buildId ?? "",
      },
      "version",
      { expectedBuild: entry.buildid, installedBuild: steamGame?.buildId, files: mismatched.slice(0, 3), chosenFolder: steamGame?.chosen },
    );
  };
  if (steamGame) {
    const candidates = toFetch.filter(([file]) =>
      !unzippedDirs.some((directory) => directory && fs.existsSync(path.join(directory, file))),
    );
    const sizes = candidates.map(([file]) => {
      try {
        return fs.statSync(path.join(steamGame.dir, ...file.split("/"))).size;
      } catch {
        return 0;
      }
    });
    const checkTotal = sizes.reduce((sum, size) => sum + size, 0);
    const checkStartedAt = Date.now();
    let checked = 0;
    context.report("verify", context.t("progress.checkSource", { label: name }));
    for (const [index, [file, expected]] of candidates.entries()) {
      signal?.throwIfAborted();
      const fromSteam = path.join(steamGame.dir, ...file.split("/"));
      if (sizes[index] > 0 && (await hashFile(fromSteam)) === expected) steamUsable.add(file);
      else if (baseUrl === undefined) mismatched.push(file); // rien d'autre pour fournir ce fichier
      checked += sizes[index];
      if (checkTotal > 0) context.report("verify", context.t("progress.checkSource", { label: name }), progressOf(checked, checkTotal, checkStartedAt));
    }
    if (mismatched.length > 0) throwVersionMismatch();
  }

  // Progression globale (tous les fichiers à récupérer) : un pourcentage, pas de nom de fichier.
  // Le téléchargement compte pour 90 % d'un fichier, la vérification pour 10 %.
  // Libellé fidèle à l'opération : copie depuis Steam (source locale) ou téléchargement
  const transferKey = source === "remote" ? "progress.download" : "progress.copy";
  const progress = createGlobalProgress(
    (transfer) => context.report("download", context.t(transferKey, { label: name }), transfer),
    () => toFetch.length,
  );
  // Mesure des tailles (requêtes HEAD, fichiers locaux) : c'est une analyse, pas encore un transfert
  context.report("verify", context.t("progress.scan", { label: name }));

  // Tailles connues d'avance pour un vrai pourcentage et un total : fichier local (archive extraite, copie Steam)
  // sinon taille distante (requête HEAD, tolérante : une taille inconnue est estimée à la moyenne des autres).
  const sizeOfLocal = (file: string): number | undefined => {
    for (const base of [...unzippedDirs, steamGame?.dir]) {
      if (!base) continue;
      try {
        return fs.statSync(path.join(base, ...file.split("/"))).size;
      } catch {
        /* pas dans cette source */
      }
    }
    return undefined;
  };
  const remoteSizes: string[] = [];
  for (const [file] of toFetch) {
    const local = sizeOfLocal(file);
    if (local !== undefined) progress.expect(file, local);
    else remoteSizes.push(file);
  }
  if (baseUrl !== undefined && io.size) {
    await runPool(remoteSizes, SIZE_CONCURRENCY, async (file) => {
      const size = await io.size?.(resolver.urlOf(baseUrl + encodePath(file)), signal);
      if (size !== undefined) progress.expect(file, size);
    });
  }
  progress.lock(); // le total ne bouge plus pendant le téléchargement
  context.report("download", context.t(transferKey, { label: name }));
  progress.emit();

  await runPool(toFetch, DOWNLOAD_CONCURRENCY, async ([file, expected]) => {
    // Nom stable (hash du chemin) : un téléchargement interrompu est repris à la synchro suivante.
    const partial = path.join(tempDir, `${name}.${createHash("sha1").update(file).digest("hex").slice(0, 12)}.part`);

    const fromZip = unzippedDirs
      .filter((directory): directory is string => directory !== undefined)
      .map((directory) => path.join(directory, file))
      .find((candidate) => fs.existsSync(candidate));
    if (fromZip && (await hashFile(fromZip)) === expected) {
      const size = fs.statSync(fromZip).size;
      stageVerified(file, fromZip);
      progress.skip(size, file);
      return;
    }

    // Steam : copie du fichier du joueur, déjà vérifié avant le début des copies (le dossier Steam n'est jamais modifié).
    if (steamGame && steamUsable.has(file)) {
      const fromSteam = path.join(steamGame.dir, ...file.split("/"));
      // Copie par flux : la progression avance aussi pendant un fichier de plusieurs Go
      const size = fs.statSync(fromSteam).size;
      const copyHash = createHash("sha256");
      let copied = 0;
      let lastProgressAt = 0;
      await copyFileWithProgress(fromSteam, partial, (bytes) => {
        copied += bytes;
        const now = Date.now();
        if (now - lastProgressAt < 250 && copied < size) return;
        lastProgressAt = now;
        progress.update(file, size > 0 ? (copied / size) * 0.9 : 0.9, copied);
      }, (chunk) => copyHash.update(chunk));
      if (copyHash.digest("hex") !== expected) {
        fs.rmSync(partial, { force: true });
        throw new LocalizedError("err.hashInvalid", { name, file });
      }
      stageVerified(file, partial);
      progress.finish(file, size);
      return;
    }
    if (baseUrl === undefined) throw new LocalizedError("err.hashFolderMissing", { name, file });

    let bytes = 0;
    await io.download(resolver.urlOf(baseUrl + encodePath(file)), partial, signal, (transfer) => {
      bytes = transfer.processedBytes;
      if (transfer.totalBytes > 0) progress.expect(file, transfer.totalBytes);
      progress.update(file, (transfer.percent / 100) * 0.9, bytes);
    });

    progress.update(file, 0.9, bytes);
    if ((await hashFile(partial)) !== expected) {
      fs.rmSync(partial, { force: true });
      throw new LocalizedError("err.hashInvalid", { name, file });
    }
    stageVerified(file, partial);
    progress.finish(file, bytes);
  });

  for (const directory of new Set(unzippedDirs.filter((item): item is string => item !== undefined))) {
    fs.rmSync(directory, { recursive: true, force: true });
  }

  // Tout est prêt et vérifié : bascule.
  beforeCommit();
  context.commit(stage, {
    accept: (relative, targetIndex) => {
      const targetDir = entryDirs[targetIndex] ?? entryDir;
      return shouldWriteFile(relative, plan, fs.existsSync(resolveInside(targetDir, relative)));
    },
    onFile: (relative, destination) => {
      const expected = expectedByFile.get(relative);
      if (expected) hashes.remember(destination, expected);
    },
  });
  return { hash: computed };
};

export const hashProvider: Provider = createHashProvider("remote");
export const steamLibraryProvider: Provider = createHashProvider("steam");
/** `depot_steam` : même vérification que `steam_library`, mais le jeu vient uniquement de DepotDownloader. */
export const depotSteamProvider: Provider = createHashProvider("depot");
