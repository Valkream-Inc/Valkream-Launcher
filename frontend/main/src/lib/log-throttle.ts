/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Journal anti-spam : le launcher relit l'état du jeu toutes les quelques secondes, une panne
 * persistante (serveur éteint, lien invalide dans l'index) ne doit s'écrire qu'une fois, puis à
 * nouveau seulement après un délai (ou si le message change).
 */

export const LOG_REPEAT_MS = 5 * 60_000;

export class LogThrottle {
  private readonly last = new Map<string, { message: string; at: number }>();

  constructor(
    private readonly repeatMs = LOG_REPEAT_MS,
    private readonly now: () => number = Date.now,
  ) {}

  /** Vrai si ce `message` pour cette `key` doit être écrit maintenant (nouveau, changé ou assez ancien). */
  shouldLog(key: string, message: string): boolean {
    const previous = this.last.get(key);
    const at = this.now();
    if (previous && previous.message === message && at - previous.at < this.repeatMs) return false;
    this.last.set(key, { message, at });
    return true;
  }

  /** La panne est finie : le prochain échec sera de nouveau écrit tout de suite. */
  reset(key: string): void {
    this.last.delete(key);
  }
}

const shared = new LogThrottle();

/** `console.error` limité : un même message n'est répété qu'après `LOG_REPEAT_MS`. */
export const errorOnce = (key: string, label: string, message: string): void => {
  if (shared.shouldLog(key, message)) console.error(label, message);
};

export const errorResolved = (key: string): void => shared.reset(key);
