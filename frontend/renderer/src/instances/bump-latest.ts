/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Incrémenter un `latest.yml` au niveau du texte (commentaires et mise en forme conservés) :
 * `version` racine, `buildDate` du jour et, au choix, la `version` de chaque entrée.
 */

export type BumpPart = "major" | "minor" | "patch";

export interface BumpResult {
  text: string;
  from: string;
  to: string;
  /** Entrées dont la version a aussi été incrémentée (`palier.entrée`). */
  entries: string[];
}

/** « 1.2.3 » → « 1.2.4 » (ou minor / major) ; null si la version n'est pas de la forme x.y.z. */
export const bumpVersion = (version: string, part: BumpPart): string | null => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return null;
  const [major, minor, patch] = match.slice(1).map(Number);
  if (part === "major") return `${major + 1}.0.0`;
  if (part === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
};

const VERSION_LINE = /^(\s*version:\s*)(["']?)([^"'#\s]+)\2(\s*(?:#.*)?)$/;

/**
 * Incrémente `version` (racine) et met `buildDate` à `now`. Avec `withEntries`, les entrées
 * (lignes `version:` indentées sous un palier) sont incrémentées aussi, si elles sont de la forme x.y.z.
 * Renvoie null quand la version racine est absente ou illisible.
 */
export const bumpLatest = (text: string, part: BumpPart, now: Date, withEntries = false): BumpResult | null => {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  let from = "";
  let to = "";
  let tier = "";
  let entry = "";
  const entries: string[] = [];
  let dated = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const top = /^([\w-]+):/.exec(line);
    if (top) {
      tier = top[1];
      entry = "";
      const root = top[1] === "version" ? VERSION_LINE.exec(line) : null;
      if (root && !from) {
        const next = bumpVersion(root[3], part);
        if (!next) return null;
        from = root[3];
        to = next;
        lines[i] = `${root[1]}${root[2]}${next}${root[2]}${root[4]}`;
      } else if (top[1] === "buildDate" && !dated) {
        lines[i] = `buildDate: ${JSON.stringify(now.toISOString())}`;
        dated = true;
      }
      continue;
    }
    const name = /^ {1,4}([^\s:#][^:]*):\s*(?:#.*)?$/.exec(line);
    if (name) {
      entry = name[1].trim();
      continue;
    }
    if (withEntries && entry) {
      const match = VERSION_LINE.exec(line);
      if (match && /^\s+version:/.test(line)) {
        const next = bumpVersion(match[3], part);
        if (next) {
          lines[i] = `${match[1]}${match[2]}${next}${match[2]}${match[4]}`;
          entries.push(`${tier}.${entry}`);
        }
      }
    }
  }
  if (!from) return null;
  return { text: lines.join(eol), from, to, entries };
};

/**
 * Nom de l'archive d'une version : `latest.beta.yml` + `1.2.3` → `latest.beta.1.2.3.yml`.
 * Revenir en arrière = recopier cette archive sur le `latest*.yml` publié.
 */
export const archiveName = (fileName: string, version: string): string => {
  const match = /^(.*?)(\.ya?ml)?$/i.exec(fileName);
  return `${match?.[1] || "latest"}.${version}${match?.[2] ?? ".yml"}`;
};
