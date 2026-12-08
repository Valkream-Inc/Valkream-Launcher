/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil admin « comparer deux latest.yml » (alpha vs beta vs stable, ou avant / après une publication) :
 * entrées ajoutées, retirées ou modifiées, champ par champ.
 */

import type { ReleaseComparison } from "@shared/types";
import { isObject } from "../../lib/format/guards.js";

const show = (value: unknown): string =>
  value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);

/** Aplatit `palier.entrée` → fiche de l'entrée (les clés non-objets de la racine, comme `version`, sont ignorées). */
const entriesOf = (release: unknown): Map<string, Record<string, unknown>> => {
  const map = new Map<string, Record<string, unknown>>();
  if (!isObject(release)) return map;
  for (const [tier, entries] of Object.entries(release)) {
    if (!isObject(entries)) continue;
    for (const [name, entry] of Object.entries(entries)) {
      if (isObject(entry)) map.set(`${tier}.${name}`, entry);
    }
  }
  return map;
};

export const compareReleases = (a: unknown, b: unknown): ReleaseComparison => {
  const left = entriesOf(a);
  const right = entriesOf(b);
  const changed: ReleaseComparison["changed"] = [];
  for (const [key, entryA] of left) {
    const entryB = right.get(key);
    if (!entryB) continue;
    for (const field of new Set([...Object.keys(entryA), ...Object.keys(entryB)])) {
      if (JSON.stringify(entryA[field]) !== JSON.stringify(entryB[field])) {
        changed.push({ field: `${key}.${field}`, from: show(entryA[field]), to: show(entryB[field]) });
      }
    }
  }
  const version = (release: unknown): string => (isObject(release) ? show(release.version) : "—");
  return {
    versionA: version(a),
    versionB: version(b),
    added: [...right.keys()].filter((key) => !left.has(key)),
    removed: [...left.keys()].filter((key) => !right.has(key)),
    changed,
  };
};
