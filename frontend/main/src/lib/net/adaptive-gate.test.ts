/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AdaptiveGate } from "./adaptive-gate.js";

const fakeClock = () => {
  let time = 1000;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
    time: () => time,
  };
};

describe("AdaptiveGate", () => {
  it("monte d'un cran après `limit` succès, jusqu'au plafond", () => {
    const gate = new AdaptiveGate({ start: 2, max: 3 });
    for (let i = 0; i < 2; i++) gate.success();
    assert.equal(gate.limit, 3);
    for (let i = 0; i < 10; i++) gate.success();
    assert.equal(gate.limit, 3);
  });

  it("divise la limite par deux sur un ralentissement, sans descendre sous le plancher", () => {
    const clock = fakeClock();
    const gate = new AdaptiveGate({ start: 8, min: 2, ...clock });
    gate.throttled(1000);
    assert.equal(gate.limit, 4);
    clock.sleep(2000); // la pause est passée
    gate.throttled(1000);
    assert.equal(gate.limit, 2);
    clock.sleep(2000);
    gate.throttled(1000);
    assert.equal(gate.limit, 2);
  });

  it("une rafale de 429 simultanés ne compte qu'une fois", () => {
    const clock = fakeClock();
    const gate = new AdaptiveGate({ start: 8, ...clock });
    for (let i = 0; i < 6; i++) gate.throttled(5000);
    assert.equal(gate.limit, 4);
  });

  it("attend la fin de la pause (Retry-After, plafonnée) avant de laisser passer", async () => {
    const clock = fakeClock();
    const gate = new AdaptiveGate({ maxPauseMs: 10_000, ...clock });
    const start = clock.time();
    gate.throttled(120_000);
    await gate.acquire();
    assert.equal(clock.time() - start, 10_000);
  });

  it("ne dépasse jamais la limite de transferts simultanés", async () => {
    const gate = new AdaptiveGate({ start: 2 });
    let running = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        await gate.acquire();
        running++;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        gate.release();
      }),
    );
    assert.ok(peak <= 2, `pic ${peak}`);
  });
});
