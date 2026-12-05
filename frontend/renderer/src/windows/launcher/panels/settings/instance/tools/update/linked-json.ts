/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Fichiers JSON du jeu édités dans l'assistant (notes de version, événement, maintenance) : lecture / écriture
 * sans perdre les clés inconnues. Fonctions pures (testées).
 */

import type { LocalizedText } from "@shared/types";

export type JsonObject = Record<string, unknown>;

/** Objet JSON d'un texte (vide → `{}`) ; `null` si le texte n'est pas un objet JSON. */
export const parseObject = (text: string): JsonObject | null => {
  if (!text.trim()) return {};
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
  } catch {
    return null;
  }
};

export const stringifyJson = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** Texte d'une langue d'un `LocalizedText` (repli sur l'autre langue pour l'aperçu). */
export const localizedPart = (value: unknown, lang: "fr" | "en"): string => {
  if (typeof value === "string") return lang === "fr" ? value : "";
  if (value && typeof value === "object") return String((value as { fr?: string; en?: string })[lang] ?? "");
  return "";
};

/** `{ fr, en }` ; une seule chaîne quand l'anglais est vide (même forme que les fichiers existants). */
export const toLocalized = (fr: string, en: string): LocalizedText => (en.trim() ? { fr, en } : fr);

/** Met à jour une clé d'un objet JSON ; une valeur vide retire la clé. */
export const withField = (text: string, key: string, value: unknown): string => {
  const data = parseObject(text) ?? {};
  if (value === "" || value === undefined) delete data[key];
  else data[key] = value;
  return stringifyJson(data);
};

/** Met à jour un texte localisé (fr / en) d'un objet JSON. */
export const withLocalized = (text: string, key: string, lang: "fr" | "en", value: string): string => {
  const data = parseObject(text) ?? {};
  const fr = lang === "fr" ? value : localizedPart(data[key], "fr");
  const en = lang === "en" ? value : localizedPart(data[key], "en");
  data[key] = toLocalized(fr, en);
  return stringifyJson(data);
};

/** Versions `x.y.z` de la plus récente à la plus ancienne ; le reste à la fin. */
const newestFirst = (versions: string[]): string[] =>
  [...versions].sort((a, b) => {
    const [x, y] = [a, b].map((version) => /^\d+\.\d+\.\d+$/.test(version) ? version.split(".").map(Number) : [-1, -1, -1]);
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });

/** Notes d'une version dans le `changelog.json` (`{ "X.Y.Z": notes }`). */
export const notesOf = (changelog: string, version: string): { fr: string; en: string } => {
  const notes = parseObject(changelog)?.[version];
  return { fr: localizedPart(notes, "fr"), en: localizedPart(notes, "en") };
};

/** Écrit les notes d'une version (vide : la version est retirée) ; versions rangées de la plus récente à la plus ancienne. */
export const withNotes = (changelog: string, version: string, fr: string, en: string): string => {
  const data = parseObject(changelog) ?? {};
  if (!fr.trim() && !en.trim()) delete data[version];
  else data[version] = toLocalized(fr, en);
  return stringifyJson(Object.fromEntries(newestFirst(Object.keys(data)).map((key) => [key, data[key]])));
};

export type MaintenancePreview = "none" | "upcoming" | "active";

/** Même règle que le launcher : désactivée = aucune ; début dans le futur = annoncée ; sinon en cours (lancement bloqué). */
export const maintenancePreview = (data: JsonObject, now: number): MaintenancePreview => {
  if (data.enabled !== true) return "none";
  const start = typeof data.start_date === "string" ? Date.parse(data.start_date) : Number.NaN;
  return Number.isFinite(start) && start > now ? "upcoming" : "active";
};

/** Date lisible (`fr-FR` / `en-GB`) ou le texte tel quel si illisible. */
export const formatDate = (value: unknown, lang: "fr" | "en"): string => {
  if (typeof value !== "string" || !value) return "";
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", { dateStyle: "long", timeStyle: /T\d/.test(value) ? "short" : undefined }) : value;
};

/** Contributeur en cours d'édition (rôle séparé par langue). */
export interface ContributorDraft {
  name: string;
  avatar: string;
  link: string;
  roleFr: string;
  roleEn: string;
}

/** Liste de contributeurs d'un `contributors.json` (vide → liste vide) ; `null` si ce n'est pas un tableau. */
export const contributorsOf = (text: string): ContributorDraft[] | null => {
  if (!text.trim()) return [];
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;
  return value.map((item) => {
    const data = item !== null && typeof item === "object" ? (item as JsonObject) : {};
    return { name: String(data.name ?? ""), avatar: String(data.avatar ?? ""), link: String(data.link ?? ""), roleFr: localizedPart(data.role, "fr"), roleEn: localizedPart(data.role, "en") };
  });
};

/** Écrit la liste ; les champs vides sont omis et les clés inconnues d'origine sont perdues (le format est fixe). */
export const contributorsToJson = (list: readonly ContributorDraft[]): string =>
  stringifyJson(
    list.map((item) => ({
      name: item.name,
      ...(item.avatar.trim() ? { avatar: item.avatar.trim() } : {}),
      ...(item.roleFr.trim() || item.roleEn.trim() ? { role: toLocalized(item.roleFr, item.roleEn) } : {}),
      ...(item.link.trim() ? { link: item.link.trim() } : {}),
    })),
  );

/**
 * Fusionne des mods générés dans la liste de l'onglet Mods (`mods.json`) : les mods de `removedIds` sont retirés, ceux de
 * `generated` remplacent l'élément de même `id` (à sa place) ou sont ajoutés à la fin ; tous les autres sont conservés tels quels.
 * Générer source après source (Hexium, admin, Thunderstore, personnalisés…) garde donc cet ordre. `null` si le texte n'est pas un tableau.
 */
export const mergeModsList = (existing: string, generated: readonly Record<string, unknown>[], removedIds: readonly string[] = []): string | null => {
  let list: unknown[];
  try {
    const value: unknown = existing.trim() ? JSON.parse(existing) : [];
    if (!Array.isArray(value)) return null;
    list = value;
  } catch {
    return null;
  }
  const removed = new Set(removedIds);
  const idOf = (item: unknown): string | undefined => (typeof item === "object" && item !== null && typeof (item as { id?: unknown }).id === "string" ? (item as { id: string }).id : undefined);
  const next = list.filter((item) => {
    const id = idOf(item);
    return id === undefined || !removed.has(id);
  });
  for (const mod of generated) {
    const id = idOf(mod);
    const index = id === undefined ? -1 : next.findIndex((item) => idOf(item) === id);
    if (index >= 0) next[index] = mod;
    else next.push(mod);
  }
  return `${JSON.stringify(next, null, 2)}\n`;
};
