/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Infos d'accueil d'une instance : serveur de jeu, événement, maintenance.
 * L'événement et la maintenance sont décrits par l'index remote (lien ou donnée inline).
 * Les résultats sont gardés quelques secondes : l'accueil les interroge en boucle
 * (la requête au serveur de jeu, la plus coûteuse, est aussi partagée entre appels simultanés).
 */

import type {
  CheckInfosResult,
  GameEvent,
  Channel,
  GamePlatform,
  Maintenance,
  MaintenanceStatus,
  RemoteServer,
  ServerInfos,
} from "@shared/types";

import type { ServerQueryConfig } from "../../types/core.js";
import type { InstanceMainConfig } from "../instances.types.js";
import { loadRemoteIndex } from "../remote/InstanceRegistry.js";
import { checkServer } from "../remote/validate.js";
import { variantContext } from "../remote/variant-context.js";
import type { VariantContext } from "../remote/variants.js";
import type { ParamResolver } from "../remote/ParamResolver.js";
import { AvailabilityHistory } from "./availability-history.js";
import { maintenanceStatus } from "./maintenance.js";
import { LocalizedError } from "../../lib/errors/localized-error.js";
import { errorMessage } from "../../lib/format/guards.js";
import { errorOnce, errorResolved } from "../../lib/log-throttle.js";

export interface InfosOptions {
  configs: readonly InstanceMainConfig[];
  resolver: ParamResolver;
  platform: GamePlatform;
  queryServer: (server: ServerQueryConfig) => Promise<ServerInfos>;
  /** Durée de conservation de l'événement et de la maintenance (ms). */
  ttlMs?: number;
  /** Durée de conservation de la réponse du serveur de jeu (ms). */
  serverTtlMs?: number;
  now?: () => number;
}

interface Cached {
  at: number;
  event: GameEvent | false;
  maintenance: Maintenance | false;
  /** Adresse du serveur déclarée par le remote (sinon celle du launcher). */
  server: RemoteServer | false;
}

/** Clés définies d'un objet (une valeur `undefined` n'écrase pas la valeur par défaut). */
const definedOnly = <T extends object>(value: T | undefined): Partial<T> =>
  Object.fromEntries(Object.entries(value ?? {}).filter(([, item]) => item !== undefined)) as Partial<T>;

/**
 * « Rejoindre » : `steam://connect/hôte:port`, seulement si la config main de l'instance l'autorise
 * (`launchInServerDetails: true`).
 */
export const joinUrlFor = (
  config: Pick<InstanceMainConfig, "launchInServerDetails" | "server">,
  server?: { host: string; port: number },
): string | undefined => {
  const target = server ?? config.server;
  return config.launchInServerDetails === true && target
    ? `steam://connect/${target.host}:${target.port}`
    : undefined;
};

export class InstanceInfos {
  private readonly history = new AvailabilityHistory();
  private readonly cache = new Map<string, Cached>();
  private readonly servers = new Map<string, { at: number; value: Promise<ServerInfos> }>();

  constructor(private readonly options: InfosOptions) {}

  /** `channel` : canal affiché (l'événement et la maintenance peuvent différer d'un canal à l'autre). */
  async get(id: string, channel: Channel = "stable"): Promise<CheckInfosResult> {
    const config = this.options.configs.find((item) => item.id === id);
    if (!config) throw new LocalizedError("err.unknownInstance", { id });

    const remote = await this.remote(config, channel);
    const serverInfos: ServerInfos = config.server
      ? await this.server(config, remote.server || undefined)
      : { status: "server offline" };

    // Adresse effective (celle du remote par-dessus celle du launcher) : historique et lien « Rejoindre »
    const target = config.server
      ? { ...config.server, ...definedOnly(remote.server || undefined) }
      : undefined;
    const { now = Date.now } = this.options;
    const key = target ? `${config.id}|${target.host}:${target.port}` : `${config.id}|no-server`;
    this.history.record(key, serverInfos.status !== "server offline", now());
    return {
      serverInfos,
      event: remote.event,
      maintenance: remote.maintenance,
      maintenanceStatus: maintenanceStatus(remote.maintenance, now()),
      availability: this.history.summary(key, now()),
      joinUrl: joinUrlFor(config, target),
    };
  }

  /** État de la maintenance seul (sans interroger le serveur de jeu) : garde-fou avant un lancement. */
  async maintenanceStatusOf(id: string, channel: Channel = "stable"): Promise<MaintenanceStatus> {
    const config = this.options.configs.find((item) => item.id === id);
    if (!config) throw new LocalizedError("err.unknownInstance", { id });
    const { now = Date.now } = this.options;
    return maintenanceStatus((await this.remote(config, channel)).maintenance, now());
  }

  /** Oublie les réponses gardées : à appeler après une action locale (désinstallation…) pour relire tout de suite. */
  invalidate(): void {
    this.cache.clear();
    this.servers.clear();
  }

  /** Réponse du serveur de jeu gardée quelques secondes ; une requête en cours est réutilisée. */
  private server(config: InstanceMainConfig, override?: RemoteServer): Promise<ServerInfos> {
    if (!config.server) return Promise.resolve({ status: "server offline" });
    const { serverTtlMs = 4000, now = Date.now } = this.options;
    // Adresse du remote par-dessus celle du launcher (le type de protocole reste celui du launcher)
    const target: ServerQueryConfig = { ...config.server, ...definedOnly(override) };
    const key = `${config.id}|${target.host}:${target.port}`;
    const cached = this.servers.get(key);
    if (cached && now() - cached.at < serverTtlMs) return cached.value;
    const value = this.options.queryServer(target);
    this.servers.set(key, { at: now(), value });
    return value;
  }

  private async remote(config: InstanceMainConfig, channel: Channel): Promise<Cached> {
    const { resolver, ttlMs = 5000, now = Date.now } = this.options;
    const context = variantContext(channel, this.options.platform);
    const key = `${config.id}@${channel}@${context.language}`;
    const cached = this.cache.get(key);
    if (cached && now() - cached.at < ttlMs) return cached;

    const load = await loadRemoteIndex(resolver, config.indexUrl, config.id, context);
    const entry = load.kind === "ok" ? load.index : undefined;

    const event = entry?.event;
    const maintenance = entry?.maintenance;
    const fresh: Cached = {
      at: now(),
      event: event === undefined ? false : await this.read<GameEvent>(event, "événement", context, (value) => this.withImage(value)),
      maintenance: maintenance === undefined ? false : await this.read<Maintenance>(maintenance, "maintenance", context),
      server:
        entry?.server === undefined
          ? false
          : await this.read<RemoteServer>(entry.server, "serveur", context, (value) => {
              // Un lien n'est pas validé à l'avance : une adresse invalide est ignorée (celle du launcher reste)
              const problems = checkServer(value, "server");
              if (problems.length > 0) {
                errorOnce(`remote:serveur:invalide`, "Index :", problems.join(" ; "));
                return {};
              }
              return value;
            }),
    };
    this.cache.set(key, fresh);
    return fresh;
  }

  private async read<T extends object>(
    param: unknown,
    label: string,
    context: VariantContext,
    transform: (value: T) => T = (value) => value,
  ): Promise<T | false> {
    // Lien vide (`event: ""`) : « rien à afficher », pas une erreur
    if (typeof param === "string" && param.trim() === "") return false;
    const logKey = `remote:${label}:${typeof param === "string" ? param : "inline"}`;
    try {
      const { value } = await this.options.resolver.getJson<T>(param as string | T, context);
      errorResolved(logKey);
      return value && typeof value === "object" ? transform(value) : false;
    } catch (error) {
      // Relu toutes les 5 s : une même erreur n'est écrite qu'une fois (puis rappelée toutes les 5 min)
      errorOnce(logKey, `Error getting ${label}:`, errorMessage(error));
      return false;
    }
  }

  /**
   * `/image.png` devient une URL du serveur de fichiers ; `data:` et `https:` restent tels quels.
   * Une image vide ou invalide est simplement retirée : l'événement reste affiché (avant, tout l'événement était perdu).
   */
  private withImage(event: GameEvent): GameEvent {
    if (typeof event.image !== "string" || event.image.startsWith("data:")) return event;
    if (event.image.trim() === "") return { ...event, image: "" };
    try {
      return { ...event, image: this.options.resolver.urlOf(event.image) };
    } catch (error) {
      errorOnce(`remote:image:${event.image}`, "Image de l'événement ignorée :", errorMessage(error));
      return { ...event, image: "" };
    }
  }
}
