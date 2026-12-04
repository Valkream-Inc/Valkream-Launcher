/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC unique pour tous les jeux : chaque appel reçoit l'id de l'instance (et le canal).
 */

import { spawn } from "child_process";
import fs from "fs";
import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import type { Channel, InstanceSettingValue, InstanceSyncProgress } from "@shared/types";
import { throttleProgress } from "../lib/async/throttle-progress.js";
import { readInstallLog } from "../instances/install/state/install-log.js";
import { readInstanceSettings, writeInstanceSetting } from "../instances/install/state/install-store.js";
import { describeLaunchPlan, planLaunch } from "../instances/local/launch/launch.js";
import {
  getInstanceInfos,
  getInstanceInspector,
  getInstanceInstaller,
  getInstanceRegistry,
  getInstanceStatus,
} from "../instances/services.js";
import { baseUrl } from "../core/constants.js";
import { isFetchableLink, resolveLinkUrl } from "../instances/remote/link.js";
import { httpGetText } from "../lib/net/http.js";
import LauncherManager from "../core/launcher.js";
import { ensureSteamRunning, isSteamRunning } from "../instances/local/steam/steam.js";
import { cancelSync, runSync } from "./sync-registry.js";
import { clearGameSourceDir, writeGameSourceDir } from "../instances/install/game-source.js";
import { LocalizedError } from "../lib/errors/localized-error.js";
import { transfers } from "../lib/net/transfer-control.js";
import { assertNotMoving, resolve, listDeprecated } from "./instance-ipc-common.js";
import registerInstanceDepotIpc from "./instance-depot-ipc.js";
import registerInstanceRollbackIpc from "./instance-rollback-ipc.js";
import registerInstanceUninstallIpc from "./instance-uninstall-ipc.js";

const InstanceIpcHandlers = (): void => {
  // Le registre ne lève jamais : une instance injoignable ou invalide est décrite dans son résumé.
  ipcMain.handle("instances:list", () => getInstanceRegistry().list());

  // Serveur de jeu, événement et maintenance.
  ipcMain.handle("instances:infos", (_event, id: string, channel: Channel = "stable") => {
    resolve(id, channel);
    return getInstanceInfos().get(id, channel);
  });

  ipcMain.handle("instances:status", (_event, id: string, channel: Channel) => {
    resolve(id, channel);
    return getInstanceStatus(id, channel);
  });

  ipcMain.handle(
    "instances:report",
    (_event, id: string, channel: Channel, options?: { verify?: boolean }) => {
      resolve(id, channel);
      return getInstanceInspector().report(id, channel, { verify: options?.verify === true });
    }
  );

  ipcMain.handle(
    "instances:set-setting",
    (_event, id: string, channel: Channel, name: string, value: InstanceSettingValue) => {
      const { config, locations } = resolve(id, channel);
      return writeInstanceSetting(locations.installDir, name, value, config.defaultSettings);
    }
  );

  // Une synchronisation annulable par canal (clé = dossier d'installation) : relancer en remplace une bloquée.
  ipcMain.handle("instances:sync", (event, id: string, channel: Channel, options?: { repair?: boolean }) => {
    assertNotMoving();
    const { locations } = resolve(id, channel);
    // ≈ 5 événements par seconde : un changement d'étape / d'entrée / de message passe tout de suite
    const progress = throttleProgress<InstanceSyncProgress>(
      (item) => {
        if (!event.sender.isDestroyed()) event.sender.send("instances:progress", item);
      },
      (item) => `${item.entry ?? ""}|${item.step}|${item.messageKey ?? item.message ?? ""}`,
    );
    return runSync(locations.installDir, (signal) =>
      getInstanceInstaller().sync(id, channel, {
        repair: options?.repair === true,
        signal,
        onProgress: progress.push,
      })
    ).finally(() => {
      progress.flush();
      getInstanceInfos().invalidate();
      getInstanceInspector().invalidate();
    });
  });

  // Journal d'installation du canal (texte), pour le support.
  ipcMain.handle("instances:log", (_event, id: string, channel: Channel) => {
    const { locations } = resolve(id, channel);
    return readInstallLog(locations.installDir);
  });

  // Pause / reprise manuelle des téléchargements (la pause est levée à la fin de chaque synchronisation)
  ipcMain.handle("transfers:set-paused", (_event, paused: unknown) => {
    transfers.setPaused(paused === true);
    return transfers.isPaused();
  });
  ipcMain.handle("transfers:get-paused", () => transfers.isPaused());

  ipcMain.handle("instances:cancel", (_event, id: string, channel: Channel) => {
    const { locations } = resolve(id, channel);
    cancelSync(locations.installDir);
  });

  // Notes de version publiées par lien (.md) : lues ici (le renderer n'accède pas au réseau), taille bornée
  ipcMain.handle("instances:fetch-changelog", async (_event, link: unknown): Promise<string> => {
    if (!isFetchableLink(link)) throw new LocalizedError("err.invalidUrl");
    return (await httpGetText(resolveLinkUrl(link, baseUrl))).slice(0, 200_000);
  });

  // Aperçu de la commande effective (onglet Debug) : même plan que le lancement, sans rien exécuter
  ipcMain.handle("instances:launch-preview", async (_event, id: string, channel: Channel): Promise<string> => {
    const { config, locations } = resolve(id, channel);
    const settings = { ...config.defaultSettings, ...readInstanceSettings(locations.installDir) };
    try {
      return describeLaunchPlan(planLaunch(config, locations, settings));
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });

  ipcMain.handle("instances:launch", async (_event, id: string, channel: Channel) => {
    assertNotMoving();
    const { config, locations } = resolve(id, channel);
    // Maintenance en cours : lancement refusé (le bouton est déjà bloqué côté interface, ceci est le garde-fou)
    if ((await getInstanceInfos().maintenanceStatusOf(id, channel)) === "active") throw new LocalizedError("err.maintenance");

    // Une installation obsolète (désactivée, canal supprimé) n'a plus de remote à comparer : elle se lance telle
    // quelle si elle est présente. Sinon, on ne lance jamais un jeu dont une partie bloquante manque
    // (sauf hors ligne : on joue l'installé).
    const deprecated = (await listDeprecated()).some((item) => item.id === id && item.channel === channel);
    if (deprecated) {
      if (!fs.existsSync(locations.installDir)) throw new LocalizedError("err.gameDirMissing");
    } else {
      const status = await getInstanceStatus(id, channel);
      if (!status.canPlay) {
        throw new LocalizedError("err.notUpToDate");
      }
    }

    const settings = { ...config.defaultSettings, ...readInstanceSettings(locations.installDir) };
    const behavior = settings.launcherBehavior;
    const plan = planLaunch(config, locations, settings);

    // `launchSteam` : Steam doit tourner pour la vérification de possession du jeu.
    if (plan.kind === "executable" && plan.ensureSteam) {
      const result = await ensureSteamRunning({
        isRunning: () => isSteamRunning(),
        open: (url) => shell.openExternal(url),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      if (result === "timeout") console.warn("⚠️ Steam ne répond pas : lancement du jeu sans attendre.");
    }

    if (plan.kind === "steam") {
      await shell.openExternal(plan.url);
      if (behavior === "close") LauncherManager.close();
      return;
    }

    const child = spawn(plan.path, plan.args, { cwd: plan.cwd, stdio: "ignore", detached: behavior !== "hide" });
    // « hide » et « nothing » : on attend la fin du jeu (le renderer coupe la musique du fond pendant ce temps).
    // « hide » masque en plus le launcher et le réaffiche ensuite.
    if (behavior !== "close") {
      if (behavior === "hide") LauncherManager.hide();
      await new Promise<void>((done) => {
        child.once("error", () => done());
        child.once("exit", () => done());
      });
      if (behavior === "hide") LauncherManager.show();
      return;
    }
    child.unref();
    if (behavior === "close") LauncherManager.close();
  });

  ipcMain.handle("instances:open-folder", async (_event, id: string, channel: Channel) => {
    const { locations } = resolve(id, channel);
    if (!fs.existsSync(locations.installDir)) throw new LocalizedError("err.gameDirMissing");
    const error = await shell.openPath(locations.installDir);
    if (error) throw new Error(error);
  });

  // Solution « localiser l'installation » : le joueur choisit le dossier du jeu (lu, jamais modifié).
  ipcMain.handle("instances:pick-source", async (event, id: string, channel: Channel) => {
    assertNotMoving();
    const { locations } = resolve(id, channel);
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = { title: "Dossier d'installation du jeu", properties: ["openDirectory" as const] };
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    writeGameSourceDir(locations.installDir, result.filePaths[0]);
    return result.filePaths[0];
  });

  ipcMain.handle("instances:clear-source", (_event, id: string, channel: Channel) => {
    assertNotMoving();
    clearGameSourceDir(resolve(id, channel).locations.installDir);
  });

  registerInstanceDepotIpc();
  registerInstanceRollbackIpc();
  registerInstanceUninstallIpc();
};

export default InstanceIpcHandlers;
