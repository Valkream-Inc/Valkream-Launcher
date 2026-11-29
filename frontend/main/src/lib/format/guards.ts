/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Gardes de type et helpers communs (objet simple, texte non vide, sha256 hexadécimal, message d'erreur).
 */

/** Objet simple (ni `null` ni tableau). */
export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

/** sha256 en hexadécimal (64 caractères, casse indifférente). */
export const isSha256 = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);

/** Message lisible d'une erreur quelconque. */
export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));
