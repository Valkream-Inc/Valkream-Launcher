/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides pures « nouvelle version Steam » de l'assistant : lecture d'une entrée `steam_library` / `depot_steam`
 * (version du jeu, `buildid`, `content` / `hash` / `depot` par plateforme) et opérations d'édition qui ne
 * remplacent que les plateformes retéléchargées (les autres gardent leurs données de base).
 */

import { parse } from "yaml";
import type { EditOp } from "@shared/types";

import { fileSlug } from "./entry-helpers";

export const STEAM_PLATFORMS = ["win32", "linux", "darwin"] as const;
export type SteamPlatform = (typeof STEAM_PLATFORMS)[number];

/** Depots Valheim (Windows, Linux, macOS) proposés quand l'entrée n'en déclare pas. */
export const DEFAULT_DEPOTS: Record<SteamPlatform, string> = { win32: "892972", linux: "892971", darwin: "892973" };

export interface SteamRow {
  /** `all` pour une entrée sans table par plateforme. */
  platform: SteamPlatform | "all";
  depotId: string;
  manifest: string;
  content?: string;
  hash?: string;
  /** `buildid` actuel de la plateforme (table par plateforme, sinon valeur unique). */
  buildid?: string;
}

export interface SteamState {
  perPlatform: boolean;
  rows: SteamRow[];
}

const readYaml = (text: string | undefined): unknown => {
  if (!text?.trim()) return undefined;
  try {
    return parse(text, { intAsBigInt: true });
  } catch {
    return undefined;
  }
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined => (value === undefined || value === null ? undefined : String(value));

export const readSteam = (yaml: Record<string, string>, type: string): SteamState => {
  const content = readYaml(yaml.content);
  const hash = readYaml(yaml.hash);
  const depot = readYaml(yaml.depot);
  const buildid = readYaml(yaml.buildid);
  const single = isObject(depot) && "id" in depot;
  const perPlatform = !single && (type === "steam_library" || isObject(content) || isObject(depot) || isObject(hash));
  if (!perPlatform) {
    const row: SteamRow = {
      platform: "all",
      depotId: single ? (text(depot.id) ?? "") : "",
      manifest: single ? (text(depot.manifest) ?? "") : "",
      content: typeof content === "string" ? content : undefined,
      hash: typeof hash === "string" ? hash : undefined,
      buildid: isObject(buildid) ? undefined : text(buildid),
    };
    return { perPlatform: false, rows: [row] };
  }
  const pick = (source: unknown, platform: string): unknown => (isObject(source) ? source[platform] : undefined);
  return {
    perPlatform: true,
    rows: STEAM_PLATFORMS.map((platform) => {
      const item = pick(depot, platform);
      return {
        platform,
        depotId: isObject(item) ? (text(item.id) ?? DEFAULT_DEPOTS[platform]) : DEFAULT_DEPOTS[platform],
        manifest: isObject(item) ? (text(item.manifest) ?? "") : "",
        content: text(pick(content, platform)),
        hash: text(pick(hash, platform)),
        buildid: isObject(buildid) ? text(buildid[platform] ?? buildid.default) : text(buildid),
      };
    }),
  };
};

/** Lien du hash.json d'une plateforme pour la nouvelle version : l'ancien lien dont la version est remplacée, sinon un lien par défaut. */
export const nextContentLink = (oldLink: string | undefined, oldVersion: string, newVersion: string, fallback: { gameId: string; entry: string; platform: string }): string => {
  if (oldLink && oldVersion && oldVersion !== newVersion && oldLink.includes(oldVersion)) return oldLink.split(oldVersion).join(newVersion);
  const name = `${fileSlug(fallback.entry)}-${fileSlug(newVersion)}${fallback.platform === "all" ? "" : `-${fallback.platform}`}.hash.json`;
  const slash = oldLink ? oldLink.lastIndexOf("/") : -1;
  return slash > 0 ? `${oldLink!.slice(0, slash + 1)}${name}` : `/games/${fallback.gameId}/hash/${name}`;
};

export interface SteamUpdate {
  platform: SteamPlatform | "all";
  depotId: string;
  manifest: string;
  content: string;
  hash: string;
  /** `buildid` de cette plateforme (facultatif). */
  buildid?: string;
}

const table = (existing: unknown, updates: SteamUpdate[], value: (update: SteamUpdate) => unknown): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  if (isObject(existing)) Object.assign(result, existing);
  for (const update of updates) result[update.platform] = value(update);
  return result;
};

const depotOf = (update: SteamUpdate): { id: number; manifest: string } => ({ id: Number(update.depotId), manifest: update.manifest });

/** Opérations qui appliquent la nouvelle version du jeu : seules les plateformes retéléchargées changent. */
export const buildSteamOps = (ref: { tier: string; entry: string }, yaml: Record<string, string>, state: SteamState, updates: SteamUpdate[], version: string, buildid: string): EditOp[] => {
  // Entiers lus en BigInt (manifestes > 2^53) : les manifestes restent des chaînes, les autres entiers (id) des nombres
  const replacer = (name: string, value: unknown) => (typeof value === "bigint" ? (name === "manifest" ? String(value) : Number(value)) : value);
  const set = (key: string, value: unknown): EditOp => ({ op: "set", ...ref, key, yaml: JSON.stringify(value, replacer) });
  const ops: EditOp[] = [];
  if (version.trim()) ops.push(set("version", version.trim()));
  const valid = (value: string | undefined): value is string => value !== undefined && /^\d{1,20}$/.test(value.trim());
  const perPlatformBuild = state.perPlatform && updates.some((update) => valid(update.buildid));
  if (!perPlatformBuild && valid(buildid)) ops.push({ op: "set", ...ref, key: "buildid", yaml: buildid.trim() });
  if (updates.length === 0) return ops;
  if (!state.perPlatform) {
    const [update] = updates;
    if (valid(update.buildid) && !valid(buildid)) ops.push({ op: "set", ...ref, key: "buildid", yaml: update.buildid.trim() });
    return [...ops, set("content", update.content), set("hash", update.hash), set("depot", depotOf(update))];
  }
  const stringify = (value: unknown) => (isObject(value) ? value : undefined);
  const existing = { content: stringify(readYaml(yaml.content)), hash: stringify(readYaml(yaml.hash)), depot: stringify(readYaml(yaml.depot)) };
  if (perPlatformBuild) {
    // Un buildid par plateforme (un scalaire existant devient la valeur `default`) ; les plateformes non refaites le gardent
    const old = readYaml(yaml.buildid);
    const base: Record<string, unknown> = isObject(old) ? { ...old } : old === undefined ? {} : { default: String(old) };
    for (const update of updates) if (valid(update.buildid)) base[update.platform] = update.buildid.trim();
    ops.push({ op: "set", ...ref, key: "buildid", yaml: JSON.stringify(base, (_k, v) => (typeof v === "bigint" ? String(v) : v)) });
  }
  return [
    ...ops,
    set("content", table(existing.content, updates, (update) => update.content)),
    set("hash", table(existing.hash, updates, (update) => update.hash)),
    set("depot", table(existing.depot, updates, depotOf)),
  ];
};

/** Système DepotDownloader d'une plateforme du launcher. */
export const depotOs = (platform: SteamRow["platform"]): "windows" | "linux" | "macos" | undefined =>
  platform === "win32" ? "windows" : platform === "linux" ? "linux" : platform === "darwin" ? "macos" : undefined;

/** `to_ignore` applicable à une plateforme : liste simple, ou table par plateforme (`default` en repli). Un lien ou une valeur illisible → liste vide. */
export const ignoreFor = (yamlText: string | undefined, platform: SteamRow["platform"]): string[] => {
  const value = readYaml(yamlText);
  const picked = isObject(value) ? (value[platform] ?? value.default) : value;
  return Array.isArray(picked) ? picked.map(String) : [];
};
