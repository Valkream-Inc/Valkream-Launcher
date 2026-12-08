/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Porte de débit adaptative : au plus `limit` transferts en même temps, avec une limite qui monte
 * doucement tant que le serveur répond bien (jusqu'à `max`) et qui est divisée par deux, avec une pause
 * (`Retry-After` quand il est donné), dès qu'il répond « 429 Too Many Requests » (ou 503).
 * Résultat : le téléchargement va aussi vite que le serveur le tolère, sans se faire bloquer.
 */

export interface AdaptiveGateOptions {
  /** Limite de départ (défaut : 8). */
  start?: number;
  /** Plancher après réductions (défaut : 1). */
  min?: number;
  /** Plafond (défaut : 16). */
  max?: number;
  /** Pause par défaut après un 429 sans `Retry-After` (défaut : 3000 ms). */
  defaultPauseMs?: number;
  /** Pause maximale acceptée, même si le serveur demande plus (défaut : 60 s). */
  maxPauseMs?: number;
  /** Injectables pour les tests. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class AdaptiveGate {
  private current: number;
  private active = 0;
  private streak = 0;
  private pausedUntil = 0;
  private readonly waiters: (() => void)[] = [];
  private readonly min: number;
  private readonly max: number;
  private readonly defaultPauseMs: number;
  private readonly maxPauseMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(options: AdaptiveGateOptions = {}) {
    this.min = options.min ?? 1;
    this.max = options.max ?? 16;
    this.current = Math.min(this.max, Math.max(this.min, options.start ?? 8));
    this.defaultPauseMs = options.defaultPauseMs ?? 3000;
    this.maxPauseMs = options.maxPauseMs ?? 60_000;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
  }

  /** Limite actuelle de transferts simultanés. */
  get limit(): number {
    return this.current;
  }

  /** Attend son tour (et la fin d'une éventuelle pause) ; à compléter par `release()`. */
  async acquire(): Promise<void> {
    for (;;) {
      const pause = this.pausedUntil - this.now();
      if (pause > 0) {
        await this.sleep(pause);
        continue;
      }
      if (this.active < this.current) {
        this.active++;
        return;
      }
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    this.waiters.shift()?.();
  }

  /** Un transfert s'est bien terminé : après `limit` succès d'affilée, la limite monte d'un cran. */
  success(): void {
    if (++this.streak < this.current) return;
    this.streak = 0;
    if (this.current < this.max) {
      this.current++;
      this.waiters.shift()?.(); // une place de plus : réveille un transfert en attente
    }
  }

  /**
   * Le serveur demande de ralentir. Une rafale de 429 simultanés ne compte qu'une fois :
   * pendant la pause en cours, les suivants n'abaissent pas encore la limite.
   */
  throttled(retryAfterMs?: number): void {
    const now = this.now();
    const pause = Math.min(this.maxPauseMs, retryAfterMs ?? this.defaultPauseMs);
    if (now >= this.pausedUntil) this.current = Math.max(this.min, Math.floor(this.current / 2));
    this.streak = 0;
    this.pausedUntil = Math.max(this.pausedUntil, now + pause);
  }
}

const gates = new Map<string, AdaptiveGate>();

/** Porte partagée par hôte (tous les téléchargements vers un même serveur partagent sa tolérance). */
export const gateFor = (url: string): AdaptiveGate => {
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    /* URL invalide : porte commune */
  }
  let gate = gates.get(host);
  if (!gate) gates.set(host, (gate = new AdaptiveGate()));
  return gate;
};
