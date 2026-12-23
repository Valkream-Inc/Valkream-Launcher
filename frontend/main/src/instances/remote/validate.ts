/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Validation des configs remote reçues (index et latest.yml).
 * Écrite à la main : le projet n'a pas de bibliothèque de schéma. Module pur.
 *
 * Une config invalide ne plante jamais le launcher : elle donne une liste
 * d'erreurs lisibles (affichées dans l'onglet Debug).
 */

import type {
  Contributor,
  ModDisplay,
  ReleaseConfig,
  ReleaseEntry,
  RemoteIndex,
} from "@shared/types";

import { allVariantContexts, resolveVariants, type VariantContext } from "./variants.js";
import { isSafeSegment } from "../../lib/fs/paths.js";
import { isFetchableLink } from "./link.js";
import { RELEASE_TIERS } from "./release-options.js";
import { isNonEmptyString, isObject } from "./validate-common.js";
import { checkEntry } from "./validate-entry.js";

export type ValidationResult<T> =
  | { ok: true; value: T; errors: [] }
  | { ok: false; errors: string[] };

const PLATFORMS = ["win32", "linux", "darwin"];
const CHANNELS = ["stable", "beta", "alpha", "old"];
const TIERS = RELEASE_TIERS;
const RELEASE_ROOT_KEYS = ["version", "buildDate", ...TIERS];


const finish = <T>(value: unknown, errors: string[]): ValidationResult<T> =>
  errors.length === 0
    ? { ok: true, value: value as T, errors: [] }
    : { ok: false, errors };

/* ------------------------------------------------------------------ */
/* Index                                                              */
/* ------------------------------------------------------------------ */

const checkLinkOrData = (
  value: unknown,
  where: string,
  checkData: (data: unknown, where: string) => string[],
): string[] => {
  if (typeof value === "string") {
    return isFetchableLink(value)
      ? []
      : [`${where} : lien invalide (attendu http(s)://… ou /chemin) : ${value}`];
  }
  return checkData(value, where);
};

const checkContributors = (data: unknown, where: string): string[] => {
  if (!Array.isArray(data)) return [`${where} : tableau attendu`];
  return (data as Partial<Contributor>[]).flatMap((contributor, index) =>
    isObject(contributor) && isNonEmptyString(contributor.name)
      ? []
      : [`${where}[${index}] : « name » requis`],
  );
};

const checkMods = (data: unknown, where: string): string[] => {
  if (!Array.isArray(data)) return [`${where} : tableau attendu`];
  return (data as Partial<ModDisplay>[]).flatMap((mod, index) =>
    isObject(mod) && isNonEmptyString(mod.name)
      ? []
      : [`${where}[${index}] : « name » requis`],
  );
};

/** `changelog` : { "X.Y.Z": markdown | lien .md | { fr, en } }, une note non vide par version. */
const checkChangelog = (data: unknown, where: string): string[] => {
  if (!isObject(data)) return [`${where} : objet { "X.Y.Z": notes } attendu`];
  return Object.entries(data).flatMap(([version, notes]) => {
    if (!/^\d+\.\d+\.\d+$/.test(version)) return [`${where}.${version} : version X0.X1.X2 attendue`];
    const ok =
      isNonEmptyString(notes) ||
      (isObject(notes) && Object.keys(notes).length > 0 && Object.entries(notes).every(([lang, text]) => (lang === "fr" || lang === "en") && isNonEmptyString(text)));
    return ok ? [] : [`${where}.${version} : texte markdown, lien ou { fr, en } non vide attendu`];
  });
};

const checkObject = (data: unknown, where: string): string[] =>
  isObject(data) ? [] : [`${where} : objet attendu`];

/** `maintenance` : objet ; `start_date` / `end_date` facultatives mais lisibles, début avant fin. */
const checkMaintenance = (data: unknown, where: string): string[] => {
  if (!isObject(data)) return [`${where} : objet attendu`];
  const problems: string[] = [];
  const dates: Record<string, number> = {};
  for (const field of ["start_date", "end_date"] as const) {
    const value = data[field];
    if (value === undefined) continue;
    dates[field] = typeof value === "string" ? Date.parse(value) : Number.NaN;
    if (!Number.isFinite(dates[field])) problems.push(`${where}.${field} : date ISO attendue (ex : 2026-12-01T20:00:00Z)`);
  }
  if (Number.isFinite(dates.start_date) && Number.isFinite(dates.end_date) && dates.start_date > dates.end_date) {
    problems.push(`${where} : start_date doit précéder end_date`);
  }
  return problems;
};

const HOST_PATTERN = /^[A-Za-z0-9]([A-Za-z0-9.:-]{0,251}[A-Za-z0-9])?$/;

/** `server` : hôte (nom ou IP), port et délai uniquement. */
export const checkServer = (data: unknown, where: string): string[] => {
  if (!isObject(data)) return [`${where} : objet attendu`];
  const errors: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (key === "host") {
      if (typeof value !== "string" || !HOST_PATTERN.test(value)) errors.push(`${where}.host : nom d'hôte ou adresse IP invalide`);
    } else if (key === "port") {
      if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 65535) errors.push(`${where}.port : entier entre 1 et 65535 attendu`);
    } else if (key === "timeout") {
      if (!Number.isInteger(value) || (value as number) < 100 || (value as number) > 10000) errors.push(`${where}.timeout : entier entre 100 et 10000 (ms) attendu`);
    } else {
      errors.push(`${where}.${key} : clé inconnue (host, port, timeout)`);
    }
  }
  return errors;
};

/**
 * Valide l'index d'UN jeu (`index.config.json` ou `.yml`). Toute clé peut être déclinée par canal, plateforme et
 * langue : l'index est validé pour chacune des 18 combinaisons, les erreurs sont réunies sans doublon.
 * @param expectedId id de l'instance qui charge ce fichier (doit être identique).
 */
export const validateRemoteIndex = (
  raw: unknown,
  expectedId?: string,
): ValidationResult<RemoteIndex> => {
  const contexts = allVariantContexts();
  const failing = new Map<string, VariantContext[]>();
  for (const context of contexts) {
    const result = validateResolvedIndex(resolveVariants(raw, context), expectedId);
    for (const error of result.errors) failing.set(error, [...(failing.get(error) ?? []), context]);
  }
  if (failing.size === 0) return { ok: true, value: raw as RemoteIndex, errors: [] };
  // Une erreur propre à une variante précise indique laquelle : « [canal beta] », « [plateforme linux, langue en] »
  const errors = [...failing].map(([error, where]) => {
    if (where.length === contexts.length) return error;
    const parts: string[] = [];
    for (const [dimension, label] of [["channel", "canal"], ["platform", "plateforme"], ["language", "langue"]] as const) {
      const values = new Set(where.map((context) => context[dimension]));
      if (values.size === 1) parts.push(`${label} ${[...values][0]}`);
    }
    return parts.length > 0 ? `${error} [${parts.join(", ")}]` : error;
  });
  return { ok: false, errors };
};

const validateResolvedIndex = (
  raw: unknown,
  expectedId?: string,
): ValidationResult<RemoteIndex> => {
  const errors: string[] = [];

  if (!isObject(raw)) return { ok: false, errors: ["index : objet attendu"] };
  if (raw.schemaVersion !== 1) {
    errors.push(`index.schemaVersion : 1 attendu, reçu ${String(raw.schemaVersion)}`);
  }

  const where = "index";

  if (!isNonEmptyString(raw.id) || !isSafeSegment(raw.id)) {
    errors.push(`${where}.id : identifiant invalide (lettres, chiffres, . _ -)`);
  } else if (expectedId !== undefined && raw.id !== expectedId) {
    errors.push(`${where}.id : « ${raw.id} » attendu « ${expectedId} »`);
  }

  if (!isObject(raw.enabled)) {
    errors.push(`${where}.enabled : objet attendu (win32, linux, darwin)`);
  } else {
    for (const [platform, value] of Object.entries(raw.enabled)) {
      if (!PLATFORMS.includes(platform)) {
        errors.push(`${where}.enabled.${platform} : plateforme inconnue (win32, linux, darwin)`);
      } else if (typeof value !== "boolean") {
        errors.push(`${where}.enabled.${platform} : booléen attendu`);
      }
    }
  }

  if (raw.old !== undefined && typeof raw.old !== "boolean") {
    errors.push(`${where}.old : booléen attendu`);
  }

  if (
    raw.requiredSpaceMb !== undefined &&
    !(typeof raw.requiredSpaceMb === "number" && Number.isFinite(raw.requiredSpaceMb) && raw.requiredSpaceMb > 0)
  ) {
    errors.push(`${where}.requiredSpaceMb : nombre positif attendu (Mo)`);
  }

  if (raw.channels !== undefined) {
    if (!isObject(raw.channels)) {
      errors.push(`${where}.channels : objet attendu`);
    } else {
      for (const [channel, link] of Object.entries(raw.channels)) {
        if (!CHANNELS.includes(channel)) {
          errors.push(`${where}.channels.${channel} : canal inconnu (stable, beta, alpha, old)`);
        } else if (!isFetchableLink(link)) {
          errors.push(`${where}.channels.${channel} : lien invalide`);
        }
      }
    }
  }

  const optionalParams: [string, (data: unknown, where: string) => string[]][] = [
    ["event", checkObject],
    ["maintenance", checkMaintenance],
    ["server", checkServer],
    ["contributors", checkContributors],
    ["mods", checkMods],
    ["changelog", checkChangelog],
  ];
  for (const [key, checkData] of optionalParams) {
    const value = raw[key];
    if (value === undefined) continue;
    // Les variantes (canal, plateforme, langue) sont déjà résolues : un lien ou des données
    errors.push(...checkLinkOrData(value, `${where}.${key}`, checkData));
  }

  return finish<RemoteIndex>(raw, errors);
};

/* ------------------------------------------------------------------ */
/* latest.yml                                                         */
/* ------------------------------------------------------------------ */

/**
 * Valide un `latest.yml` déjà parsé ET passé par `flattenRelease` (plateforme choisie,
 * liens de données lus, dossier d'installation injecté depuis la config main).
 */
export const validateReleaseConfig = (raw: unknown): ValidationResult<ReleaseConfig> => {
  const errors: string[] = [];

  if (!isObject(raw)) return { ok: false, errors: ["latest : objet attendu"] };

  if (typeof raw.version !== "string" || !/^\d+\.\d+\.\d+$/.test(raw.version)) {
    errors.push("latest.version : format X0.X1.X2 attendu (ex : 0.2.34)");
  }

  for (const key of Object.keys(raw)) {
    if (!RELEASE_ROOT_KEYS.includes(key)) {
      errors.push(`latest.${key} : clé inconnue (${TIERS.join(", ")})`);
    }
  }

  const seen = new Map<string, string>();
  for (const tier of TIERS) {
    const entries = raw[tier];
    if (entries === undefined || entries === null) continue;
    if (!isObject(entries)) {
      errors.push(`latest.${tier} : objet attendu`);
      continue;
    }

    for (const [name, entry] of Object.entries(entries)) {
      if (!/^[a-z0-9][a-z0-9_-]*$/.test(name)) {
        errors.push(`latest.${tier}.${name} : nom d'entrée invalide (minuscules, chiffres, - _)`);
      }
      if (seen.has(name)) {
        errors.push(`latest.${tier}.${name} : nom déjà utilisé dans ${seen.get(name)}`);
      }
      seen.set(name, tier);
      errors.push(...checkEntry(entry, `latest.${tier}.${name}`));
    }
  }

  return finish<ReleaseConfig>(raw, errors);
};

export type { ReleaseEntry };
