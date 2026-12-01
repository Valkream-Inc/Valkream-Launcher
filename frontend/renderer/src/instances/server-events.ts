/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Changements d'état du serveur et de la maintenance qui méritent une notification (le joueur attend peut-être
 * que le serveur revienne ou que la maintenance se termine). Module pur.
 */

import type { MaintenanceStatus } from "@shared/types";

export interface InfosSnapshot {
  /** `null` : inconnu (premier chargement, changement de jeu). */
  online: boolean | null;
  maintenance: MaintenanceStatus | null;
}

export type ServerEvent = "serverBack" | "maintenanceEnded" | "maintenanceStarted";

/** Seule une transition entre deux états connus compte : jamais au premier chargement. */
export const serverEvents = (previous: InfosSnapshot | null, next: InfosSnapshot): ServerEvent[] => {
  if (!previous) return [];
  const events: ServerEvent[] = [];
  if (previous.online === false && next.online === true) events.push("serverBack");
  if (previous.maintenance === "active" && next.maintenance === "none") events.push("maintenanceEnded");
  if (previous.maintenance !== null && previous.maintenance !== "active" && next.maintenance === "active") events.push("maintenanceStarted");
  return events;
};
