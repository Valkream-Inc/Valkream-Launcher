/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * État d'une maintenance planifiée. Module pur.
 * - `enabled: false` ou absente : aucune ;
 * - `start_date` dans le futur : annoncée à l'avance (le jeu reste lançable) ;
 * - sinon (pas de date de début, ou date passée) : en cours, le lancement est bloqué.
 * `end_date` est indicative : la maintenance ne se termine que lorsque l'admin passe `enabled` à faux.
 */

import type { Maintenance, MaintenanceStatus } from "@shared/types";

export const maintenanceStatus = (maintenance: Maintenance | false | undefined, now: number): MaintenanceStatus => {
  if (!maintenance || maintenance.enabled !== true) return "none";
  const start = maintenance.start_date ? Date.parse(maintenance.start_date) : Number.NaN;
  // Date de début absente ou illisible : la maintenance est considérée comme en cours
  return Number.isFinite(start) && start > now ? "upcoming" : "active";
};
