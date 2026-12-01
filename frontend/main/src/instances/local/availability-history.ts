/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Historique de disponibilité du serveur de jeu : une mesure au plus par minute, gardée 24 h (en mémoire :
 * valable tant que le launcher tourne). Module pur (l'horloge est passée en paramètre).
 */

import type { ServerAvailability } from "@shared/types";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;

interface Sample {
  at: number;
  online: boolean;
}

export class AvailabilityHistory {
  private readonly samples = new Map<string, Sample[]>();

  record(key: string, online: boolean, now: number): void {
    const list = (this.samples.get(key) ?? []).filter((sample) => now - sample.at < WINDOW_MS);
    const last = list[list.length - 1];
    // Une mesure par minute, sauf un changement d'état : il est noté tout de suite
    if (!last || last.online !== online || now - last.at >= MIN_GAP_MS) list.push({ at: now, online });
    this.samples.set(key, list);
  }

  summary(key: string, now: number): ServerAvailability | null {
    const list = (this.samples.get(key) ?? []).filter((sample) => now - sample.at < WINDOW_MS);
    if (list.length === 0) return null;
    const onlineCount = list.filter((sample) => sample.online).length;
    // Dernier changement : première mesure du dernier palier d'un même état
    let change: ServerAvailability["lastChange"];
    for (let i = list.length - 1; i > 0; i--) {
      if (list[i].online !== list[i - 1].online) {
        change = { online: list[i].online, at: list[i].at };
        break;
      }
    }
    return { uptimePct: Math.round((onlineCount / list.length) * 100), samples: list.length, since: list[0].at, ...(change ? { lastChange: change } : {}) };
  }
}
