/**
 * @author Valkream Team
 * @license MIT-NC
 */

import dns from "dns";
import net from "node:net";

import type { ServerInfos, ServerOnlineInfos } from "@shared/types";

import { baseUrl, noCache } from "./constants.js";
import { httpGet } from "../lib/net/http.js";
import type { ServerQueryConfig } from "../types/core.js";
import { errorOnce, errorResolved } from "../lib/log-throttle.js";

/** Durée pendant laquelle un « serveur joignable » est réutilisé. Un échec n'est JAMAIS mémorisé : la reconnexion est vue au tour suivant. */
const REACHABLE_TTL_MS = 15_000;

/** Mesure la latence d'ouverture de la connexion TCP du port configuré. */
export const queryTcpReachability = (server: ServerQueryConfig): Promise<ServerInfos> =>
  new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const socket = net.createConnection({ host: server.host, port: server.port });
    let settled = false;

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      socket.destroy();
      if (error) reject(error);
      else resolve({ status: "server reachable", ping: Date.now() - startedAt });
    };

    const timeout = setTimeout(
      () => finish(new Error(`TCP connection timed out after ${server.timeout} ms`)),
      server.timeout,
    );
    socket.once("connect", () => finish());
    socket.once("error", finish);
  });

/** Si le protocole GameDig ne répond pas, un port TCP joignable reste affiché comme en ligne avec son ping. */
export const queryWithTcpFallback = async (
  server: ServerQueryConfig,
  query: () => Promise<ServerOnlineInfos>,
): Promise<ServerInfos> => {
  const tcpProbe = queryTcpReachability(server).catch(() => null);
  try {
    return await query();
  } catch (error) {
    const reachable = await tcpProbe;
    if (reachable?.status === "server reachable") return reachable;
    throw error;
  }
};

/** Pseudos affichables : texte non vide, sans caractères de contrôle, dédoublonnés, triés, 100 au plus. */
export const playerNames = (players: ReadonlyArray<{ name?: unknown }> | undefined): string[] =>
  [...new Set((players ?? []).map((player) => (typeof player.name === "string" ? [...player.name].filter((c) => c.charCodeAt(0) > 31 && c.charCodeAt(0) !== 127).join("").trim().slice(0, 40) : "")).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 100);

class InfosManager {
  isServerReachable: boolean | null = null;
  isInternetConnected: boolean | null = null;
  private reachableAt = 0;
  private reachableCheck: Promise<boolean> | null = null;

  async getIsInternetConnected(hostname = "google.com"): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      // Toute erreur de résolution (ENOTFOUND, EAI_AGAIN…) = pas de connexion
      dns.lookup(hostname, (err) => {
        this.isInternetConnected = !err;
        resolve(!err);
      });
    });
  }

  /** `force` : ignore le résultat récent (utile juste avant une action réseau). */
  async getIsServerReachable(url = baseUrl, force = false): Promise<boolean> {
    if (!force && this.isServerReachable === true && Date.now() - this.reachableAt < REACHABLE_TTL_MS)
      return true;
    if (this.reachableCheck) return this.reachableCheck; // une seule vérification à la fois

    this.reachableCheck = (async () => {
      try {
        await httpGet(url, { timeout: 3000, noCache });
        this.isServerReachable = true;
        this.reachableAt = Date.now();
        return true;
      } catch (error) {
        console.error(
          "Error checking server reachability:",
          error instanceof Error ? error.message : String(error)
        );
        this.isServerReachable = false;
        return false;
      } finally {
        this.reachableCheck = null;
      }
    })();
    return this.reachableCheck;
  }

  /** Interroge GameDig ; si les stats ne sont pas exposées, un port TCP joignable fournit au moins le ping. */
  async getServerInfos(server: ServerQueryConfig): Promise<ServerInfos> {
    try {
      // Chargé à la demande : gamedig est lourd et n'est utile qu'à la première requête serveur
      const { GameDig } = await import("gamedig");
      const isWindrose = server.type === "windrose";
      // GameDig expose A2S_INFO via un type de jeu (ici Counter-Strike 2), pas `type: "valve"`.
      const queryConfig = isWindrose
        ? {
            ...server,
            type: "counterstrike2",
            givenPortOnly: true,
            maxRetries: 1,
            socketTimeout: Math.max(250, server.timeout - 250),
            attemptTimeout: Math.max(500, server.timeout),
          }
        : server;
      const result = await queryWithTcpFallback(server, async () => {
        const res = await GameDig.query(queryConfig);
        return {
          status: "server online",
          players: { online: res.numplayers, max: res.maxplayers },
          playerNames: playerNames(res.players),
          ping: res.ping,
        };
      });

      errorResolved(`server:${server.host}:${server.port}`);
      return result;
    } catch (err) {
      // Un serveur éteint est relu toutes les quelques secondes : on n'écrit la panne qu'une fois
      errorOnce(
        `server:${server.host}:${server.port}`,
        "Error getting server infos:",
        err instanceof Error ? err.message : String(err)
      );
      return { status: "server offline" };
    }
  }
}

export default new InfosManager();
