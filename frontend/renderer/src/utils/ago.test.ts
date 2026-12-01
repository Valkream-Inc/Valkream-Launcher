/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { agoParts } from "./ago.js";

describe("agoParts", () => {
  it("minutes jusqu'à 90 min, puis heures", () => {
    assert.deepEqual(agoParts(0), { unit: "minutes", count: 1 });
    assert.deepEqual(agoParts(12 * 60_000), { unit: "minutes", count: 12 });
    assert.deepEqual(agoParts(90 * 60_000), { unit: "minutes", count: 90 });
    assert.deepEqual(agoParts(3 * 3_600_000), { unit: "hours", count: 3 });
  });
});
