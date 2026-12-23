/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC Nexus Mods : vérification de la clé API du joueur (`/v1/users/validate.json`).
 */

import { BrowserWindow, dialog, ipcMain } from "electron";

import { NEXUS_API, nexusGetJson } from "../instances/install/providers/nexus.js";
import { configureNexusProtocolHandler } from "../instances/install/providers/nexus-protocol-handler.js";
import SettingsManager from "../core/settings.js";
import { LocalizedError } from "../lib/errors/localized-error.js";

export interface NexusKeyCheck {
  name: string;
  premium: boolean;
}

export default function registerNexusIpc(): void {
  ipcMain.handle("nexus:validate-key", async (_event, key: unknown): Promise<NexusKeyCheck> => {
    const info = (await nexusGetJson(`${NEXUS_API}/v1/users/validate.json`, String(key ?? ""))) as { name?: unknown; is_premium?: unknown };
    return { name: typeof info.name === "string" ? info.name : "", premium: info.is_premium === true };
  });
  ipcMain.handle("nexus:set-protocol-handler", async (event, enabled: unknown): Promise<boolean> => {
    if (typeof enabled !== "boolean") throw new LocalizedError("err.settingValue", { name: "nexusProtocolEnabled" });
    if (enabled) {
      const window = BrowserWindow.fromWebContents(event.sender);
      const english = (await SettingsManager.getSetting("language")) === "en";
      const options = {
        type: "warning" as const,
        buttons: english ? ["Enable", "Cancel"] : ["Activer", "Annuler"],
        defaultId: 1,
        cancelId: 1,
        title: "Nexus Mods",
        message: english
          ? "Allow Valkream Launcher to handle nxm:// links?"
          : "Autoriser Valkream Launcher à gérer les liens nxm:// ?",
        detail: english
          ? "This changes your operating system's nxm:// link association. Free Nexus downloads will open the Nexus page and wait for you to click Manual Download."
          : "Cela modifie l'association nxm:// de votre système. Pour les comptes Nexus gratuits, la page Nexus s'ouvrira et attendra votre clic sur « Manual Download ».",
      };
      const answer = window
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
      if (answer.response !== 0) return false;
      if (!configureNexusProtocolHandler(true)) throw new LocalizedError("err.nexusProtocolRegistration");
      await SettingsManager.setSetting("nexusProtocolEnabled", true);
      return true;
    }
    configureNexusProtocolHandler(false);
    await SettingsManager.setSetting("nexusProtocolEnabled", false);
    return false;
  });
}
