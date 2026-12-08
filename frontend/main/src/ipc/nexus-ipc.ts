/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC Nexus Mods : vérification de la clé API du joueur (`/v1/users/validate.json`).
 */

import { ipcMain } from "electron";

import { NEXUS_API, nexusGetJson } from "../instances/install/providers/nexus.js";

export interface NexusKeyCheck {
  name: string;
  premium: boolean;
}

export default function registerNexusIpc(): void {
  ipcMain.handle("nexus:validate-key", async (_event, key: unknown): Promise<NexusKeyCheck> => {
    const info = (await nexusGetJson(`${NEXUS_API}/v1/users/validate.json`, String(key ?? ""))) as { name?: unknown; is_premium?: unknown };
    return { name: typeof info.name === "string" ? info.name : "", premium: info.is_premium === true };
  });
}
