/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC de désinstallation d'une instance (et des installations que le launcher ne propose plus).
 */

import fs from "fs";
import path from "path";
import { ipcMain } from "electron";
import type { Channel } from "@shared/types";
import instancesConfig from "../instances/instances.config.js";
import { getInstanceInfos, getInstanceRegistry } from "../instances/services.js";
import { instanceRootPath } from "../lib/fs/paths.js";
import { removeTreeWithProgress } from "../lib/fs/remove-progress.js";
import { deprecatedInstalls, scanInstalledInstances } from "../instances/local/installed-scan.js";
import DirsManager from "../core/dirs.js";
import { LocalizedError } from "../lib/errors/localized-error.js";
import { assertIdle, assertNotMoving, isChannel, resolve } from "./instance-ipc-common.js";

/** Installations que le launcher ne propose plus (id retiré, instance désactivée, canal supprimé). */
const listDeprecated = async () =>
  deprecatedInstalls(
    scanInstalledInstances(DirsManager.gamesRoot()),
    new Set(instancesConfig.map((item) => item.id)),
    await getInstanceRegistry().list(),
  );

/** Supprime un dossier d'installation en prévenant le renderer (`instances:uninstall-progress`, ~10 fois / s). */
const removeWithProgress = async (
  sender: Electron.WebContents,
  id: string,
  channel: Channel,
  dir: string,
): Promise<void> => {
  let last = 0;
  await removeTreeWithProgress(dir, ({ done, total }) => {
    const now = Date.now();
    if (done > 0 && done < total && now - last < 100) return;
    last = now;
    if (!sender.isDestroyed()) sender.send("instances:uninstall-progress", { id, channel, done, total });
  });
};

export default function registerInstanceUninstallIpc(): void {
  // Installations que le launcher ne propose plus : listées pour pouvoir les désinstaller
  ipcMain.handle("instances:deprecated", () => listDeprecated());

  // Désinstallation sans config : l'id ou le canal n'existe plus côté launcher (chemin validé, jamais hors des jeux)
  ipcMain.handle("instances:uninstall-deprecated", async (event, id: unknown, channel: unknown) => {
    assertNotMoving();
    if (typeof id !== "string" || !isChannel(channel)) throw new LocalizedError("err.invalidInstanceId", { id: String(id) });
    const installDir = instanceRootPath(DirsManager.gamesRoot(), id, channel);
    assertIdle(installDir);
    // Le renderer reconnaît ce message (texte traduit côté interface) : rien n'est installé là
    if (!fs.existsSync(installDir)) throw new Error("err.notInstalled");
    await removeWithProgress(event.sender, id, channel, installDir);
    getInstanceInfos().invalidate();
    // Dossier du jeu vidé : retiré aussi (jamais s'il reste un autre canal)
    const gameDir = path.dirname(installDir);
    try {
      if (fs.readdirSync(gameDir).length === 0) fs.rmdirSync(gameDir);
    } catch {
      /* déjà supprimé */
    }
  });

  ipcMain.handle("instances:uninstall", async (event, id: string, channel: Channel) => {
    assertNotMoving();
    const { locations } = resolve(id, channel);
    assertIdle(locations.installDir);
    if (!fs.existsSync(locations.installDir)) throw new Error("err.notInstalled");
    // Un seul canal est supprimé : l'autre (stable/beta) n'est jamais touché.
    await removeWithProgress(event.sender, id, channel, locations.installDir);
    getInstanceInfos().invalidate();
  });
}
