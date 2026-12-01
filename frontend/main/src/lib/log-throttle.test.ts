/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LogThrottle } from "./log-throttle.js";

describe("LogThrottle", () => {
  it("écrit une panne persistante une fois, puis après le délai", () => {
    let now = 0;
    const throttle = new LogThrottle(1000, () => now);
    assert.equal(throttle.shouldLog("serveur", "timeout"), true);
    now = 500;
    assert.equal(throttle.shouldLog("serveur", "timeout"), false);
    now = 1001;
    assert.equal(throttle.shouldLog("serveur", "timeout"), true);
  });

  it("réécrit quand le message change ou après reset ; les clés sont indépendantes", () => {
    const throttle = new LogThrottle(1000, () => 0);
    assert.equal(throttle.shouldLog("a", "x"), true);
    assert.equal(throttle.shouldLog("b", "x"), true);
    assert.equal(throttle.shouldLog("a", "y"), true);
    assert.equal(throttle.shouldLog("a", "y"), false);
    throttle.reset("a");
    assert.equal(throttle.shouldLog("a", "y"), true);
  });
});
