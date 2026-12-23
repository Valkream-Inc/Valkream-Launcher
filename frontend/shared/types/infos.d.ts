/**
 * @author Valkream Team
 * @license MIT-NC
 */

import type { LocalizedText } from "./instance.js";

/** Contenu de `games/<id>/config/event.json` (l'image est normalisée côté main). */
export interface GameEvent {
  /** Chaîne, ou `{ "fr": "…", "en": "…" }` (repli sur le français). */
  name: LocalizedText;
  enabled: boolean;
  date: string;
  description: LocalizedText;
  image: string;
  link: string;
}

/** Contenu de `games/<id>/config/maintenance.json`. */
export interface Maintenance {
  /** Interrupteur général : `false` = aucune maintenance (annoncée ou en cours). */
  enabled: boolean;
  description: LocalizedText;
  /** Début (date ISO) : avant cette date la maintenance est seulement annoncée ; sans date, elle est en cours. */
  start_date?: string;
  /** Fin prévue (date ISO) : indicative, la maintenance continue tant que `enabled` reste vrai. */
  end_date: string;
}

/** `upcoming` : annoncée (le jeu reste lançable) ; `active` : en cours (lancement bloqué). */
export type MaintenanceStatus = "none" | "upcoming" | "active";

export interface ServerOnlineInfos {
  status: "server online";
  players: { online: number; max: number };
  /** Pseudos des joueurs connectés (si le jeu les expose), triés, 100 au plus. */
  playerNames?: string[];
  ping: number;
}

export interface ServerOfflineInfos {
  status: "server offline";
}

/** Le port TCP répond, mais le protocole du jeu ne fournit pas de statistiques GameDig. */
export interface ServerReachableInfos {
  status: "server reachable";
  ping: number;
}

export type ServerInfos = ServerOnlineInfos | ServerReachableInfos | ServerOfflineInfos;

/** Réponse de `electron_API.getInstanceInfos(id)`. `false` si indisponible. */
export interface CheckInfosResult {
  serverInfos: ServerInfos;
  event: GameEvent | false;
  maintenance: Maintenance | false;
  /** État de la maintenance à l'instant de la réponse (calculé par le main). */
  maintenanceStatus: MaintenanceStatus;
  /** Disponibilité du serveur de jeu depuis l'ouverture du launcher (`null` : pas encore de mesure). */
  availability: ServerAvailability | null;
  /** `steam://connect/ip:port` : seulement pour un jeu Steam sans commande ni argument de lancement. */
  joinUrl?: string;
}

/** Historique de disponibilité du serveur de jeu (mesures prises pendant que le launcher tourne). */
export interface ServerAvailability {
  /** Part des mesures « en ligne » (0-100) sur la fenêtre gardée. */
  uptimePct: number;
  samples: number;
  /** Début de la première mesure (ms epoch). */
  since: number;
  /** Dernier changement d'état observé (ms epoch), absent si l'état n'a pas changé. */
  lastChange?: { online: boolean; at: number };
}
