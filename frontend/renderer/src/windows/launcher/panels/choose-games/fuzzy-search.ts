/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Recherche floue des jeux : sans accents, tolérante aux fautes de frappe et aux sous-séquences.
 */

import type { FuzzyMatchResult } from "./choose-games.types";

// Normalise : minuscules, sans accents, sans espaces
export const normalize = (str: string): string =>
  str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

// Distance de Levenshtein (tolérance aux fautes de frappe)
export const levenshtein = (a: string, b: string): number => {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
};

// Correspondance floue basée sur la distance d'édition.
// Retourne null (pas de match) ou { distance, position } :
// - distance : 0 = sous-chaîne exacte, 1+ = nombre de fautes de frappe
// - position : index du meilleur match dans le texte (plus petit = mieux)
export const fuzzyMatch = (
  query: string,
  target: string,
): FuzzyMatchResult | null => {
  if (!query) return { distance: 0, position: 0 };
  if (!target) return null;

  // 1. Sous-chaîne exacte → distance 0
  const index = target.indexOf(query);
  if (index !== -1) return { distance: 0, position: index };

  // 2. Fautes de frappe : "valhiem" → "valheim"
  const maxDist =
    query.length >= 3 ? Math.max(1, Math.floor(query.length / 4)) : 0;
  if (maxDist > 0) {
    let best = Infinity;
    let position = 0;
    for (let len = query.length - 1; len <= query.length + 1; len++) {
      if (len < 1) continue;
      if (len >= target.length) {
        const d = levenshtein(query, target);
        if (d < best) {
          best = d;
          position = 0;
        }
        continue;
      }
      for (let i = 0; i + len <= target.length; i++) {
        const d = levenshtein(query, target.slice(i, i + len));
        if (d < best) {
          best = d;
          position = i;
        }
      }
    }
    if (best <= maxDist) return { distance: best, position };
  }

  // 3. Sous-séquence : "svn" → "seven" (classée après les fautes de frappe)
  let t = 0;
  let gaps = 0;
  let first = -1;
  for (const char of query) {
    const found = target.indexOf(char, t);
    if (found === -1) return null;
    if (first === -1) first = found;
    gaps += found - t;
    t = found + 1;
  }
  return { distance: maxDist + 1 + gaps / 100, position: first };
};
