/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC du retour à la version précédente d'une entrée (voir `instances/install/files/rollback.ts`).
 */

import { ipcMain } from "electron";
import type { InstanceSyncProgress, OldVersionInfo } from "@shared/types";
import { throttleProgress } from "../lib/async/throttle-progress.js";
import { historyLinks, isVersionText } from "../instances/install/files/history-link.js";
import { RELEASE_TIERS } from "../instances/remote/release-options.js";
import { runSync } from "./sync-registry.js";
import { getInstanceInstaller } from "../instances/services.js";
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

/** Latest archivé d'une version : premier lien candidat (history/ puis à côté du latest) qui se lit. */
const findArchivedRelease = async (id: string, channel: Channel, version: unknown) => {
  if (!isVersionText(version)) throw new LocalizedError("err.oldVersionMissing", { version: String(version) });
  const inspector = getInstanceInspector();
  const current = await inspector.load(id, channel);
  if (!current.releaseLink) throw new LocalizedError("err.latestUnavailable");
  for (const link of historyLinks(current.releaseLink, version)) {
    const loaded = await inspector.load(id, channel, { releaseLink: link });
    if (loaded.release) return { link, loaded, current };
  }
  throw new LocalizedError("err.oldVersionMissing", { version });
};

export default function registerInstanceRollbackIpc(): void {
  // Entrées d'une ancienne version (latest archivé) comparées à ce qui est installé et à ce que le remote propose aujourd'hui
  ipcMain.handle("instances:old-version", async (_event, id: string, channel: Channel, version: unknown): Promise<OldVersionInfo[]> => {
    const { locations } = resolve(id, channel);
    const { loaded, current } = await findArchivedRelease(id, channel, version);
    const installed = readInstallState(locations.installDir).entries;
    return RELEASE_TIERS.flatMap((tier) =>
      Object.entries(loaded.release?.[tier] ?? {}).map(([entry, value]) => ({
        entry,
        version: String(value.version ?? ""),
        installedVersion: installed[entry]?.version,
        currentVersion: current.release?.[tier]?.[entry] ? String(current.release[tier][entry].version ?? "") : undefined,
      })),
    );
  });

  // Installe UNE entrée telle qu'elle était dans une ancienne version, puis l'épingle (la version du remote reste proposée)
  ipcMain.handle("instances:install-old", async (event, id: string, channel: Channel, version: unknown, entry: unknown) => {
    assertNotMoving();
    const { locations } = resolve(id, channel);
    assertIdle(locations.installDir);
    const name = entryName(entry);
    const { link, loaded } = await findArchivedRelease(id, channel, version);
    if (!RELEASE_TIERS.some((tier) => loaded.release?.[tier]?.[name])) throw new LocalizedError("err.oldVersionEntry", { entry: name, version: String(version) });
    const progress = throttleProgress<InstanceSyncProgress>(
      (item) => {
        if (!event.sender.isDestroyed()) event.sender.send("instances:progress", item);
      },
      (item) => `${item.entry ?? ""}|${item.step}|${item.messageKey ?? item.message ?? ""}`,
    );
    return runSync(locations.installDir, (signal) => getInstanceInstaller().sync(id, channel, { signal, onProgress: progress.push, only: { entry: name, releaseLink: link } })).finally(() => {
      progress.flush();
      getInstanceInfos().invalidate();
      getInstanceInspector().invalidate();
    });
  });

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
