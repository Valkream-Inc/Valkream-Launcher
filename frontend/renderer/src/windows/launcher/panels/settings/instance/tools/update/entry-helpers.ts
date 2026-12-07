/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides pures de l'assistant (testées) : listes de motifs, liens par défaut, lecture des chaînes d'une valeur YAML simple.
 */

import { parse as parseYaml } from "yaml";

export const ENTRY_TYPES = ["zip_url", "hash_url", "thunderstore_modpack_url", "nexus_modpack_url", "steam_library", "depot_steam", "empty"] as const;

/** Options modifiables en YAML libre (par plateforme, langue, canal…). */
export const EDITABLE_KEYS = [
  "version",
  "type",
  "hash",
  "content",
  "key",
  "hash-folder",
  "zip",
  "folder_in_zip",
  "api-url",
  "api-urls",
  "buildid",
  "steam-beta",
  "depot",
  "dependencies",
  "gameFolderToRemove",
  "gameFolderToPreserve",
  "to_ignore",
  "optional",
] as const;

/** Options qui sont une liste de chemins ou de motifs, éditables ligne par ligne. */
export const LIST_KEYS = ["to_ignore", "gameFolderToRemove", "gameFolderToPreserve"] as const;

const unquote = (value: string): string => value.trim().replace(/^(["'])(.*)\1$/, "$2");

/**
 * Lignes d'une liste YAML « simple » (`- a` ou `[a, b]`). `null` quand la valeur est plus complexe
 * (objets, tables par plateforme…) : l'édition ligne par ligne la déformerait, on passe par le YAML libre.
 */
export const simpleList = (yamlText: string | undefined): string[] | null => {
  if (!yamlText?.trim()) return [];
  const text = yamlText.trim();
  if (text.startsWith("[") && text.endsWith("]")) {
    const inner = text.slice(1, -1).trim();
    if (/[{[]/.test(inner)) return null;
    return inner ? inner.split(",").map(unquote).filter(Boolean) : [];
  }
  const items: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^-\s+(.+)$/.exec(line);
    if (!match || /^[{[]/.test(match[1]) || /:\s/.test(match[1]) && !/^["']/.test(match[1])) return null;
    items.push(unquote(match[1]));
  }
  return items;
};

/** Lignes → YAML d'une liste (`undefined` quand la liste est vide : l'option est retirée). */
export const listToYaml = (lines: string[]): string | undefined => {
  const items = lines.map((line) => line.trim()).filter(Boolean);
  return items.length > 0 ? JSON.stringify(items) : undefined;
};

/** Chaîne d'une valeur YAML scalaire (`/games/x.zip`, `"a b"`) ; `null` si ce n'est pas une simple chaîne. */
export const scalarString = (yamlText: string | undefined): string | null => {
  const text = yamlText?.trim();
  if (!text || /^[[{]|^-(\s|$)/.test(text) || text.includes("\n")) return null;
  // `clé: valeur` écrit sans guillemets = table, pas une chaîne
  if (!/^["']/.test(text) && /:(\s|$)/.test(text)) return null;
  return unquote(text);
};

/** Nom sûr pour un fichier généré à partir d'un nom d'entrée. */
export const fileSlug = (name: string): string => name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/\.{2,}/g, ".").replace(/^[-.]+|[-.]+$/g, "") || "entry";

/**
 * Dossier d'une version d'une entrée : `/games/<jeu>/<canal>/<entrée>/<version>/`. Tout ce qu'une version produit (archive,
 * manifeste, fichiers) y vit : supprimer une ancienne version = supprimer ce dossier ; une entrée inchangée garde le sien.
 */
export const versionFolder = (gameId: string, channel: string, entry: string, version?: string): string =>
  `/games/${gameId}/${channel}/${fileSlug(entry)}/${fileSlug(version || "0")}/`;

/** Lien par défaut d'un fichier produit pour une entrée (`platform` : un fichier par plateforme, sinon `all`). */
export const suggestLink = (
  gameId: string,
  channel: string,
  entry: string,
  kind: "zip" | "tar" | "manifest" | "files" | "mods",
  version?: string,
  platform = "all",
): string => {
  const slug = fileSlug(entry);
  const suffix = platform === "all" ? "" : `-${platform}`;
  const base = `${versionFolder(gameId, channel, entry, version)}${slug}-${fileSlug(version || "0")}${suffix}`;
  if (kind === "zip") return `${base}.zip`;
  if (kind === "tar") return `${base}.tar.gz`;
  if (kind === "manifest") return `${base}.hash.json`;
  if (kind === "mods") return `${base}.mods.json`;
  return `${versionFolder(gameId, channel, entry, version)}files${suffix}/`;
};

/** Un lien de fichier du serveur : `/chemin` sans `..`, ou URL https. */
export const isServerLink = (link: string): boolean => /^\/(?!\/)[^\s]*$/.test(link) && !link.split("/").includes("..");

export const PLATFORM_KEYS = ["win32", "linux", "darwin", "default"] as const;

/** Forme de l'éditeur d'une option : chaîne, table par plateforme, liste de lignes ou YAML libre. */
export type OptionShape = "text" | "platform" | "lines" | "yaml";

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Table `{ win32: "…", linux: "…" }` de chaînes ; `null` si la valeur n'est pas une simple table par plateforme. */
export const readPlatformTable = (yamlText: string | undefined): Record<string, string> | null => {
  if (!yamlText?.trim()) return null;
  let value: unknown;
  try {
    value = parseYaml(yamlText);
  } catch {
    return null;
  }
  if (!isPlainObject(value)) return null;
  const table: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (!(PLATFORM_KEYS as readonly string[]).includes(key) || (typeof item !== "string" && typeof item !== "number")) return null;
    table[key] = String(item);
  }
  return Object.keys(table).length > 0 ? table : null;
};

/** Table → YAML (`undefined` quand toutes les valeurs sont vides : l'option est retirée). */
export const platformTableToYaml = (table: Record<string, string>): string | undefined => {
  const entries = PLATFORM_KEYS.flatMap((key) => (table[key]?.trim() ? [[key, table[key].trim()] as const] : []));
  return entries.length > 0 ? JSON.stringify(Object.fromEntries(entries)) : undefined;
};

/** Éditeur adapté à la valeur actuelle : une valeur trop complexe pour la forme prévue passe en YAML libre. */
export const optionShape = (spec: { kind: "text" | "lines" | "yaml"; perPlatform: boolean }, yamlText: string): OptionShape => {
  if (scalarString(yamlText) !== null) return "text";
  if (spec.kind === "text" && spec.perPlatform && readPlatformTable(yamlText)) return "platform";
  if (spec.kind === "lines" && simpleList(yamlText) !== null) return "lines";
  return "yaml";
};
