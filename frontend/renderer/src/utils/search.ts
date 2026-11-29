/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Recherche des listes (mods, contributeurs) : texte sans accents, score de pertinence par champ pondéré,
 * tri alphabétique puis classement par pertinence.
 */

/** Minuscules, sans accents ni espaces autour. */
export const foldText = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/**
 * Calcule un score de pertinence (>= 0) pour une requête sur une cible donnée.
 * 0 signifie aucune correspondance.
 */
export function scoreField(query: string, target: string, weight = 1): number {
  if (!query || !target) return 0;

  if (target === query) return 1000 * weight;
  if (target.startsWith(query)) return 700 * weight;

  const subIndex = target.indexOf(query);
  if (subIndex !== -1) {
    const boundaryBonus =
      subIndex === 0 || /[\s\-_:/]/.test(target[subIndex - 1]) ? 120 : 0;
    return (500 - Math.min(subIndex, 200) + boundaryBonus) * weight;
  }

  let qIdx = 0;
  let score = 0;
  let streak = 0;
  let lastMatchIdx = -2;

  for (let i = 0; i < target.length && qIdx < query.length; i++) {
    if (target[i] === query[qIdx]) {
      streak = i === lastMatchIdx + 1 ? streak + 1 : 1;
      score += 25 + streak * 15;
      if (i === 0 || /[\s\-_:/]/.test(target[i - 1])) {
        score += 20;
      }
      lastMatchIdx = i;
      qIdx++;
    }
  }

  if (qIdx < query.length) return 0;

  const compactnessBonus = Math.max(
    0,
    60 - Math.max(0, target.length - query.length),
  );
  return (score + compactnessBonus) * weight;
}

/** Un champ cherché et son poids dans la pertinence. */
export interface SearchField {
  text: string;
  weight: number;
}

/** Pertinence d'un élément (0 = aucune correspondance) : un mot isolé ou la somme des mots de la requête. */
const rankFields = (query: string, fields: readonly SearchField[]): number => {
  const folded = fields.map((field) => ({ text: foldText(field.text), weight: field.weight }));
  const best = (needle: string) => Math.max(...folded.map((field) => scoreField(needle, field.text, field.weight)));
  const whole = best(query);

  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return whole;
  let total = 0;
  for (const token of tokens) {
    const score = best(token);
    if (score === 0) return whole; // un mot absent partout : seule la requête entière compte
    total += score;
  }
  return Math.max(whole, total * 1.1);
};

/** Ordre alphabétique insensible à la casse et aux accents, nombres dans l'ordre naturel. */
export const sortByName = <T,>(items: readonly T[], name: (item: T) => string | undefined): T[] =>
  [...items].sort((a, b) => (name(a) ?? "").localeCompare(name(b) ?? "", undefined, { sensitivity: "base", numeric: true }));

/** Sans requête : la liste telle quelle ; sinon les éléments qui correspondent, du plus pertinent au moins pertinent (stable). */
export const searchSorted = <T,>(sorted: readonly T[], rawQuery: string, fields: (item: T) => readonly SearchField[]): readonly T[] => {
  const query = foldText(rawQuery);
  if (!query) return sorted;
  return sorted
    .map((item, index) => ({ item, index, score: rankFields(query, fields(item)) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
};
