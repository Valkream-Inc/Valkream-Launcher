/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Lien du latest archivé d'une version (rangement de l'assistant : `<canal>/history/latest.<version>.yml`, ou à côté du
 * latest dans l'ancien rangement). Le launcher ne liste pas le serveur : la version est donnée, ces liens sont essayés.
 */

/** Nom archivé : `latest.beta.yml` + `1.2.3` → `latest.beta.1.2.3.yml` (même règle que l'assistant). */
export const archivedName = (fileName: string, version: string): string => {
  const match = /^(.*?)(\.ya?ml)?$/i.exec(fileName);
  return `${match?.[1] || "latest"}.${version}${match?.[2] ?? ".yml"}`;
};

/** Liens candidats (le dossier `history/` d'abord) du latest d'une version, à partir du lien du latest du canal. */
export const historyLinks = (releaseLink: string, version: string): string[] => {
  const slash = releaseLink.lastIndexOf("/");
  const directory = releaseLink.slice(0, slash + 1);
  const name = archivedName(releaseLink.slice(slash + 1), version);
  return [`${directory}history/${name}`, `${directory}${name}`];
};

/** Une version saisie : `1.2.3` ou similaire, jamais un chemin. */
export const isVersionText = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,40}$/.test(value);
