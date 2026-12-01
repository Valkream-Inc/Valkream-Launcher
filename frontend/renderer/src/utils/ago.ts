/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * « il y a 12 min » / « il y a 3 h » : durée écoulée découpée pour être traduite par i18n. Module pur.
 */

export interface AgoParts {
  unit: "minutes" | "hours";
  count: number;
}

/** Moins d'une minute compte pour 1 min ; au-delà de 90 min on passe en heures (arrondies). */
export const agoParts = (elapsedMs: number): AgoParts => {
  const minutes = Math.max(1, Math.round(elapsedMs / 60_000));
  return minutes <= 90 ? { unit: "minutes", count: minutes } : { unit: "hours", count: Math.round(minutes / 60) };
};
