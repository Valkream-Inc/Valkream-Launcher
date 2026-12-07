/**
 * preload.js
 * * This script runs before the renderer process (your React app) is loaded in the browser window.
 * It has access to both Node.js APIs and browser APIs, but it's isolated from the main window's global scope.
 * We use `contextBridge` to securely expose specific functions to the main window's global `window` object.
 *
 * This approach is crucial for security. We avoid setting `nodeIntegration: true` for the renderer,
 * which would give your web app full access to the Node.js environment. Instead, we only expose
 * the functions we explicitly allow.
 */
import { contextBridge, ipcRenderer } from "electron";

import type { ElectronAPI, GamesRootMove } from "@shared/types";

// Expose these window control functions to the renderer process (your React app).
// They will be available in the renderer as `window.electron_API.close()`, `window.electron_API.minimize()`, etc.
const electronAPI: ElectronAPI = {
  // general
  close: () => {
    ipcRenderer.send("main-window-close");
    ipcRenderer.send("app-quit");
  },

  // main windows
  minimize: () => ipcRenderer.send("main-window-minimize"),
  maximize: () => ipcRenderer.send("main-window-maximize"),
  isMaximized: () => ipcRenderer.invoke("get-is-maximized"),
  onMaximize: (callback) => ipcRenderer.on("on-maximize", () => callback()),
  onUnmaximize: (callback) => ipcRenderer.on("on-unmaximize", () => callback()),
  removeOnMaximize: (callback) =>
    ipcRenderer.removeListener("on-maximize", callback),
  removeOnUnmaximize: (callback) =>
    ipcRenderer.removeListener("on-unmaximize", callback),

  // infos
  versionLauncher: () => ipcRenderer.invoke("get-version:launcher"),

  // jeux : une seule API pour toutes les instances
  getInstances: () => ipcRenderer.invoke("instances:list"),
  getInstanceInfos: (id, channel) => ipcRenderer.invoke("instances:infos", id, channel),
  getInstanceStatus: (id, channel) =>
    ipcRenderer.invoke("instances:status", id, channel),
  getInstanceReport: (id, channel, options) =>
    ipcRenderer.invoke("instances:report", id, channel, options),
  getOldVersion: (id, channel, version) => ipcRenderer.invoke("instances:old-version", id, channel, version),
  installOldVersion: (id, channel, version, entry) => ipcRenderer.invoke("instances:install-old", id, channel, version, entry),
  getRollbackState: (id, channel) => ipcRenderer.invoke("instances:rollback-state", id, channel),
  rollbackEntry: (id, channel, entry) => ipcRenderer.invoke("instances:rollback", id, channel, entry),
  unpinEntry: (id, channel, entry) => ipcRenderer.invoke("instances:rollback-unpin", id, channel, entry),
  setTransfersPaused: (paused) => ipcRenderer.invoke("transfers:set-paused", paused),
  getTransfersPaused: () => ipcRenderer.invoke("transfers:get-paused"),
  syncInstance: (id, channel, options) =>
    ipcRenderer.invoke("instances:sync", id, channel, options),
  // outils admin
  toolsHashFolder: (ignore) => ipcRenderer.invoke("tools:hash-folder", ignore),
  toolsHashFile: (ignore) => ipcRenderer.invoke("tools:hash-file", ignore),
  toolsDepotVersions: (request) => ipcRenderer.invoke("tools:depot-versions", request),
  toolsDepotCancel: () => ipcRenderer.invoke("tools:depot-cancel"),
  toolsDepotExport: (results, snippet) => ipcRenderer.invoke("tools:depot-export", results, snippet),
  onToolsDepotProgress: (callback) =>
    ipcRenderer.on("tools:depot-progress", (_event, data) => callback(data)),
  onToolsArchiveProgress: (callback: (data: unknown) => void) => ipcRenderer.on("tools:archive-progress", (_event, data) => callback(data)),
  removeToolsArchiveProgressListeners: () => ipcRenderer.removeAllListeners("tools:archive-progress"),
  removeToolsDepotProgressListeners: () => ipcRenderer.removeAllListeners("tools:depot-progress"),
  toolsExportHash: (ignore) => ipcRenderer.invoke("tools:export-hash", ignore),
  nexusValidateKey: (key) => ipcRenderer.invoke("nexus:validate-key", key),
  toolsModsList: (source, apiUrl, key, withDependencies, community) =>
    ipcRenderer.invoke(
      "tools:mods-list",
      source,
      apiUrl,
      key,
      withDependencies,
      community,
    ),
  toolsOpenTextFile: () => ipcRenderer.invoke("tools:open-text-file"),
  toolsSettingsExport: () => ipcRenderer.invoke("tools:settings-export"),
  toolsSettingsImport: () => ipcRenderer.invoke("tools:settings-import"),
  toolsLatestEdit: (request: unknown) => ipcRenderer.invoke("tools:latest-edit", request),
  toolsRemoteGame: (id: unknown, channel: unknown) => ipcRenderer.invoke("tools:remote-game", id, channel),
  toolsFetchText: (link: unknown) => ipcRenderer.invoke("tools:fetch-text", link),
  toolsEntryOptions: () => ipcRenderer.invoke("tools:entry-options"),
  toolsScanMods: () => ipcRenderer.invoke("tools:scan-mods"),
  toolsClassifyMods: (ids: string[]) => ipcRenderer.invoke("tools:classify-mods", ids),
  toolsZipMods: (names: string[], format?: string) => ipcRenderer.invoke("tools:zip-mods", names, format),
  toolsBuildZip: (ignore: unknown, format?: string, folder?: string) => ipcRenderer.invoke("tools:build-zip", ignore, format, folder),
  toolsVersionsScan: (gameId) => ipcRenderer.invoke("tools:versions-scan", gameId),
  toolsVersionsDelete: (directory, gameId, versions, orphans) => ipcRenderer.invoke("tools:versions-delete", directory, gameId, versions, orphans),
  toolsSaveFiles: (files: unknown) => ipcRenderer.invoke("tools:save-files", files),
  toolsCheckLinks: (file: unknown) => ipcRenderer.invoke("tools:check-links", file),
  toolsCompareReleases: (a: unknown, b: unknown) => ipcRenderer.invoke("tools:compare-releases", a, b),
  toolsModUpdates: (source, api, key) => ipcRenderer.invoke("tools:mod-updates", source, api, key),
  onToolsProgress: (callback) =>
    ipcRenderer.on("tools:progress", (_event, data) => callback(data)),
  removeToolsProgressListeners: () =>
    ipcRenderer.removeAllListeners("tools:progress"),
  toolsSaveText: (defaultName, text) =>
    ipcRenderer.invoke("tools:save-text", defaultName, text),
  getInstanceLog: (id, channel) =>
    ipcRenderer.invoke("instances:log", id, channel),
  cancelInstanceSync: (id, channel) =>
    ipcRenderer.invoke("instances:cancel", id, channel),
  fetchChangelog: (link) => ipcRenderer.invoke("instances:fetch-changelog", link),
  launchPreview: (id, channel) => ipcRenderer.invoke("instances:launch-preview", id, channel),
  launchInstance: (id, channel) =>
    ipcRenderer.invoke("instances:launch", id, channel),
  openInstanceFolder: (id, channel) =>
    ipcRenderer.invoke("instances:open-folder", id, channel),
  uninstallInstance: (id, channel) =>
    ipcRenderer.invoke("instances:uninstall", id, channel),
  getDeprecatedInstalls: () => ipcRenderer.invoke("instances:deprecated"),
  uninstallDeprecated: (id, channel) =>
    ipcRenderer.invoke("instances:uninstall-deprecated", id, channel),
  onUninstallProgress: (callback) =>
    ipcRenderer.on("instances:uninstall-progress", (_event, data) => callback(data)),
  removeUninstallProgressListeners: () =>
    ipcRenderer.removeAllListeners("instances:uninstall-progress"),
  onInstanceProgress: (callback) =>
    ipcRenderer.on("instances:progress", (_event, data) => callback(data)),
  removeInstanceProgressListeners: () =>
    ipcRenderer.removeAllListeners("instances:progress"),
  pickInstanceSource: (id, channel) =>
    ipcRenderer.invoke("instances:pick-source", id, channel),
  clearInstanceSource: (id, channel) =>
    ipcRenderer.invoke("instances:clear-source", id, channel),
  depotDownloadInstance: (id, channel) =>
    ipcRenderer.invoke("instances:depot-download", id, channel),
  getDepotInfo: (id, channel) =>
    ipcRenderer.invoke("instances:depot-info", id, channel),
  cancelDepotDownload: (id, channel) =>
    ipcRenderer.invoke("instances:depot-cancel", id, channel),
  onDepotOutput: (callback) =>
    ipcRenderer.on("instances:depot-output", (_event, data) => callback(data)),
  removeDepotOutputListeners: () =>
    ipcRenderer.removeAllListeners("instances:depot-output"),
  setInstanceSetting: (id, channel, name, value) =>
    ipcRenderer.invoke("instances:set-setting", id, channel, name, value),

  // utils
  openLink: (url) => ipcRenderer.invoke("open-link", url),
  getSettings: (key) => ipcRenderer.invoke("get-settings", key),
  setSettings: (key, value) => ipcRenderer.invoke("set-settings", key, value),
  openDevTools: () => ipcRenderer.invoke("main-window-open-devTools"),
  openAppData: () => ipcRenderer.invoke("open-appdata"),
  uninstallLauncher: () => ipcRenderer.invoke("uninstall-launcher"),
  getGamesRoot: () => ipcRenderer.invoke("games-root:get"),
  getGamesRootMove: () => ipcRenderer.invoke("games-root:move-state"),
  onGamesRootProgress: (callback: (progress: GamesRootMove) => void): void => {
    ipcRenderer.on("games-root:progress", (_event, progress: unknown) => {
      callback(progress as GamesRootMove);
    });
  },
  removeGamesRootProgressListeners: () =>
    ipcRenderer.removeAllListeners("games-root:progress"),
  confirmGamesRoot: () => ipcRenderer.invoke("games-root:confirm"),
  changeGamesRoot: () => ipcRenderer.invoke("games-root:change"),
  resetGamesRoot: () => ipcRenderer.invoke("games-root:reset"),
  chooseFolder: () => ipcRenderer.invoke("choose-folder"),
};

contextBridge.exposeInMainWorld("electron_API", electronAPI);
