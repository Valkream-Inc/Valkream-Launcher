/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC du retour à la version précédente d'une entrée (voir `instances/install/files/rollback.ts`).
 */

import { ipcMain } from "electron";
import type { Channel, RollbackState } from "@shared/types";

import { readInstallState } from "../instances/install/state/install-store.js";
import { listRollbacks, restoreEntry, unpinEntry } from "../instances/install/files/rollback.js";
import { getInstanceInfos, getInstanceInspector } from "../instances/services.js";
import { LocalizedError } from "../lib/errors/localized-error.js";
import { assertIdle, assertNotMoving, resolve } from "./instance-ipc-common.js";

/** Nom d'entrée reçu du renderer : une chaîne non vide, jamais utilisée comme chemin telle quelle. */
const entryName = (value: unknown): string => {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) throw new LocalizedError("err.rollbackNone", { entry: String(value) });
  return value;
};

export const rollbackStateOf = (installDir: string): RollbackState => {
  const state = readInstallState(installDir);
  return {
    available: listRollbacks(installDir)
      // Une entrée désinstallée depuis n'a plus rien à restaurer
      .filter((record) => state.entries[record.entry] !== undefined)
      .map((record) => ({
        entry: record.entry,
        fromVersion: record.fromVersion,
        toVersion: record.toVersion,
        createdAt: record.createdAt,
        replaced: record.replaced.length,
        added: record.added.length,
      })),
    pinned: Object.entries(state.entries)
      .filter(([, installed]) => installed.rolledBack !== undefined)
      .map(([entry, installed]) => ({ entry, version: installed.rolledBack?.version ?? "", installedVersion: installed.version })),
  };
};

export default function registerInstanceRollbackIpc(): void {
  ipcMain.handle("instances:rollback-state", (_event, id: string, channel: Channel): RollbackState => rollbackStateOf(resolve(id, channel).locations.installDir));

  ipcMain.handle("instances:rollback", (_event, id: string, channel: Channel, entry: unknown) => {
    assertNotMoving();
    const { locations } = resolve(id, channel);
    assertIdle(locations.installDir); // jamais pendant une installation ou une vérification
    restoreEntry(locations.installDir, entryName(entry));
    getInstanceInfos().invalidate();
    getInstanceInspector().invalidate();
  });

  ipcMain.handle("instances:rollback-unpin", (_event, id: string, channel: Channel, entry: unknown) => {
    assertNotMoving();
    const { locations } = resolve(id, channel);
    assertIdle(locations.installDir);
    unpinEntry(locations.installDir, entryName(entry));
    getInstanceInfos().invalidate();
    getInstanceInspector().invalidate();
  });
}
