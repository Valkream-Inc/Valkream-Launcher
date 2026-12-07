/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Retour à la version précédente d'une entrée (rollback local).
 *
 * Pendant une mise à jour, tout ce que la bascule remplace ou retire est DÉPLACÉ (renommage, instantané,
 * même disque) dans `<installation>/.rollback/<entrée>/files` au lieu d'être supprimé, et la liste des
 * fichiers ajoutés est notée. On ne garde que la mise à jour la plus récente de chaque entrée : la
 * suivante remplace la sauvegarde. Coût disque : la taille des seuls fichiers remplacés.
 *
 * Restaurer = supprimer les fichiers ajoutés, remettre les fichiers sauvegardés, remettre l'état
 * enregistré (version, hash) et « épingler » la version qu'on vient de quitter : l'entrée n'est plus
 * proposée en mise à jour tant que le remote ne change pas ou que le joueur ne le demande pas.
 */

import fs from "fs";
import path from "path";

import { LocalizedError } from "../../../lib/errors/localized-error.js";
import { resolveInside } from "../../../lib/fs/paths.js";
import { readInstallState, writeInstallState } from "../state/install-store.js";
import { type CommitBackup, moveFile } from "./staging.js";

export const ROLLBACK_DIR = ".rollback";
const RECORD_FILE = "rollback.json";
const FILES_DIR = "files";

export interface RollbackRecord {
  entry: string;
  /** Version restaurée par le retour en arrière (celle d'avant la mise à jour). */
  fromVersion: string;
  fromHash?: string;
  fromOwned?: string[];
  fromPath?: string;
  /** Version installée par la mise à jour (celle qu'on quitte). */
  toVersion: string;
  toHash?: string;
  createdAt: string;
  /** Dossier de l'entrée, relatif à l'installation. */
  entryDir: string;
  /** Fichiers ou dossiers (relatifs à l'entrée) mis de côté. */
  replaced: string[];
  /** Fichiers créés par la mise à jour : supprimés au retour en arrière. */
  added: string[];
}

const slotOf = (installDir: string, entry: string): string => path.join(installDir, ROLLBACK_DIR, encodeURIComponent(entry));
const nextOf = (installDir: string, entry: string): string => `${slotOf(installDir, entry)}.next`;

/** Sauvegarde en cours d'une mise à jour : implémente `CommitBackup` et `discard`. */
export class EntryBackup implements CommitBackup {
  readonly replaced = new Set<string>();
  readonly added: string[] = [];

  constructor(
    private readonly filesDir: string,
    private readonly entryDir: string,
  ) {}

  private toRelative(target: string): string {
    return path.relative(this.entryDir, target).split(path.sep).join("/");
  }

  /** Met `target` (fichier ou dossier de l'entrée) de côté ; rien si absent. */
  discard(target: string): void {
    if (!fs.existsSync(target)) return;
    const relative = this.toRelative(target);
    if (relative === "" || relative.startsWith("..")) {
      fs.rmSync(target, { recursive: true, force: true }); // hors de l'entrée : jamais sauvegardé
      return;
    }
    // Déjà sauvegardé plus haut (dossier entier) : rien de plus à garder
    for (const root of this.replaced) if (relative === root || relative.startsWith(`${root}/`)) return fs.rmSync(target, { recursive: true, force: true });
    moveFile(target, path.join(this.filesDir, ...relative.split("/")));
    this.replaced.add(relative);
  }

  before(relative: string, destination: string): void {
    const existing = fs.statSync(destination, { throwIfNoEntry: false });
    if (!existing) {
      this.added.push(relative);
      return;
    }
    if (existing.isFile()) this.discard(destination);
  }

  get isEmpty(): boolean {
    return this.replaced.size === 0 && this.added.length === 0;
  }
}

/** Prépare la sauvegarde d'une mise à jour (écarte une préparation précédente abandonnée). */
export const beginEntryBackup = (installDir: string, entry: string, entryDir: string): EntryBackup => {
  const next = nextOf(installDir, entry);
  fs.rmSync(next, { recursive: true, force: true });
  const filesDir = path.join(next, FILES_DIR);
  fs.mkdirSync(filesDir, { recursive: true });
  return new EntryBackup(filesDir, entryDir);
};

/** Mise à jour échouée ou annulée : la sauvegarde en préparation est jetée (les fichiers déjà mis de côté sont remis par `abandon`). */
export const abandonEntryBackup = (installDir: string, entry: string, backup: EntryBackup, entryDir: string): void => {
  const next = nextOf(installDir, entry);
  // Un échec après des déplacements : on remet ce qui avait été mis de côté, l'installation reste telle quelle
  for (const relative of backup.replaced) {
    const saved = path.join(next, FILES_DIR, ...relative.split("/"));
    if (fs.existsSync(saved)) moveFile(saved, path.join(entryDir, ...relative.split("/")));
  }
  fs.rmSync(next, { recursive: true, force: true });
};

/** Mise à jour réussie : la sauvegarde remplace celle de la mise à jour précédente. */
export const finishEntryBackup = (installDir: string, entry: string, backup: EntryBackup, meta: Omit<RollbackRecord, "entry" | "replaced" | "added" | "createdAt">, now: () => Date = () => new Date()): void => {
  const next = nextOf(installDir, entry);
  const slot = slotOf(installDir, entry);
  if (backup.isEmpty) {
    // Rien n'a changé sur le disque : la sauvegarde précédente ne correspond plus à l'état d'avant, on la libère
    fs.rmSync(next, { recursive: true, force: true });
    fs.rmSync(slot, { recursive: true, force: true });
    return;
  }
  const record: RollbackRecord = { entry, ...meta, createdAt: now().toISOString(), replaced: [...backup.replaced], added: backup.added };
  fs.writeFileSync(path.join(next, RECORD_FILE), JSON.stringify(record, null, 2));
  fs.rmSync(slot, { recursive: true, force: true });
  fs.renameSync(next, slot);
};

const isRecord = (value: unknown): value is RollbackRecord => {
  const record = value as RollbackRecord | null;
  return (
    typeof record === "object" &&
    record !== null &&
    typeof record.entry === "string" &&
    typeof record.fromVersion === "string" &&
    typeof record.toVersion === "string" &&
    typeof record.entryDir === "string" &&
    Array.isArray(record.replaced) &&
    Array.isArray(record.added)
  );
};

export const readRollback = (installDir: string, entry: string): RollbackRecord | undefined => {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(path.join(slotOf(installDir, entry), RECORD_FILE), "utf8"));
    return isRecord(value) && value.entry === entry ? value : undefined;
  } catch {
    return undefined;
  }
};

/** Retours en arrière possibles (une mise à jour sauvegardée par entrée). */
export const listRollbacks = (installDir: string): RollbackRecord[] => {
  let names: string[];
  try {
    names = fs.readdirSync(path.join(installDir, ROLLBACK_DIR));
  } catch {
    return [];
  }
  return names
    .filter((name) => !name.endsWith(".next"))
    .map((name) => {
      try {
        return readRollback(installDir, decodeURIComponent(name));
      } catch {
        return undefined;
      }
    })
    .filter((record): record is RollbackRecord => record !== undefined);
};

/** Supprime toutes les sauvegardes d'une installation (ou celle d'une entrée). */
export const clearRollbacks = (installDir: string, entry?: string): void => {
  if (entry === undefined) fs.rmSync(path.join(installDir, ROLLBACK_DIR), { recursive: true, force: true });
  else {
    fs.rmSync(slotOf(installDir, entry), { recursive: true, force: true });
    fs.rmSync(nextOf(installDir, entry), { recursive: true, force: true });
  }
};

/** Restaure l'entrée à sa version d'avant la dernière mise à jour. */
export const restoreEntry = (installDir: string, entry: string): RollbackRecord => {
  const record = readRollback(installDir, entry);
  if (!record) throw new LocalizedError("err.rollbackNone", { entry });
  const entryDir = resolveInside(installDir, record.entryDir);
  const filesDir = path.join(slotOf(installDir, entry), FILES_DIR);

  try {
    // 1) ce que la mise à jour a créé disparaît ; 2) ce qu'elle a remplacé ou retiré revient
    for (const relative of record.added) fs.rmSync(resolveInside(entryDir, relative), { force: true });
    for (const relative of record.replaced) {
      const saved = path.join(filesDir, ...relative.split("/"));
      if (fs.existsSync(saved)) moveFile(saved, resolveInside(entryDir, relative));
    }
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code ?? (error instanceof Error ? error.message : String(error));
    throw new LocalizedError("err.rollbackFailed", { entry, reason });
  }

  const state = readInstallState(installDir);
  state.entries[entry] = {
    version: record.fromVersion,
    ...(record.fromHash !== undefined ? { hash: record.fromHash } : {}),
    ...(record.fromOwned ? { owned: record.fromOwned } : {}),
    ...(record.fromPath !== undefined ? { path: record.fromPath } : {}),
    installedAt: new Date().toISOString(),
    rolledBack: { version: record.toVersion, ...(record.toHash !== undefined ? { hash: record.toHash } : {}) },
  };
  writeInstallState(installDir, state);
  clearRollbacks(installDir, entry);
  return record;
};

/** « Mettre à jour quand même » : lève l'épinglage, l'entrée redevient proposée en mise à jour. */
export const unpinEntry = (installDir: string, entry: string): void => {
  const state = readInstallState(installDir);
  const installed = state.entries[entry];
  if (!installed?.rolledBack) return;
  delete installed.rolledBack;
  writeInstallState(installDir, state);
};

/** Épingle une entrée installée dans une version choisie : le remote propose encore `version`, elle reste « à jour ». */
export const pinEntry = (installDir: string, entry: string, version: string, hash?: string): void => {
  const state = readInstallState(installDir);
  const installed = state.entries[entry];
  if (!installed) return;
  installed.rolledBack = { version, ...(hash !== undefined ? { hash } : {}) };
  writeInstallState(installDir, state);
};
