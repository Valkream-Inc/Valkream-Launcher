/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { app } from "electron";

import path from "path";
import { isDev } from "./src/core/constants.js";
import { loadDevExtensions } from "./src/core/dev-tools.js";
import DirsManager from "./src/core/dirs.js";
import LauncherManager from "./src/core/launcher.js";
import SettingsManager from "./src/core/settings.js";
import { configureNexusProtocolHandler } from "./src/instances/install/providers/nexus-protocol-handler.js";
import { acceptNexusProtocolUrl } from "./src/instances/install/providers/nexus-protocol.js";
import IpcHandlers from "./src/ipc/launcher-ipc.js";
import { abortAllSyncs } from "./src/ipc/sync-registry.js";
import { cleanupInterruptedMove, cleanupPendingRemovals, INSTANCES_DIR } from "./src/lib/fs/games-root.js";
import { syncUninstallPaths, UNINSTALL_PATHS_FILE } from "./src/lib/fs/uninstall-paths.js";
import { applyLauncherVersion, removeLegacyDirs } from "./src/lib/settings/launcher-version.js";
import * as MainWindow from "./src/windows/mainWindow.js";
import * as UpdateWindow from "./src/windows/updateWindow.js";

const nexusProtocolArgument = (argv: string[]): string | undefined =>
  argv.find((argument) => /^nxm:\/\//i.test(argument));

const initialNexusUrl = nexusProtocolArgument(process.argv);
if (initialNexusUrl) acceptNexusProtocolUrl(initialNexusUrl);

// Identité Windows (barre des tâches, index des applications) : suffixe « .dev » en développement
// pour ne pas se mélanger avec le launcher installé ni retomber sur l'identité de electron.exe.
if (process.platform === "win32") app.setAppUserModelId(isDev ? "com.valkream.launcher.dev" : "com.valkream.launcher");

// Pour garder les parformances quand l'app est en arrière plan
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");

if (!app.requestSingleInstanceLock() && !isDev) app.quit();
else {
  app.on("second-instance", (_event, argv) => {
    const protocolUrl = nexusProtocolArgument(argv);
    if (protocolUrl) acceptNexusProtocolUrl(protocolUrl);
    const window = MainWindow.getWindow();
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
  });
  app.on("open-url", (event, url) => {
    event.preventDefault();
    acceptNexusProtocolUrl(url);
  });
  app.whenReady().then(async () => {
    if (await SettingsManager.getSetting("nexusProtocolEnabled")) {
      try {
        if (!configureNexusProtocolHandler(true)) {
          await SettingsManager.setSetting("nexusProtocolEnabled", false);
          console.error("Impossible de réenregistrer le protocole Nexus nxm://.");
        }
      } catch (error) {
        console.error("Impossible de réenregistrer le protocole Nexus nxm:// :", error);
      }
    }
    if (isDev) await loadDevExtensions(); // React DevTools (avant la création des fenêtres)
    // Dossier des jeux : restes d'un déplacement interrompu, puis nettoyage si le launcher change de version majeure
    try {
      cleanupInterruptedMove(DirsManager.gamesRoot());
      cleanupPendingRemovals(DirsManager.pathsFile()); // anciens dossiers de jeux restés verrouillés après un déplacement
      if (!isDev) {
        // Liste des dossiers de jeux hors dossier par défaut, pour la désinstallation complète
        syncUninstallPaths({
          file: path.join(DirsManager.rootPath(), UNINSTALL_PATHS_FILE),
          gamesRoot: DirsManager.gamesRoot(),
          defaultRoot: DirsManager.rootPath(),
        });
        const { change, cleaned } = applyLauncherVersion({
          versionFile: DirsManager.versionFile(),
          instancesDir: path.join(DirsManager.gamesRoot(), INSTANCES_DIR),
          current: LauncherManager.getVersion(),
        });
        if (change === "major")
          console.log(`🧹 Nouvelle version majeure : ${cleaned.length} installation(s) nettoyée(s)`);
        // Ancien dossier `game` du launcher v2 (hors `instances/`) : supprimé à la première ouverture / mise à jour majeure
        if (change === "major" || change === "first-run")
          void removeLegacyDirs([DirsManager.rootPath(), DirsManager.gamesRoot()])
            .then(
              (removed) =>
                removed.length > 0 && console.log(`🧹 Ancien(s) dossier(s) supprimé(s) : ${removed.join(", ")}`),
            )
            .catch((error) => console.error("Suppression de l'ancien dossier impossible :", error));
      }
    } catch (error) {
      console.error("Nettoyage au démarrage impossible :", error);
    }

    // ⚙️ Initialisation des handlers IPC
    const ipcHandlers = new IpcHandlers();
    ipcHandlers.init();

    // Test de démarrage du build (scripts/check-runtime.ts) : tout est initialisé, on quitte sans ouvrir de fenêtre
    if (process.env.VALKREAM_SMOKE_TEST === "1") {
      console.log("SMOKE_TEST_OK");
      return app.exit(0);
    }

    // 🪟 Lancement de la fenêtre principale
    if (isDev) return MainWindow.createWindow();
    else UpdateWindow.createWindow();
  });
}

// Fermeture ou erreur fatale : on coupe les installations en cours (les partiels restent reprenables)
app.on("before-quit", abortAllSyncs);
process.on("uncaughtException", (error) => {
  console.error("❌ Erreur non gérée :", error);
  abortAllSyncs();
});
process.on("unhandledRejection", (reason) => {
  console.error("❌ Promesse rejetée non gérée :", reason);
  abortAllSyncs();
});

// Quitte l'application quand toutes les fenêtres sont fermées (sauf macOS)
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// macOS : recrée une fenêtre si aucune fenêtre n'est ouverte lors du clic sur l'icône du dock
app.on("activate", () => {
  if (!MainWindow.isWindowOpen()) {
    if (isDev) MainWindow.createWindow();
    else UpdateWindow.createWindow();
  }
});
