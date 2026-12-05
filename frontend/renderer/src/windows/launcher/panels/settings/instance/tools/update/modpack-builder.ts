/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Génération des modpacks depuis un dossier `plugins` : lignes classées (Thunderstore / Hexium / personnalisé),
 * comparaison avec les listes déjà publiées, et JSON du modpack. Fonctions pures (testées).
 */

import type { ModScanItem, ModSource, ModVerdict } from "@shared/types";

import { parseObject, stringifyJson } from "./linked-json";
import { modId } from "./mod-helpers";

export type RowStatus = "new" | "changed" | "same";

export interface BuildRow {
  /** `Auteur-Nom`, ou le nom du dossier / fichier pour un mod personnalisé. */
  id: string;
  /** Version publiée dans la liste (celle du dossier si elle est connue, sinon la dernière de l'API). */
  version: string;
  /** Dernière version connue de l'API choisie. */
  latest: string | null;
  source: ModSource;
  status: RowStatus;
  included: boolean;
  /** Nom de l'élément du dossier (pour l'archive des mods personnalisés). */
  item: string;
  verdict?: ModVerdict;
}

const latestOf = (verdict: ModVerdict | undefined, source: ModSource): string | null => (source === "custom" ? null : (verdict?.[source] ?? null));

/** Version à publier d'un mod : celle du dossier, sinon la dernière de l'API. */
const versionFor = (item: ModScanItem, verdict: ModVerdict | undefined, source: ModSource): string => item.version ?? latestOf(verdict, source) ?? "";

export const statusOf = (id: string, version: string, existing: ReadonlyMap<string, string>): RowStatus => {
  const known = existing.get(id);
  return known === undefined ? "new" : known === version ? "same" : "changed";
};

export const rowsFromScan = (items: readonly ModScanItem[], verdicts: readonly ModVerdict[], existing: ReadonlyMap<string, string>): BuildRow[] => {
  const byId = new Map(verdicts.map((verdict) => [verdict.id, verdict]));
  return items.map((item) => {
    const id = item.id ?? item.name;
    const verdict = byId.get(id);
    const source: ModSource = item.id && verdict ? verdict.source : "custom";
    const version = source === "custom" ? "" : versionFor(item, verdict, source);
    return { id, version, latest: latestOf(verdict, source), source, status: source === "custom" ? "same" : statusOf(id, version, existing), included: true, item: item.name, verdict };
  });
};

/** Change la source d'une ligne et recalcule version, dernière version et statut. */
export const withSource = (row: BuildRow, source: ModSource, existing: ReadonlyMap<string, string>): BuildRow => {
  const latest = latestOf(row.verdict, source);
  const version = source === "custom" ? "" : (row.version || latest || "");
  return { ...row, source, latest, version, status: source === "custom" ? "same" : statusOf(row.id, version, existing) };
};

/** Lignes `Auteur-Nom-Version` d'une source, triées sans tenir compte de la casse (diff lisibles d'une publication à l'autre). */
export const dependenciesFor = (rows: readonly BuildRow[], source: ModSource): string[] =>
  rows
    .filter((row) => row.included && row.source === source && row.version)
    .map((row) => `${row.id}-${row.version}`)
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));

/** Mods des listes publiées qui ne sont plus dans le dossier. */
export const removedFrom = (existing: ReadonlyMap<string, string>, rows: readonly BuildRow[]): string[] => {
  const present = new Set(rows.filter((row) => row.included).map((row) => row.id));
  return [...existing.keys()].filter((id) => !present.has(id)).sort();
};

/** Table `id → version` d'une liste de dépendances. */
export const existingMap = (lists: readonly (readonly string[])[]): Map<string, string> => {
  const map = new Map<string, string>();
  for (const list of lists) for (const line of list) map.set(modId(line.trim()), line.trim().slice(modId(line.trim()).length + 1));
  return map;
};

/** JSON du modpack : repart du fichier existant (autres clés conservées) ou crée un manifeste minimal. */
export const buildModpackJson = (template: string | null, dependencies: readonly string[], version: string, fallbackName: string): string => {
  const data = (template ? parseObject(template) : null) ?? { name: fallbackName, description: "", version_number: version, website_url: "" };
  data.version_number = version;
  data.dependencies = [...dependencies];
  return stringifyJson(data);
};
