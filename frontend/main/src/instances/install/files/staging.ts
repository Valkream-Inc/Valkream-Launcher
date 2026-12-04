/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Installation en deux temps : les providers téléchargent et extraient d'abord dans un
 * dossier de préparation (`.tmp/<entrée>.stage`), puis `commitStaged` bascule les fichiers
 * prêts dans le dossier de l'entrée par de simples renommages (même disque : instantané).
 * Une coupure ou une erreur pendant la préparation ne touche donc jamais l'installation.
 *
 * Pendant la bascule elle-même, un petit journal (`<stage>.commit.json`) note la destination :
 * après une coupure, `resumeInterruptedCommits` termine la bascule au prochain lancement au lieu
 * de laisser l'entrée à moitié mise à jour.
 */

import fs from "fs";
import path from "path";

/** Déplace un fichier ou un dossier (écrase la destination) ; renommage, ou copie + suppression sur un autre disque. */
export const moveFile = (source: string, destination: string): void => {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.rmSync(destination, { recursive: true, force: true });
  try {
    fs.renameSync(source, destination);
  } catch (error) {
    // Autre disque (EXDEV) ou fichier verrouillé : copie puis suppression de la source
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw error;
    fs.cpSync(source, destination, { recursive: true });
    fs.rmSync(source, { recursive: true, force: true });
  }
};

/** Deux fichiers au contenu identique (taille d'abord, puis lecture par blocs) : inutile de remplacer ni de sauvegarder. */
const sameContent = (a: string, b: string): boolean => {
  try {
    if (fs.statSync(a).size !== fs.statSync(b).size) return false;
    const fa = fs.openSync(a, "r");
    const fb = fs.openSync(b, "r");
    try {
      const ba = Buffer.allocUnsafe(1 << 20);
      const bb = Buffer.allocUnsafe(1 << 20);
      for (;;) {
        const n = fs.readSync(fa, ba, 0, ba.length, null);
        if (n === 0) return true;
        if (fs.readSync(fb, bb, 0, n, null) !== n || !ba.subarray(0, n).equals(bb.subarray(0, n))) return false;
      }
    } finally {
      fs.closeSync(fa);
      fs.closeSync(fb);
    }
  } catch {
    return false;
  }
};

/** Chemins relatifs (séparateur `/`) de tous les fichiers sous `directory`. */
const listFiles = (directory: string, prefix = ""): string[] =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const relative = prefix === "" ? item.name : `${prefix}/${item.name}`;
    return item.isDirectory() ? listFiles(path.join(directory, item.name), relative) : [relative];
  });

/** Suffixe du journal de bascule, à côté du dossier de préparation. */
export const COMMIT_JOURNAL_SUFFIX = ".commit.json";
const journalOf = (stageDir: string): string => `${stageDir}${COMMIT_JOURNAL_SUFFIX}`;

/** Sauvegarde de ce que la bascule remplace (voir `rollback.ts`) : appelé AVANT d'écrire chaque fichier. */
export interface CommitBackup {
  before(relative: string, destination: string): void;
}

/** Déplace tous les fichiers de `stageDir` vers `destDir` (écrase) puis supprime `stageDir`. */
export const commitStaged = (
  stageDir: string,
  destDir: string,
  onFile?: (relative: string, destination: string) => void,
  backup?: CommitBackup,
): void => {
  if (!fs.existsSync(stageDir)) return;
  const journal = journalOf(stageDir);
  fs.writeFileSync(journal, JSON.stringify({ destDir }));
  for (const relative of listFiles(stageDir)) {
    const destination = path.join(destDir, ...relative.split("/"));
    const source = path.join(stageDir, ...relative.split("/"));
    // Fichier inchangé : on le laisse en place (rien à remplacer, donc rien à garder pour le retour en arrière)
    if (backup && sameContent(source, destination)) {
      fs.rmSync(source, { force: true });
      continue;
    }
    backup?.before(relative, destination);
    moveFile(source, destination);
    onFile?.(relative, destination);
  }
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.rmSync(journal, { force: true });
};

/**
 * Termine les bascules interrompues (journal présent dans `tempDir`) ; à appeler avant le nettoyage
 * du dossier temporaire. Renvoie les dossiers d'entrée terminés. Un journal illisible ou sans dossier
 * de préparation est simplement supprimé.
 */
export const resumeInterruptedCommits = (tempDir: string): string[] => {
  let names: string[];
  try {
    names = fs.readdirSync(tempDir);
  } catch {
    return [];
  }
  const resumed: string[] = [];
  for (const name of names.filter((item) => item.endsWith(COMMIT_JOURNAL_SUFFIX))) {
    const journal = path.join(tempDir, name);
    const stageDir = path.join(tempDir, name.slice(0, -COMMIT_JOURNAL_SUFFIX.length));
    try {
      const { destDir } = JSON.parse(fs.readFileSync(journal, "utf8")) as { destDir?: unknown };
      if (typeof destDir === "string" && fs.existsSync(stageDir)) {
        commitStaged(stageDir, destDir);
        resumed.push(destDir);
      }
    } catch {
      // journal corrompu ou fichier verrouillé : on repart sur une synchro normale
    }
    fs.rmSync(journal, { force: true });
  }
  return resumed;
};

/** Déplace un fichier prêt vers le dossier de préparation. */
export const stageFile = (source: string, stageDir: string, relative: string): void =>
  moveFile(source, path.join(stageDir, ...relative.split("/")));
