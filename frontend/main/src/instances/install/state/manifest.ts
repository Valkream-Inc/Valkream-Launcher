/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Manifeste de hash d'une entrée : `{ "chemin/relatif": sha256 }` des fichiers
 * qu'elle possède. Le hash de l'entrée est le sha256 de ce manifeste.
 * Les fichiers `to_ignore` en sont exclus (ils sont locaux au joueur).
 */

import { createHash } from "crypto";
import fs from "fs";
import path from "path";

import { listFiles } from "../files/fs-ops.js";
import { hashConcurrency, mapLimit } from "../../../lib/async/map-limit.js";
import { matchesAny, normalizeRelative } from "../../../lib/format/patterns.js";

export type Manifest = Record<string, string>;

/** sha256 du manifeste, indépendant de l'ordre des clés et des `to_ignore`. */
export const manifestHash = (
  manifest: Manifest,
  toIgnore: readonly string[] = [],
): string => {
  const hash = createHash("sha256");
  Object.entries(manifest)
    .map(([file, value]) => [normalizeRelative(file), value] as const)
    .filter(([file]) => !matchesAny(file, toIgnore))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .forEach(([file, value]) => hash.update(`${file}\0${value}\n`));
  return hash.digest("hex");
};

export const hashFile = (filePath: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    fs.createReadStream(filePath)
      .on("error", reject)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")));
  });

export interface ManifestDiff {
  missing: string[];
  changed: string[];
}

/**
 * Compare un manifeste attendu au disque. Les fichiers en plus ne sont pas signalés
 * (le joueur en possède d'autres) ; les `to_ignore` ne sont pas vérifiés.
 */
export const verifyManifest = async (
  directory: string,
  manifest: Manifest,
  toIgnore: readonly string[] = [],
  hasher: (filePath: string) => Promise<string> = hashFile,
): Promise<ManifestDiff> => {
  const diff: ManifestDiff = { missing: [], changed: [] };
  const wanted = Object.entries(manifest)
    .map(([rawFile, expected]) => ({ file: normalizeRelative(rawFile), expected: expected.toLowerCase() }))
    .filter(({ file }) => !matchesAny(file, toIgnore));
  // Quelques fichiers hashés en parallèle ; le résultat garde l'ordre du manifeste
  const states = await mapLimit(wanted, hashConcurrency(), async ({ file, expected }) => {
    const fullPath = path.join(directory, file);
    if (!fs.existsSync(fullPath)) return "missing" as const;
    return (await hasher(fullPath)) === expected ? ("ok" as const) : ("changed" as const);
  });
  states.forEach((state, index) => {
    if (state !== "ok") diff[state].push(wanted[index].file);
  });
  return diff;
};

/** Manifeste des fichiers de `directory` (hors `to_ignore`), prêt pour le backend. */
export const scanManifest = async (
  directory: string,
  toIgnore: readonly string[] = [],
  /** Appelé après chaque fichier hashé : (fichiers faits, total à hasher). */
  onProgress?: (done: number, total: number) => void,
): Promise<Manifest> => {
  const manifest: Manifest = {};
  const files = listFiles(directory)
    .sort()
    .filter((file) => !matchesAny(file, toIgnore));
  let done = 0;
  const hashes = await mapLimit(files, hashConcurrency(), async (file) => {
    const hash = await hashFile(path.join(directory, file));
    onProgress?.(++done, files.length);
    return hash;
  });
  files.forEach((file, index) => (manifest[file] = hashes[index]));
  return manifest;
};
