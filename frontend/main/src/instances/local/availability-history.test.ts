/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AvailabilityHistory } from "./availability-history.js";

const MIN = 60_000;

describe("AvailabilityHistory", () => {
  it("rien mesuré : null", () => {
    assert.equal(new AvailabilityHistory().summary("a", 0), null);
  });

  it("une mesure par minute (hors changement d'état), pourcentage et dernier changement", () => {
    const history = new AvailabilityHistory();
    history.record("a", true, 0);
    history.record("a", true, 10_000); // trop proche : ignorée
    history.record("a", true, MIN);
    history.record("a", false, MIN + 5_000); // changement : noté tout de suite
    history.record("a", true, 3 * MIN);
    const summary = history.summary("a", 3 * MIN);
    assert.equal(summary?.samples, 4);
    assert.equal(summary?.uptimePct, 75);
    assert.deepEqual(summary?.lastChange, { online: true, at: 3 * MIN });
    assert.equal(summary?.since, 0);
  });

  it("état stable : pas de dernier changement ; mesures de plus de 24 h oubliées ; clés indépendantes", () => {
    const history = new AvailabilityHistory();
    history.record("a", true, 0);
    history.record("a", true, 2 * MIN);
    assert.equal(history.summary("a", 2 * MIN)?.lastChange, undefined);
    assert.equal(history.summary("b", 2 * MIN), null);
    assert.equal(history.summary("a", 25 * 60 * MIN), null);
  });
});
