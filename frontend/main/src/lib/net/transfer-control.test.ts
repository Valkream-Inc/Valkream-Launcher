/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TransferControl } from "./transfer-control.js";

const clock = () => {
  let time = 0;
  const waits: number[] = [];
  return {
    now: () => time,
    sleep: async (ms: number) => {
      waits.push(ms);
      time += ms;
    },
    waits,
  };
};

describe("TransferControl", () => {
  it("sans limite : aucun délai", async () => {
    const c = clock();
    const control = new TransferControl(c);
    await control.waitForTurn(10_000_000);
    assert.deepEqual(c.waits, []);
  });

  it("espace les morceaux pour tenir la limite (octets / s)", async () => {
    const c = clock();
    const control = new TransferControl(c);
    control.setLimit(1000);
    await control.waitForTurn(1000); // part tout de suite, réserve 1 s
    await control.waitForTurn(500); // attend 1 s, réserve 0,5 s
    await control.waitForTurn(500); // attend 0,5 s
    assert.deepEqual(c.waits, [1000, 500]);
  });

  it("une limite invalide ou nulle redevient illimitée", () => {
    const control = new TransferControl();
    control.setLimit(-5);
    assert.equal(control.getLimit(), 0);
    control.setLimit(Number.NaN);
    assert.equal(control.getLimit(), 0);
  });

  it("en pause, attend la reprise", async () => {
    const control = new TransferControl();
    control.setPaused(true);
    let passed = false;
    const turn = control.waitForTurn(1).then(() => {
      passed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(passed, false);
    control.setPaused(false);
    await turn;
    assert.equal(passed, true);
  });

  it("l'annulation libère un flux en pause", async () => {
    const control = new TransferControl();
    control.setPaused(true);
    const controller = new AbortController();
    const turn = control.waitForTurn(1, controller.signal);
    controller.abort();
    await assert.rejects(turn, /aborted/);
  });
});
