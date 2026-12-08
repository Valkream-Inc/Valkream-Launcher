/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Mémorise le nom du compte Steam utilisé avec DepotDownloader (un simple fichier texte local, sans mot de
 * passe ni jeton : la session elle-même reste dans le stockage de DepotDownloader).
 */

import fs from "fs";
import path from "path";

import type { DepotAccountStore } from "./depot-download.js";

export const fileAccountStore = (file: string): DepotAccountStore => ({
  get() {
    try {
      const name = fs.readFileSync(file, "utf8").trim();
      return name === "" ? undefined : name;
    } catch {
      return undefined;
    }
  },
  set(name) {
    try {
      if (name === undefined) fs.rmSync(file, { force: true });
      else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, name, "utf8");
      }
    } catch {
      // Non bloquant : sans mémoire du compte, le QR code est simplement redemandé
    }
  },
});
