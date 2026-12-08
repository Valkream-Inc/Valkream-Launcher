/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Écrire un hash dans une entrée d'un `latest.yml` au niveau du texte
 * (commentaires et mise en forme conservés).
 */

/** Une entrée d'un palier (`game-base.game`, `game-details.mods`…). */
export interface LatestEntryRef {
  tier: string;
  entry: string;
}

/** Entrées d'un latest.yml : lignes à 2 ou 4 espaces sous un palier racine. */
export const listEntries = (text: string): LatestEntryRef[] => {
  const result: LatestEntryRef[] = [];
  let tier = "";
  for (const line of text.split(/\r?\n/)) {
    const top = /^([\w-]+):\s*(?:#.*)?$/.exec(line);
    if (top) {
      tier = top[1];
      continue;
    }
    if (/^\S/.test(line)) {
      tier = "";
      continue;
    }
    const name = /^ {1,4}([^\s:#][^:]*):\s*(?:\{.*)?(?:#.*)?$/.exec(line);
    if (tier && name && /^(game-base|game-details)$/.test(tier)) result.push({ tier, entry: name[1].trim() });
  }
  return result;
};

/**
 * Met `hash` dans l'entrée `tier.entry` : remplace la ligne `hash:` existante (commentaire de fin gardé)
 * ou l'ajoute après `type:`. Renvoie null si l'entrée est introuvable.
 */
export const setEntryHash = (text: string, ref: LatestEntryRef, hash: string): string | null => {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  let tier = "";
  let inEntry = false;
  let entryIndent = 0;
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const top = /^([\w-]+):/.exec(line);
    if (top) {
      if (inEntry) {
        end = i;
        break;
      }
      tier = top[1];
      continue;
    }
    const name = /^( {1,4})([^\s:#][^:]*):/.exec(line);
    if (name && tier === ref.tier) {
      if (inEntry && name[1].length <= entryIndent) {
        end = i;
        break;
      }
      if (!inEntry && name[2].trim() === ref.entry) {
        inEntry = true;
        entryIndent = name[1].length;
        start = i;
      }
    }
  }
  if (start < 0) return null;
  let typeAt = -1;
  for (let i = start + 1; i < end; i++) {
    const match = /^(\s+)hash:\s*(["']?)[^"'#\s]*\2(\s*(?:#.*)?)$/.exec(lines[i]);
    if (match) {
      lines[i] = `${match[1]}hash: ${hash}${match[3]}`;
      return lines.join(eol);
    }
    if (/^\s+type:/.test(lines[i])) typeAt = i;
  }
  const at = typeAt >= 0 ? typeAt : start;
  const indent = " ".repeat(entryIndent + 2);
  lines.splice(at + 1, 0, `${indent}hash: ${hash}`);
  return lines.join(eol);
};
