/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides pures de l'assistant (testées) : listes de motifs, liens par défaut, lecture des chaînes d'une valeur YAML simple.
 */

import { parse as parseYaml } from "yaml";

export const ENTRY_TYPES = ["zip_url", "hash_url", "thunderstore_modpack_url", "nexus_modpack_url", "curseforge_modpack_url", "steam_library", "depot_steam", "empty"] as const;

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

/** Lien par défaut d'un fichier produit pour une entrée. */
export const suggestLink = (gameId: string, entry: string, kind: "zip" | "manifest" | "files", version?: string): string => {
  const slug = fileSlug(entry);
  if (kind === "zip") return `/games/${gameId}/${slug}${version ? `-${fileSlug(version)}` : ""}.zip`;
  if (kind === "manifest") return `/games/${gameId}/hash/${slug}.json`;
  return `/games/${gameId}/hash/${slug}/`;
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
