/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Limite la cadence d'un flux d'événements de progression (≈ 5 par seconde) : le renderer n'a pas besoin
 * de chaque octet. Un changement de clé (étape, entrée, message) passe tout de suite ; sinon seul le
 * dernier événement est conservé et envoyé à la fin de l'intervalle (`flush` l'envoie immédiatement).
 */

export interface ProgressThrottle<T> {
  push(event: T): void;
  /** Envoie tout de suite l'événement en attente (fin de synchronisation). */
  flush(): void;
}

export const throttleProgress = <T>(
  emit: (event: T) => void,
  keyOf: (event: T) => string,
  intervalMs = 200,
  now: () => number = Date.now,
): ProgressThrottle<T> => {
  let lastAt = -Infinity;
  let lastKey = "";
  let pending: { event: T } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const send = (event: T): void => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    pending = undefined;
    lastAt = now();
    lastKey = keyOf(event);
    emit(event);
  };

  return {
    push(event) {
      const elapsed = now() - lastAt;
      if (keyOf(event) !== lastKey || elapsed >= intervalMs) return send(event);
      pending = { event };
      timer ??= setTimeout(() => pending && send(pending.event), Math.max(0, intervalMs - elapsed));
    },
    flush() {
      if (pending) send(pending.event);
    },
  };
};
