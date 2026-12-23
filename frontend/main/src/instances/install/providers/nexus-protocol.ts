/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * One-time in-memory bridge for free Nexus downloads initiated on the Nexus website.
 * NXM authorization values are never persisted or logged.
 */

import { LocalizedError } from "../../../lib/errors/localized-error.js";

interface NexusRefKey {
  game: string;
  mod: string;
  file: string;
}

export interface NexusManualToken {
  key: string;
  expires: number;
}

interface WaitingToken {
  resolve: (token: NexusManualToken) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  abort?: () => void;
}

const refKey = ({ game, mod, file }: NexusRefKey): string => `${game}-${mod}-${file}`;
const waiting = new Map<string, WaitingToken[]>();
const pending = new Map<string, { token: NexusManualToken; until: number }>();
const WAIT_TIMEOUT_MS = 5 * 60_000;
const PENDING_TIMEOUT_MS = 90_000;
const MAX_PENDING = 20;

const parseNxmToken = (input: string): { ref: NexusRefKey; token: NexusManualToken } | null => {
  if (input.length > 4096) return null;
  try {
    const url = new URL(input);
    if (url.protocol !== "nxm:") return null;
    const match = /^\/mods\/(\d+)\/files\/(\d+)\/?$/.exec(url.pathname);
    const game = url.hostname.toLowerCase();
    const key = url.searchParams.get("key");
    const expires = Number(url.searchParams.get("expires"));
    if (
      !match ||
      !/^[a-z0-9_]+$/.test(game) ||
      !key ||
      key.length > 2048 ||
      !Number.isSafeInteger(expires) ||
      expires <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      ref: { game, mod: match[1], file: match[2] },
      token: { key, expires },
    };
  } catch {
    return null;
  }
};

export const acceptNexusProtocolUrl = (input: string): boolean => {
  const parsed = parseNxmToken(input);
  if (!parsed) return false;
  const id = refKey(parsed.ref);
  const queue = waiting.get(id);
  const waiter = queue?.shift();
  if (queue && queue.length === 0) waiting.delete(id);
  if (waiter) {
    clearTimeout(waiter.timer);
    if (waiter.signal && waiter.abort) waiter.signal.removeEventListener("abort", waiter.abort);
    waiter.resolve(parsed.token);
    return true;
  }

  for (const [key, value] of pending) {
    if (value.until <= Date.now()) pending.delete(key);
  }
  if (!pending.has(id) && pending.size >= MAX_PENDING) {
    const oldest = pending.keys().next().value as string | undefined;
    if (oldest) pending.delete(oldest);
  }
  pending.set(id, { token: parsed.token, until: Date.now() + PENDING_TIMEOUT_MS });
  return true;
};

export const waitForNexusProtocolToken = (
  ref: NexusRefKey,
  signal?: AbortSignal,
): Promise<NexusManualToken> => {
  const id = refKey(ref);
  const ready = pending.get(id);
  if (ready) {
    pending.delete(id);
    if (ready.until > Date.now() && ready.token.expires > Math.floor(Date.now() / 1000)) {
      return Promise.resolve(ready.token);
    }
  }
  if (signal?.aborted) return Promise.reject(signal.reason);

  return new Promise((resolve, reject) => {
    const queue = waiting.get(id) ?? [];
    const waiter: WaitingToken = {
      resolve,
      reject,
      timer: setTimeout(() => {
        removeWaiter(id, waiter);
        reject(new LocalizedError("err.nexusManualTimeout"));
      }, WAIT_TIMEOUT_MS),
      signal,
    };
    waiter.abort = () => {
      removeWaiter(id, waiter);
      reject(signal?.reason instanceof Error ? signal.reason : new LocalizedError("err.downloadCancelled"));
    };
    signal?.addEventListener("abort", waiter.abort, { once: true });
    queue.push(waiter);
    waiting.set(id, queue);
  });
};

const removeWaiter = (id: string, waiter: WaitingToken): void => {
  clearTimeout(waiter.timer);
  if (waiter.signal && waiter.abort) waiter.signal.removeEventListener("abort", waiter.abort);
  const queue = waiting.get(id)?.filter((item) => item !== waiter);
  if (!queue?.length) waiting.delete(id);
  else waiting.set(id, queue);
};
