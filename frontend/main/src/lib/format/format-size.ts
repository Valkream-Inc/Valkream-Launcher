/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Tailles et débits lisibles, par langue : « 1,23 Go » / « 1.23 GB », « 12,3 Mo/s ».
 * Fonction pure (aucune dépendance). Le renderer en a une copie (`renderer/src/i18n/format-size.ts`) ;
 * le test `scripts/format-size-parity.test.ts` vérifie que les deux restent identiques.
 */

export type SizeLang = "fr" | "en";

/** Unités par langue : octet, kilo, méga, giga, téra (base 1024). */
export const SIZE_UNITS: Record<SizeLang, readonly [string, string, string, string, string]> = {
  fr: ["o", "Ko", "Mo", "Go", "To"],
  en: ["B", "KB", "MB", "GB", "TB"],
};

const LOCALES: Record<SizeLang, string> = { fr: "fr-FR", en: "en-US" };

/** Décimales selon la taille du nombre affiché : 1,23 · 12,3 · 123 (octets : entier). */
const decimalsOf = (value: number, unit: number): number => (unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2);

export const formatSize = (bytes: number, lang: SizeLang = "fr"): string => {
  const units = SIZE_UNITS[lang];
  if (!(bytes > 0)) return `0 ${units[0]}`;
  let unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  let value = bytes / 1024 ** unit;
  // « 1023,99 Ko » s'arrondirait en « 1024 Ko » : on passe à l'unité du dessus
  if (unit < units.length - 1 && Number(value.toFixed(decimalsOf(value, unit))) >= 1024) {
    unit++;
    value = bytes / 1024 ** unit;
  }
  const digits = decimalsOf(value, unit);
  const text = new Intl.NumberFormat(LOCALES[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  return `${text} ${units[unit]}`;
};

/** Débit : « 12,3 Mo/s ». */
export const formatSpeed = (bytesPerSecond: number, lang: SizeLang = "fr"): string => `${formatSize(bytesPerSecond, lang)}/s`;
