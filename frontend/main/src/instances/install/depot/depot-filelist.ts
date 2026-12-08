/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Mise à jour Steam par différence : liste des fichiers à télécharger (`-filelist` de DepotDownloader).
 * Les fichiers déjà identiques au hash en ligne ne sont pas retéléchargés : pas de seconde copie du jeu,
 * pas de dossier `.DepotDownloader` à conserver.
 */

import fs from "fs";
import path from "path";

import { DEPOT_DIR } from "../game-source.js";

const FILE_NAME = "filelist.txt";

export const depotFileListPath = (installDir: string): string => path.join(installDir, DEPOT_DIR, FILE_NAME);

/** Au-delà de ce taux de fichiers à télécharger, la liste n'apporte rien : téléchargement complet. */
const FULL_RATIO = 0.9;

/**
 * Enregistre la liste (chemins relatifs au dossier du depot, séparateur `/`). Sans liste utile (installation
 * complète, noms que l'outil lirait comme motifs…), le fichier est supprimé et DepotDownloader télécharge tout.
 */
export const writeDepotFileList = (installDir: string, files: readonly string[], total: number): void => {
  const target = depotFileListPath(installDir);
  const usable =
    files.length > 0 &&
    files.length < total * FULL_RATIO &&
    // DepotDownloader lit « regex: » comme un motif : on ne laisse jamais un nom de fichier jouer ce rôle
    files.every((file) => !/^regex:/i.test(file) && !/[\r\n]/.test(file));
  if (!usable) {
    fs.rmSync(target, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${files.map((file) => file.replace(/\\/g, "/")).join("\n")}\n`);
};

/** Chemin de la liste à passer à DepotDownloader, si elle existe et n'est pas vide. */
export const readDepotFileList = (installDir: string): string | undefined => {
  const target = depotFileListPath(installDir);
  try {
    return fs.statSync(target).size > 0 ? target : undefined;
  } catch {
    return undefined;
  }
};

/** Fichiers listés (pour contrôler que le dossier téléchargé est complet). */
export const listedFiles = (installDir: string): string[] => {
  const target = readDepotFileList(installDir);
  return target ? fs.readFileSync(target, "utf8").split("\n").filter(Boolean) : [];
};

export const clearDepotFileList = (installDir: string): void => fs.rmSync(depotFileListPath(installDir), { force: true });
