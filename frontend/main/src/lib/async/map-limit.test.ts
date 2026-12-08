import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hashConcurrency, mapLimit } from "./map-limit.js";

describe("mapLimit", () => {
  it("garde l'ordre et ne dépasse pas la limite", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, n));
      running--;
      return n * 2;
    });
    assert.deepEqual(out, [10, 2, 8, 4, 6]);
    assert.equal(peak, 2);
  });
  it("liste vide et erreur propagée sans lancer la suite", async () => {
    assert.deepEqual(await mapLimit([], 3, async () => 1), []);
    const started: number[] = [];
    await assert.rejects(mapLimit([1, 2, 3, 4], 1, async (n) => { started.push(n); if (n === 2) throw new Error("x"); }), /x/);
    assert.deepEqual(started, [1, 2]);
  });
  it("concurrence de hash entre 2 et 4", () => assert.ok(hashConcurrency() >= 2 && hashConcurrency() <= 4));
});
