/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil admin « générer les modpacks » : liste les mods d'un dossier `plugins` (un dossier `Auteur-Nom` par mod
 * Thunderstore / Hexium) et classe chaque mod selon l'API qui le connaît ; ceux qu'aucune API ne connaît sont des mods
 * « personnalisés » ajoutés à la main, à publier dans leur propre archive.
 */

import fs from "fs";
import path from "path";

import type { ModScanItem, ModSource, ModVerdict } from "@shared/types";
import { mapLimited, type LimitOptions } from "../../lib/net/limiter.js";
import type { JsonFetcher } from "./mods-list.js";

const ID = /^[^-\s]+-[^-\s]+$/;
/** Plafond de fichiers comptés par mod (un dossier démesuré n'est pas un mod). */
const COUNT_LIMIT = 5000;

/** Dossier `plugins` à lire : `BepInEx/plugins` ou `plugins` sous la racine choisie, sinon la racine elle-même. */
export const pluginsDirOf = (root: string): string => {
  for (const candidate of [path.join(root, "BepInEx", "plugins"), path.join(root, "plugins")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) return candidate;
  }
  return root;
};

const countFiles = (dir: string): number => {
  let count = 0;
  const walk = (current: string): void => {
    for (const item of fs.readdirSync(current, { withFileTypes: true })) {
      if (count >= COUNT_LIMIT) return;
      if (item.isDirectory()) walk(path.join(current, item.name));
      else count++;
    }
  };
  walk(dir);
  return count;
};

/** Version lue dans le `manifest.json` Thunderstore du dossier du mod (absent ou illisible : `undefined`). */
const manifestVersion = (dir: string): string | undefined => {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")) as { version_number?: unknown };
    return typeof manifest.version_number === "string" ? manifest.version_number : undefined;
  } catch {
    return undefined;
  }
};

export const scanModsFolder = (root: string): { dir: string; items: ModScanItem[] } => {
  const dir = pluginsDirOf(root);
  const items = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((item) => !item.name.startsWith(".") && (item.isDirectory() || item.isFile()))
    .map((item): ModScanItem => {
      const full = path.join(dir, item.name);
      if (item.isFile()) return { name: item.name, kind: "file", files: 1 };
      return {
        name: item.name,
        kind: "dir",
        id: ID.test(item.name) ? item.name : undefined,
        version: manifestVersion(full),
        files: countFiles(full),
      };
    });
  return { dir, items: items.sort((a, b) => a.name.localeCompare(b.name)) };
};

const ORIGINS: Record<Exclude<ModSource, "custom">, string> = { thunderstore: "https://thunderstore.io", hexium: "https://hexium.gg" };

/** Dernière version d'un mod sur une API (`null` si elle ne le connaît pas). */
const latestOn = async (origin: string, id: string, fetchJson: JsonFetcher): Promise<{ latest: string | null; error?: string }> => {
  const [author, ...rest] = id.split("-");
  try {
    const info = (await fetchJson(`${origin}/api/experimental/package/${encodeURIComponent(author)}/${encodeURIComponent(rest.join("-"))}/`)) as { latest?: { version_number?: string } };
    return { latest: info.latest?.version_number ?? null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { latest: null, error: /404|not found/i.test(message) ? undefined : message };
  }
};

/** Classe chaque mod : Thunderstore d'abord, puis Hexium, sinon personnalisé. */
export const classifyMods = async (
  ids: readonly string[],
  fetchJson: JsonFetcher,
  onProgress?: (done: number, total: number) => void,
  limits?: LimitOptions,
): Promise<ModVerdict[]> => {
  let done = 0;
  return mapLimited(
    ids,
    async (id): Promise<ModVerdict> => {
      try {
        if (!ID.test(id)) return { id, source: "custom", thunderstore: null, hexium: null };
        const thunderstore = await latestOn(ORIGINS.thunderstore, id, fetchJson);
        const hexium = await latestOn(ORIGINS.hexium, id, fetchJson);
        const source: ModSource = thunderstore.latest ? "thunderstore" : hexium.latest ? "hexium" : "custom";
        return { id, source, thunderstore: thunderstore.latest, hexium: hexium.latest, error: thunderstore.error ?? hexium.error };
      } finally {
        onProgress?.(++done, ids.length);
      }
    },
    limits ?? { concurrency: 4, intervalMs: 120 },
  );
};
