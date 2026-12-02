/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Contrôle global des téléchargements : limite de bande passante (partagée par tous les flux en cours)
 * et pause / reprise manuelle. Les flux appellent `waitForTurn(octets, signal)` avant d'écrire chaque morceau :
 * en pause ils patientent (connexion gardée, la reprise est immédiate), sinon ils sont espacés pour tenir la limite.
 */

export interface TransferControlOptions {
  /** Injectables pour les tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class TransferControl {
  private limit = 0; // octets / s, 0 = illimité
  private paused = false;
  private nextFree = 0; // instant (ms) à partir duquel le prochain morceau peut partir
  private readonly resumers = new Set<() => void>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: TransferControlOptions = {}) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  /** Limite en octets par seconde (0 ou invalide : illimité). */
  setLimit(bytesPerSecond: number): void {
    this.limit = Number.isFinite(bytesPerSecond) && bytesPerSecond > 0 ? Math.floor(bytesPerSecond) : 0;
    this.nextFree = 0;
  }

  getLimit(): number {
    return this.limit;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) for (const resume of [...this.resumers]) resume();
  }

  isPaused(): boolean {
    return this.paused;
  }

  /** Attend la reprise (si en pause) puis son tour dans la limite de débit ; rejette si `signal` est annulé. */
  async waitForTurn(bytes: number, signal?: AbortSignal): Promise<void> {
    while (this.paused) {
      if (signal?.aborted) throw new Error("Transfer aborted while paused");
      await new Promise<void>((resolve, reject) => {
        const done = () => {
          this.resumers.delete(done);
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        const onAbort = () => {
          this.resumers.delete(done);
          reject(new Error("Transfer aborted while paused"));
        };
        this.resumers.add(done);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
    if (this.limit <= 0 || bytes <= 0) return;
    const now = this.now();
    const start = Math.max(now, this.nextFree);
    this.nextFree = start + (bytes * 1000) / this.limit;
    if (start > now) await this.sleep(start - now);
  }
}

/** Instance partagée par tous les téléchargements du main. */
export const transfers = new TransferControl();
