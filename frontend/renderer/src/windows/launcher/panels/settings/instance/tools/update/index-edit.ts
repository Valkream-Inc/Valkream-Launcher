/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Édition de l'index (`index.config.json`) : une valeur « en ligne » (notes, mods, événement…) vit dans l'index lui-même.
 * Fonctions pures : le texte de l'index entre, le texte de l'index ressort (ou `null` si la valeur ne peut pas y être écrite).
 */

const CHANNEL_KEYS = ["stable", "beta", "alpha", "old"];

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

/** Table par canal : toutes les clés sont des canaux (ou `default`). */
export const isChannelTable = (value: unknown): value is Json => {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((key) => key === "default" || CHANNEL_KEYS.includes(key));
};

const dump = (index: Json): string => `${JSON.stringify(index, null, 2)}\n`;

/**
 * Écrit `valueText` (JSON) pour `key` dans l'index. Valeur par canal : seule la valeur du canal est remplacée (ou créée) ;
 * valeur simple : remplacée ; table par plateforme / langue : refusée (`null`) pour ne rien écraser.
 */
export const writeIndexValue = (indexText: string, key: string, channel: string, valueText: string): string | null => {
  const index = parseJson(indexText);
  const value = parseJson(valueText);
  if (!isRecord(index) || value === undefined) return null;
  const current = index[key];
  if (isChannelTable(current)) {
    const slot = channel in current || !("default" in current) ? channel : "default";
    return dump({ ...index, [key]: { ...current, [slot]: value } });
  }
  if (isRecord(current) && Object.keys(current).length > 0 && Object.keys(current).every((item) => ["win32", "linux", "darwin", "fr", "en", "default"].includes(item))) return null;
  return dump({ ...index, [key]: value });
};

/** Ajoute un canal : son `latest` est `/games/<id>/latest.<canal>.yml` (le fichier est à créer). */
export const addChannel = (indexText: string, channel: string, link: string): string | null => {
  const index = parseJson(indexText);
  if (!isRecord(index) || !CHANNEL_KEYS.includes(channel)) return null;
  const channels = isRecord(index.channels) ? index.channels : {};
  if (channel in channels) return null;
  return dump({ ...index, channels: { ...channels, [channel]: link } });
};

/** Découpe une valeur simple en table par canal (la valeur actuelle devient `default`) pour pouvoir la décliner. */
export const splitByChannel = (indexText: string, key: string, channel: string): string | null => {
  const index = parseJson(indexText);
  if (!isRecord(index) || !CHANNEL_KEYS.includes(channel) || index[key] === undefined || isChannelTable(index[key])) return null;
  return dump({ ...index, [key]: { default: index[key], [channel]: index[key] } });
};

/** Crée une valeur absente de l'index. */
export const createIndexValue = (indexText: string, key: string, valueText: string): string | null => {
  const index = parseJson(indexText);
  const value = parseJson(valueText);
  if (!isRecord(index) || value === undefined || index[key] !== undefined) return null;
  return dump({ ...index, [key]: value });
};
