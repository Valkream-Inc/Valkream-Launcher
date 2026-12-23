/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Du latest.yml écrit sur le serveur à l'entrée utilisable sur cette machine.
 * Toutes les options d'une entrée, sauf `version`, peuvent :
 * - être déclinées par canal, plateforme et langue (`{ win32: …, linux: …, default: … }`, voir variants.ts) ;
 * - prendre une valeur inline, ou un lien (`https://…`, `/chemin`) vers un fichier
 *   JSON / YAML qui la contient.
 * `content`, `hash-folder` et `api-url` sont déjà des liens vers ce que télécharge le
 * provider : seule leur plateforme est choisie, le lien reste tel quel.
 * Le dossier d'installation (`path`) n'est jamais lu du remote : il vient de la config
 * main (`entryPaths`, par nom d'entrée) et est injecté ici. Un `path` écrit dans le
 * latest.yml est une erreur.
 * Une entrée dont `type`, `content` ou dossier d'installation n'a pas de valeur pour la
 * plateforme n'est pas proposée sur celle-ci (elle disparaît du rapport, sans erreur).
 */

import type { GamePlatform, RawOption, ReleaseConfig } from "@shared/types";

import { isFetchableLink } from "./link.js";
import type { ParamResolver } from "./ParamResolver.js";
import { resolveVariants, type VariantContext } from "./variants.js";
import { isObject } from "../../lib/format/guards.js";
import { isSafeRelativePath } from "../../lib/fs/paths.js";

export const RELEASE_TIERS = ["game-base", "game-details"] as const;

const PLATFORM_KEYS: readonly string[] = ["win32", "linux", "darwin", "default"];

/** Options dont une chaîne « lien » désigne un fichier contenant la valeur. */
const DATA_OPTIONS = [
  "type",
  "hash",
  "folder_in_zip",
  "buildid",
  "key",
  "gameFolderToRemove",
  "gameFolderToPreserve",
  "to_ignore",
  "optional",
  "dependencies",
  "api-urls",
] as const;

/** Sans valeur pour la plateforme, l'entrée n'est pas proposée. */
const REQUIRED_OPTIONS = ["type", "content"] as const;

type RawRecord = Record<string, unknown>;

/** Une table par plateforme : un objet dont TOUTES les clés sont des plateformes (ou `default`). */
export const isPlatformTable = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  Object.keys(value).length > 0 &&
  Object.keys(value).every((key) => PLATFORM_KEYS.includes(key));

/** Valeur applicable à `platform` (clé exacte, sinon `default`). Hors table : la valeur elle-même. */
export const pickPlatform = (value: unknown, platform: GamePlatform): unknown =>
  isPlatformTable(value) ? (value[platform] ?? value.default) : value;

/**
 * Choisit la plateforme dans chaque option. Retourne `null` si l'entrée n'est pas
 * proposée sur cette plateforme. Ne touche pas aux liens de données.
 */
export const selectEntryPlatform = (entry: unknown, platform: GamePlatform): RawRecord | null => {
  if (!isObject(entry)) return entry as never;

  const selected: RawRecord = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key === "version") {
      selected[key] = value;
      continue;
    }
    const picked = pickPlatform(value, platform);
    if (picked === undefined || picked === null) {
      if (isPlatformTable(value) && (REQUIRED_OPTIONS as readonly string[]).includes(key)) {
        return null;
      }
      continue;
    }
    selected[key] = picked;
  }
  return selected;
};

/** Lit les options dont la valeur est un lien vers un fichier de données. */
const resolveEntryLinks = async (
  entry: unknown,
  context: VariantContext,
  resolver: ParamResolver,
  prefix: string,
): Promise<{ entry: unknown; errors: string[] }> => {
  if (!isObject(entry)) return { entry, errors: [] };

  const resolved: RawRecord = { ...entry };
  const errors: string[] = [];

  await Promise.all(
    DATA_OPTIONS.map(async (key) => {
      const value = entry[key];
      if (typeof value !== "string" || !isFetchableLink(value)) return;
      try {
        const { value: data } = await resolver.getJson<unknown>(value);
        // Le fichier peut lui-même être décliné par canal, plateforme et langue.
        const picked = resolveVariants(data, context);
        if (picked === undefined || picked === null) delete resolved[key];
        else resolved[key] = picked;
      } catch (error) {
        errors.push(
          `${prefix}.${key} : lien illisible (${value}) : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }),
  );

  return { entry: resolved, errors };
};

export interface FlatRelease {
  /** Release utilisable sur cette machine (même forme que `ReleaseConfig`, validation à faire). */
  release: ReleaseConfig;
  /** Erreurs de lecture des liens de données (`latest.<niveau>.<entrée>.<option> : …`). */
  errors: string[];
}

/**
 * Applique la plateforme puis lit les liens de données de toutes les entrées (variantes de canal et de langue
 * du `context` appliquées aux données lues ; celles du latest lui-même l'ont déjà été à la lecture).
 * Les clés inconnues sont conservées telles quelles (la validation les signale).
 */
export const flattenRelease = async (
  raw: unknown,
  platform: GamePlatform,
  resolver: ParamResolver,
  entryPaths: Readonly<Record<string, RawOption<string | string[]>>>,
  context: VariantContext = {},
): Promise<FlatRelease> => {
  if (!isObject(raw)) return { release: raw as ReleaseConfig, errors: [] };

  const release: RawRecord = { ...raw };
  const errors: string[] = [];

  for (const tier of RELEASE_TIERS) {
    const entries = raw[tier];
    if (!isObject(entries)) continue;

    const flat: RawRecord = {};
    await Promise.all(
      Object.entries(entries).map(async ([name, entry]) => {
        const prefix = `latest.${tier}.${name}`;
        const selected = selectEntryPlatform(entry, platform);
        if (selected === null) return; // non proposée sur cette plateforme

        // Le dossier d'installation est décidé par le main, jamais par le remote.
        const declaredPath = isObject(entry) ? entry.path : undefined;
        if (declaredPath !== undefined) {
          errors.push(`${prefix}.path : interdit dans le latest.yml (le dossier est décidé par la config main, entryPaths)`);
        }
        delete selected.path;
        // Aucun dossier d'installation (entrée inconnue du main, ou sans valeur pour cette plateforme) : ignorée.
        if (!(name in entryPaths)) return;
        delete selected.installPaths;
        const configuredPaths = pickPlatform(entryPaths[name], platform);
        if (configuredPaths === undefined || configuredPaths === null) return;
        const installPaths =
          typeof configuredPaths === "string"
            ? [configuredPaths]
            : Array.isArray(configuredPaths) && configuredPaths.every((item) => typeof item === "string")
              ? configuredPaths
              : [];
        if (installPaths.length === 0 || installPaths.some((item) => !isSafeRelativePath(item))) {
          errors.push(`${prefix}.path : chemin(s) relatif(s) sûr(s) attendu(s) dans entryPaths`);
          return;
        }
        const normalizedPaths = installPaths.map((item) =>
          item
            .replace(/\\/g, "/")
            .split("/")
            .filter((segment) => segment !== "" && segment !== ".")
            .join("/")
            .toLowerCase(),
        );
        if (normalizedPaths.some((item) => item === "")) {
          errors.push(`${prefix}.path : un chemin d'installation ne peut pas viser la racine`);
          return;
        }
        const overlaps = normalizedPaths.some((item, index) =>
          normalizedPaths.some((other, otherIndex) =>
            index !== otherIndex && (item === other || item.startsWith(`${other}/`) || other.startsWith(`${item}/`)),
          ),
        );
        if (overlaps) {
          errors.push(`${prefix}.path : destinations identiques ou imbriquées interdites dans entryPaths`);
          return;
        }
        selected.path = installPaths[0];
        if (installPaths.length > 1) selected.installPaths = installPaths;

        const result = await resolveEntryLinks(selected, { ...context, platform }, resolver, prefix);
        // Aucune config pour cette entrée (type absent, ou contenu absent sauf type `empty`) : ignorée.
        const resolvedEntry = result.entry as RawRecord;
        if (resolvedEntry.type === undefined || resolvedEntry.type === null) return;
        if (resolvedEntry.type !== "empty" && (resolvedEntry.content === undefined || resolvedEntry.content === null)) return;
        flat[name] = result.entry;
        errors.push(...result.errors);
      }),
    );
    // Ordre d'origine conservé (Promise.all termine dans un ordre quelconque).
    release[tier] = Object.fromEntries(
      Object.keys(entries)
        .filter((name) => name in flat)
        .map((name) => [name, flat[name]]),
    );
  }

  return { release: release as unknown as ReleaseConfig, errors };
};

