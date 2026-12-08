/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil admin « versions Steam » : pour chaque manifeste d'un depot, télécharge le jeu avec DepotDownloader,
 * le hashe (même algorithme que le launcher) et produit ce qu'il faut mettre dans le latest.yml
 * (`hash`, `depot`, `buildid`) et le manifeste `content` (hash.json) de la version.
 *
 * Steam n'expose pas l'historique des manifestes : la liste vient de SteamDB
 * (https://steamdb.info/depot/<depot>/manifests/), une version par ligne.
 */

import fs from "fs";
import path from "path";

import type { DepotStepName, DepotVersionResult } from "@shared/types";

import { downloadWithDepot, type DepotAccountStore } from "../install/depot/depot-download.js";
import type { DepotRunner } from "../install/depot/depot-runner.js";
import { hashFolder } from "./hash-folder.js";
import { LocalizedError } from "../../lib/errors/localized-error.js";

/** Dossier de travail créé par DepotDownloader dans le jeu : jamais hashé. */
const DEPOT_WORK_PATTERN = ".DepotDownloader/**";

export interface DepotVersionSpec {
  manifest: string;
  buildid?: string;
  label?: string;
}

const DIGITS = /^\d{1,20}$/;

/**
 * Une version par ligne : `manifeste [buildid] [libellé…]` (le buildid est un nombre, facultatif).
 * Lignes vides et commentaires (`#`) ignorés ; doublons retirés.
 */
export const parseVersionList = (text: string): DepotVersionSpec[] => {
  const versions = new Map<string, DepotVersionSpec>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (line === "") continue;
    const [manifest, ...rest] = line.split(/\s+/);
    if (!DIGITS.test(manifest)) throw new LocalizedError("err.depotManifest");
    const buildid = rest.length > 0 && DIGITS.test(rest[0]) ? rest.shift() : undefined;
    const label = rest.join(" ").trim();
    if (!versions.has(manifest))
      versions.set(manifest, { manifest, ...(buildid ? { buildid } : {}), ...(label ? { label } : {}) });
  }
  return [...versions.values()];
};

export interface DepotVersionsInput {
  tool: string;
  runner: DepotRunner;
  appId: number;
  depotId: string;
  os?: "windows" | "linux" | "macos";
  versions: readonly DepotVersionSpec[];
  ignore: readonly string[];
  /** Dossier de travail (un sous-dossier par version, supprimé après le hash). */
  workDir: string;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
  onStep?: (step: DepotStepName) => void;
  /** Compte Steam mémorisé (session DepotDownloader réutilisée d'une version à l'autre). */
  account?: DepotAccountStore;
  /** Avancement : version `index` (0-based) sur `total`, phase en cours et pourcentage de la phase. */
  onVersion?: (info: { index: number; total: number; manifest: string; phase: "download" | "hash"; percent?: number }) => void;
}

export const generateDepotVersions = async (input: DepotVersionsInput): Promise<DepotVersionResult[]> => {
  if (!DIGITS.test(input.depotId)) throw new LocalizedError("err.depotId");
  if (input.versions.length === 0) throw new LocalizedError("err.depotManifest");
  fs.mkdirSync(input.workDir, { recursive: true });

  const results: DepotVersionResult[] = [];
  for (const [index, version] of input.versions.entries()) {
    const total = input.versions.length;
    const installDir = path.join(input.workDir, version.manifest);
    try {
      input.onVersion?.({ index, total, manifest: version.manifest, phase: "download" });
      const dir = await downloadWithDepot({
        tool: input.tool,
        runner: input.runner,
        appId: input.appId,
        depot: { id: input.depotId, manifest: version.manifest },
        installDir,
        os: input.os,
        signal: input.signal,
        onLine: input.onLine,
        onStep: input.onStep,
        account: input.account,
        onPercent: (percent) => input.onVersion?.({ index, total, manifest: version.manifest, phase: "download", percent }),
      });
      input.onVersion?.({ index, total, manifest: version.manifest, phase: "hash", percent: 0 });
      const hashed = await hashFolder(dir, [...new Set([...input.ignore, DEPOT_WORK_PATTERN])], (done, count) =>
        input.onVersion?.({ index, total, manifest: version.manifest, phase: "hash", percent: count ? (done / count) * 100 : 100 }),
      );
      results.push({ ...version, hash: hashed.hash, fileCount: hashed.fileCount, totalBytes: hashed.totalBytes, files: hashed.manifest });
    } finally {
      // Plusieurs Go par version : jamais conservés (le DEPOT_DIR est dans installDir)
      fs.rmSync(installDir, { recursive: true, force: true });
    }
  }
  return results;
};

export const manifestFileName = (manifest: string): string => `hash-${manifest}.json`;

export interface SnippetInput {
  appId: number;
  depotId: string;
  /** Clé de l'entrée dans `game-base` (ex : `valheim`). */
  entryName: string;
  /** Début des liens `content` (ex : `/games/Valheim-Valkream-v3/hash`). */
  contentBase: string;
  ignore: readonly string[];
  results: readonly DepotVersionResult[];
}

const quote = (value: string): string => JSON.stringify(value);

/** Une entrée `depot_steam` par version, à recopier (en choisir une) dans le latest.yml. */
export const buildLatestSnippet = (input: SnippetInput): string => {
  const base = input.contentBase.replace(/\/+$/, "");
  const blocks = input.results.map((result) => {
    const lines = [
      `# ${result.label ?? `manifeste ${result.manifest}`} : ${result.fileCount} fichiers, ${result.totalBytes} octets`,
      `${input.entryName}:`,
      `  type: depot_steam`,
      ...(result.buildid ? [`  buildid: ${result.buildid}`] : []),
      `  content: ${quote(`${base}/${manifestFileName(result.manifest)}`)}`,
      `  hash: ${result.hash}`,
      `  depot: { id: ${input.depotId}, manifest: ${quote(result.manifest)} }`,
      ...(input.ignore.length > 0 ? [`  to_ignore: [${input.ignore.map(quote).join(", ")}]`] : []),
    ];
    return lines.join("\n");
  });
  return `# steamAppId (config main) : ${input.appId}\n# Une entrée par version : gardez celle de la version voulue.\n\n${blocks.join("\n\n")}\n`;
};

/** Écrit `hash-<manifeste>.json` pour chaque version et `latest-snippet.yml` dans `outputDir`. */
export const exportDepotVersions = (outputDir: string, snippet: string, results: readonly DepotVersionResult[]): void => {
  fs.mkdirSync(outputDir, { recursive: true });
  for (const result of results)
    fs.writeFileSync(path.join(outputDir, manifestFileName(result.manifest)), JSON.stringify(result.files, null, 2));
  fs.writeFileSync(path.join(outputDir, "latest-snippet.yml"), snippet);
};

