/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Export / import des réglages du launcher (support, changement de PC). Le fichier est un JSON lisible.
 * La clé API Nexus (secrète) n'est jamais exportée ; à l'import, seules les clés connues et valides sont appliquées.
 */

import type { SettingKey, Settings } from "@shared/types";

import { isObject } from "../format/guards.js";

const FORMAT = "valkream-launcher-settings";
/** Réglages jamais écrits dans un export. */
const SECRET_KEYS: readonly SettingKey[] = ["nexusApiKey", "curseforgeApiKey"];

export const buildSettingsExport = (settings: Settings): string => {
  const exported = Object.fromEntries(Object.entries(settings).filter(([key]) => !SECRET_KEYS.includes(key as SettingKey)));
  return `${JSON.stringify({ format: FORMAT, version: 1, settings: exported }, null, 2)}\n`;
};

export interface SettingsImport {
  accepted: Partial<Settings>;
  /** Clés du fichier non appliquées (inconnues, secrètes ou valeur invalide). */
  ignored: string[];
}

/** Lit un export : renvoie ce qui peut être appliqué ; lève une erreur si le fichier n'est pas un export. */
export const parseSettingsImport = (
  text: string,
  isValid: (key: SettingKey, value: unknown) => boolean,
  known: readonly SettingKey[],
): SettingsImport => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("JSON invalide");
  }
  if (!isObject(data) || data.format !== FORMAT || !isObject(data.settings)) throw new Error("ce fichier n'est pas un export de réglages Valkream");
  const accepted: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, value] of Object.entries(data.settings)) {
    const usable = known.includes(key as SettingKey) && !SECRET_KEYS.includes(key as SettingKey) && isValid(key as SettingKey, value);
    if (usable) accepted[key] = value;
    else ignored.push(key);
  }
  return { accepted: accepted as Partial<Settings>, ignored };
};
