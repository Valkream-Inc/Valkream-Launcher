/**
 * @author Valkream Team
 * @license MIT-NC
 */

import type { TransferProgress } from "../providers/types.js";

/** Progression d'un transfert (octets traités / total, débit moyen depuis `startedAt`). */
export const progressOf = (processed: number, total: number, startedAt: number): TransferProgress => {
  const seconds = Math.max((Date.now() - startedAt) / 1000, 0.001);
  return {
    processedBytes: processed,
    totalBytes: total,
    percent: total > 0 ? Math.min(100, Math.floor((processed / total) * 1000) / 10) : 0,
    speed: processed / seconds,
  };
};
