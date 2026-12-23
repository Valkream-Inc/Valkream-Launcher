/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides pures de la mise à jour automatique des mods d'un modpack : application des nouvelles versions à une liste
 * `Auteur-Nom-Version` (en ligne dans l'entrée, ou dans le JSON lié) et version suivante d'une entrée.
 */

import { parse } from "yaml";

import { stringifyJson, parseObject } from "./linked-json";

/** `Auteur-Nom-1.2.3` → `Auteur-Nom` (retire le dernier segment de version). */
export const modId = (dependency: string): string => dependency.replace(/-\d+(\.\d+)*$/, "");

/** Remplace la version des mods listés (`id` → dernière version) ; les autres lignes sont inchangées. */
export const updateDependencies = (list: readonly string[], latest: ReadonlyMap<string, string>): string[] =>
  list.map((line) => {
    const next = latest.get(modId(line.trim()));
    return next ? `${modId(line.trim())}-${next}` : line;
  });

/** Chemin pointé d'un tableau dans un objet (`dependencies`, `a.b`) ; `undefined` si absent. */
const arrayAt = (data: Record<string, unknown>, key: string): unknown[] | undefined => {
  let node: unknown = data;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return Array.isArray(node) ? node : undefined;
};

/** Liste des dépendances d'un JSON de modpack (`key` par défaut `dependencies`). */
export const dependenciesOf = (json: string, key = "dependencies"): string[] => {
  const data = parseObject(json);
  return (data && arrayAt(data, key)?.filter((item): item is string => typeof item === "string")) || [];
};

/** Réécrit le JSON du modpack avec les nouvelles versions et, si donné, `version_number`. */
export const withUpdatedDependencies = (json: string, key: string, latest: ReadonlyMap<string, string>, version?: string): string | null => {
  const data = parseObject(json);
  if (!data) return null;
  const list = arrayAt(data, key);
  if (!list) return null;
  list.splice(0, list.length, ...updateDependencies(list as string[], latest));
  if (version && "version_number" in data) data.version_number = version;
  return stringifyJson(data);
};

/** Version suivante d'une entrée : dernier nombre +1 (`1.0.30` → `1.0.31`, `7` → `8`) ; inchangée si autre forme. */
export const nextEntryVersion = (version: string): string => {
  const match = /^(.*?)(\d+)$/.exec(version.trim());
  return match ? `${match[1]}${Number(match[2]) + 1}` : version;
};

/** Remplace entièrement le tableau de dépendances au chemin `key` (créé s'il manque) et met `version_number` à jour. */
export const withDependencyList = (json: string | null, key: string, list: readonly string[], version: string, fallbackName: string): string | null => {
  const data = json === null ? { name: fallbackName, description: "", version_number: version, website_url: "" } : parseObject(json);
  if (!data) return null;
  const path = key.split(".").filter(Boolean);
  let node: Record<string, unknown> = data;
  for (const part of path.slice(0, -1)) {
    if (typeof node[part] !== "object" || node[part] === null || Array.isArray(node[part])) node[part] = {};
    node = node[part] as Record<string, unknown>;
  }
  node[path.at(-1) ?? "dependencies"] = [...list];
  if (version) data.version_number = version;
  return stringifyJson(data);
};

/** `Auteur-Nom`, `Auteur-Nom-1.2.3` ou page Thunderstore / Hexium d'un mod → identifiant (et version si donnée). */
export const parseModInput = (input: string): { id: string; version?: string } | null => {
  const text = input.trim().replace(/[",]/g, "");
  const page = /\/(?:package|p)\/([^/\s]+)\/([^/\s?#]+)(?:\/([\d.]+))?/.exec(text);
  if (page) return { id: `${page[1]}-${page[2]}`, version: page[3] };
  const match = /^([^-\s/]+)-([^-\s/]+)(?:-(\d+(?:\.\d+)*))?$/.exec(text);
  return match ? { id: `${match[1]}-${match[2]}`, version: match[3] } : null;
};

export interface ContentSlot {
  /** `all` pour un `content` sans table par plateforme, sinon la clé de la table (`win32`, `linux`, `darwin`, `default`…). */
  key: string;
  /** Lien (texte) ou liste inline (tableau) ; autre chose = non pris en charge. */
  value: unknown;
}

/** Emplacements de liste de mods d'un `content` (YAML) : un seul, ou un par clé d'une table par plateforme. */
export const contentSlots = (yamlText: string | undefined): { perPlatform: boolean; slots: ContentSlot[] } => {
  let value: unknown;
  try {
    value = yamlText?.trim() ? parse(yamlText) : undefined;
  } catch {
    value = undefined;
  }
  if (value === undefined || value === null) return { perPlatform: false, slots: [] };
  if (typeof value === "object" && !Array.isArray(value)) {
    if (Array.isArray((value as { files?: unknown }).files))
      return { perPlatform: false, slots: [{ key: "all", value }] };
    return { perPlatform: true, slots: Object.entries(value).map(([key, item]) => ({ key, value: item })) };
  }
  return { perPlatform: false, slots: [{ key: "all", value }] };
};

/** Nouveau `content` (JSON, YAML valide) : valeurs des emplacements donnés remplacées, les autres plateformes gardées telles quelles. */
export const withContentSlots = (yamlText: string | undefined, assignments: Readonly<Record<string, unknown>>): string => {
  const { perPlatform, slots } = contentSlots(yamlText);
  if (!perPlatform) return JSON.stringify(assignments.all ?? Object.values(assignments)[0]);
  return JSON.stringify({ ...Object.fromEntries(slots.map((slot) => [slot.key, slot.value])), ...assignments });
};

/** Valeur d'une option (`content`, `hash`…) pour un emplacement : `all` remplace tout, une plateforme complète (ou crée) la table par plateforme. */
export const withPlatformSlot = (yamlText: string | undefined, key: string, value: string): string => {
  if (key === "all") return JSON.stringify(value);
  const { perPlatform, slots } = contentSlots(yamlText);
  const base = perPlatform ? Object.fromEntries(slots.map((slot) => [slot.key, slot.value])) : {};
  return JSON.stringify({ ...base, [key]: value });
};
