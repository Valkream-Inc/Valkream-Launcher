/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Dates de l'assistant : l'admin saisit l'heure dans le fuseau de son choix (local, Québec, Paris, UTC) et le
 * fichier reçoit toujours une date ISO en UTC (`…Z`), celle que lit le launcher. Module pur (Intl uniquement).
 */

export const TIME_ZONES = ["local", "UTC", "Europe/Paris", "America/Toronto"] as const;
export type TimeZoneChoice = (typeof TIME_ZONES)[number];

const PART = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Date ISO UTC sans millisecondes : `2026-12-24T17:00:00Z`. */
export const isoUtc = (time: number): string => new Date(time).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Écart (ms) entre l'heure murale d'un fuseau et UTC à un instant donné. */
const offsetAt = (time: number, zone: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(time));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(time / 1000) * 1000;
};

/** Valeur d'un `<input type="datetime-local">` (`YYYY-MM-DDTHH:mm`) exprimée dans le fuseau, pour une date ISO ; `""` si illisible. */
export const toInputValue = (iso: string, zone: TimeZoneChoice): string => {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  if (zone === "local") {
    const local = new Date(time - new Date(time).getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }
  return new Date(time + offsetAt(time, zone)).toISOString().slice(0, 16);
};

/** Date ISO UTC d'une heure saisie dans le fuseau ; `""` si la saisie est vide ou invalide. */
export const fromInputValue = (value: string, zone: TimeZoneChoice): string => {
  const match = PART.exec(value);
  if (!match) return "";
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  if (zone === "UTC") return isoUtc(wall);
  if (zone === "local") return isoUtc(new Date(year, month - 1, day, hour, minute).getTime());
  // Deux passes : l'écart peut changer à la bascule heure d'été / d'hiver
  let guess = wall - offsetAt(wall, zone);
  guess = wall - offsetAt(guess, zone);
  return isoUtc(guess);
};

export const addMinutes = (iso: string, minutes: number): string => {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? isoUtc(time + minutes * 60_000) : "";
};

/** Début d'une heure pleine (utile pour « maintenant »). */
export const nowIso = (now = Date.now()): string => isoUtc(Math.floor(now / 60_000) * 60_000);
