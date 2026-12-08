/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC de la solution « DepotDownloader » d'une instance : version exacte du jeu, connexion par QR code.
 */

import os from "os";
import path from "path";
import { ipcMain } from "electron";
import type { Channel, DepotStepName } from "@shared/types";
import { getInstanceInspector } from "../instances/services.js";
import DirsManager from "../core/dirs.js";
import { cancelSync, runSync } from "./sync-registry.js";
import { readDepotFileList } from "../instances/install/depot/depot-filelist.js";
import { writeGameSourceDir } from "../instances/install/game-source.js";
import { DEPOT_DOWNLOADER_ASSETS, DEPOT_DOWNLOADER_VERSION } from "../instances/install/depot/depot-config.js";
import { depotAssetFor, ensureDepotDownloader } from "../instances/install/depot/depot-tool.js";
import { fileAccountStore } from "../instances/install/depot/depot-account.js";
import { depotOsOf, downloadWithDepot } from "../instances/install/depot/depot-download.js";
import { realDepotRunner } from "../instances/install/depot/depot-runner.js";
import { realInstallIO } from "../instances/install/real-io.js";
import { LocalizedError } from "../lib/errors/localized-error.js";
import { assertNotMoving, resolve } from "./instance-ipc-common.js";

/** Compte Steam mémorisé : le même pour le jeu et les outils (une seule session DepotDownloader). */
const depotAccount = () => fileAccountStore(path.join(DirsManager.rootPath(), "tools", "depot-account.txt"));

export default function registerInstanceDepotIpc(): void {
  // Solution « DepotDownloader » : la version exacte du jeu, connexion par QR code.
  // La sortie (QR code inclus) est envoyée ligne à ligne à l'interface.
  ipcMain.handle("instances:depot-download", async (event, id: string, channel: Channel) => {
    assertNotMoving();
    const { config, locations } = resolve(id, channel);
    const { release } = await getInstanceInspector().load(id, channel);
    const entry = [...Object.values(release?.["game-base"] ?? {}), ...Object.values(release?.["game-details"] ?? {})].find(
      (item) => (item.type === "steam_library" || item.type === "depot_steam") && item.depot !== undefined
    );
    if (!entry?.depot || config.steamAppId === undefined) throw new LocalizedError("err.noDepot");

    const platformKey = `${process.platform}-${os.arch()}`;
    if (!depotAssetFor(DEPOT_DOWNLOADER_ASSETS, platformKey)) {
      throw new LocalizedError("err.depotUnavailable");
    }
    const send = (payload: { line?: string; percent?: number; step?: DepotStepName }) => {
      if (!event.sender.isDestroyed()) event.sender.send("instances:depot-output", { id, channel, ...payload });
    };
    return runSync(`${locations.installDir}#depot`, async (signal) => {
      send({ step: "tool-verify" });
      const tool = await ensureDepotDownloader({
        toolsDir: path.join(DirsManager.rootPath(), "tools"),
        platformKey,
        assets: DEPOT_DOWNLOADER_ASSETS,
        io: realInstallIO,
        signal,
        onProgress: (percent) => send({ percent }),
        onStep: (step) => send({ step, percent: step === "tool-download" ? 0 : undefined }),
      });
      const dir = await downloadWithDepot({
        tool,
        runner: realDepotRunner,
        appId: config.steamAppId as number,
        depot: entry.depot as NonNullable<typeof entry.depot>,
        installDir: locations.installDir,
        os: depotOsOf(process.platform),
        // Mise à jour par différence : seuls les fichiers dont le hash en ligne diffère de l'installé
        fileList: readDepotFileList(locations.installDir),
        signal,
        onLine: (line) => send({ line }),
        onPercent: (percent) => send({ percent }),
        onStep: (step) => send({ step }),
        account: depotAccount(),
      });
      writeGameSourceDir(locations.installDir, dir);
      return dir;
    });
  });

  // Écran d'information affiché avant la première utilisation de DepotDownloader.
  ipcMain.handle("instances:depot-info", (_event, id: string, channel: Channel) => {
    const { locations } = resolve(id, channel);
    return {
      version: DEPOT_DOWNLOADER_VERSION,
      toolsDir: path.join(DirsManager.rootPath(), "tools", "depotdownloader"),
      downloadDir: path.join(locations.installDir, ".depot"),
      sourceUrl: "https://github.com/SteamRE/DepotDownloader",
    };
  });

  ipcMain.handle("instances:depot-cancel", (_event, id: string, channel: Channel) => {
    cancelSync(`${resolve(id, channel).locations.installDir}#depot`);
  });
}
