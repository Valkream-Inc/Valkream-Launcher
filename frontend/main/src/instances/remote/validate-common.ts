/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Gardes de type communes à la validation des configs remote.
 */

export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";
