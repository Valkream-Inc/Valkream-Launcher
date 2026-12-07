/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Versions publiées d'un jeu (dossier `games/<id>/` du serveur) : un `latest*.yml` ancien (archivé dans `<canal>/history/`)
 * est une version ; ce qu'il est seul à utiliser (archives, manifestes, dossiers de fichiers) est ce que sa suppression libère.
 * Logique pure (listes de fichiers et de textes en entrée) : les accès disque sont dans l'IPC.
 */

export interface TreeFile {
  /** Chemin relatif à `games/<id>/`, avec `/`. */
  path: string;
  size: number;
  mtime: number;
}

export interface TreeText {
  path: string;
  text: string;
}

export interface PublishedVersion {
  version: string;
  /** Le `latest*.yml` de cette version. */
  file: string;
  date: number;
  /** Utilisé par l'index : ne peut pas être supprimé. */
  current: boolean;
  /** Fichiers que cette version est la seule à utiliser. */
  exclusive: string[];
  size: number;
}

export interface VersionReport {
  versions: PublishedVersion[];
  /** Fichiers que plus aucun latest ni l'index n'utilise. */
  orphans: { files: string[]; size: number };
}

const isLatest = (path: string): boolean => /(^|\/)latest[^/]*\.ya?ml$/i.test(path);
const isKept = (path: string): boolean => path === "index.config.json" || path === "README.md" || isLatest(path);

/** Chemins (relatifs au jeu) des liens `/games/<jeu>/…` d'un texte. */
export const linksOf = (text: string, gameId: string): string[] => {
  const found = new Set<string>();
  const prefix = `/games/${gameId}/`;
  for (const match of text.matchAll(/\/games\/[^\s"',}\]]+/g)) {
    if (match[0].startsWith(prefix)) found.add(match[0].slice(prefix.length));
  }
  return [...found];
};

/** Le lien désigne ce fichier (lien direct) ou son dossier (lien terminé par `/` ou dossier de fichiers). */
const covers = (link: string, file: string): boolean => file === link || file.startsWith(link.endsWith("/") ? link : `${link}/`);

const versionOf = (text: string): string => /^version:\s*["']?([^\s"'#]+)/m.exec(text)?.[1] ?? "?";

/** Propriétaires de chaque fichier de données : l'index et chaque latest. */
const ownersOf = (files: TreeFile[], texts: TreeText[], gameId: string): Map<string, Set<string>> => {
  const owners = new Map<string, Set<string>>();
  const links = texts.map((item) => ({ owner: item.path, links: linksOf(item.text, gameId) }));
  for (const file of files) {
    if (isKept(file.path)) continue;
    const set = new Set<string>();
    for (const item of links) if (item.links.some((link) => covers(link, file.path))) set.add(item.owner);
    owners.set(file.path, set);
  }
  return owners;
};

export const analyzeVersions = (files: TreeFile[], texts: TreeText[], gameId: string): VersionReport => {
  const owners = ownersOf(files, texts, gameId);
  const sizes = new Map(files.map((file) => [file.path, file.size]));
  const index = texts.find((item) => item.path === "index.config.json");
  const indexLinks = new Set(index ? linksOf(index.text, gameId) : []);
  const versions: PublishedVersion[] = [];
  for (const item of texts) {
    if (!isLatest(item.path)) continue;
    const exclusive = [...owners].filter(([, set]) => set.size === 1 && set.has(item.path)).map(([path]) => path);
    versions.push({
      version: versionOf(item.text),
      file: item.path,
      date: files.find((file) => file.path === item.path)?.mtime ?? 0,
      current: indexLinks.has(item.path),
      exclusive,
      size: exclusive.reduce((sum, path) => sum + (sizes.get(path) ?? 0), 0),
    });
  }
  versions.sort((a, b) => Number(b.current) - Number(a.current) || b.date - a.date);
  const orphanFiles = [...owners].filter(([, set]) => set.size === 0).map(([path]) => path);
  return { versions, orphans: { files: orphanFiles, size: orphanFiles.reduce((sum, path) => sum + (sizes.get(path) ?? 0), 0) } };
};

/**
 * Fichiers à supprimer pour retirer les versions `remove` (leur latest + ce qu'elles seules utilisent, en tenant compte
 * des autres versions retirées en même temps) et, si demandé, les fichiers orphelins. Les versions courantes sont protégées.
 */
export const deletionPlan = (files: TreeFile[], texts: TreeText[], gameId: string, remove: string[], withOrphans: boolean): string[] => {
  const report = analyzeVersions(files, texts, gameId);
  const removable = new Set(report.versions.filter((item) => !item.current && remove.includes(item.file)).map((item) => item.file));
  const owners = ownersOf(files, texts, gameId);
  const doomed = new Set<string>(removable);
  for (const [path, set] of owners) {
    if (set.size === 0 ? withOrphans : [...set].every((owner) => removable.has(owner))) doomed.add(path);
  }
  return [...doomed].sort();
};
