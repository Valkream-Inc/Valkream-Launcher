/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Garde-fous d'espace disque pendant une installation : on refuse tôt, avec un message clair
 * (espace libre / nécessaire), plutôt que de laisser le disque se remplir en plein milieu.
 */

import { LocalizedError } from "../errors/localized-error.js";

/** Marge de sécurité ajoutée à tout besoin calculé (fichiers temporaires, journaux, disque presque plein). */
export const DISK_MARGIN_BYTES = 256 * 1024 ** 2;

const toMb = (bytes: number): number => Math.ceil(bytes / 1024 ** 2);

/** Lève `err.diskSpaceFor` quand `needed` (+ marge) ne tient pas dans `free`. `free` inconnu : on laisse passer. */
export const assertDiskSpace = (free: number | undefined, needed: number, name: string): void => {
  if (free === undefined || needed <= 0) return;
  const required = needed + DISK_MARGIN_BYTES;
  if (free < required) {
    throw new LocalizedError("err.diskSpaceFor", { name, free: Math.floor(free / 1024 ** 2), needed: toMb(required) });
  }
};

/** Remplace une erreur « disque plein » du système (ENOSPC, EDQUOT) par un message compréhensible. */
export const asDiskFullError = (error: unknown): unknown => {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "ENOSPC" || code === "EDQUOT" ? new LocalizedError("err.diskFull") : error;
};
