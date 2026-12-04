/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Exécution asynchrone bornée : quelques tâches à la fois, résultats dans l'ordre d'entrée.
 */

import os from "os";

/** Nombre de fichiers hashés en parallèle : la moitié des cœurs, entre 2 et 4 (le disque reste le facteur limitant). */
export const hashConcurrency = (): number => Math.min(4, Math.max(2, Math.floor((os.availableParallelism?.() ?? 4) / 2)));

/** Applique `task` à chaque élément, `limit` à la fois ; la première erreur interrompt le lancement des suivants. */
export const mapLimit = async <T, R>(items: readonly T[], limit: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await task(items[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
};
