/**
 * @author Valkream Team
 * @license MIT-NC
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { particleCount, particleFactor } from "./performance";

describe("budget de rendu 3D", () => {
  it("moins de particules sur une machine modeste", () => {
    assert.ok(particleFactor(2) < particleFactor(8));
    assert.ok(particleFactor(8) < particleFactor(16));
    assert.equal(particleFactor(16), 1);
  });

  it("au moins une particule, arrondi", () => {
    assert.equal(particleCount(15000, 16), 15000);
    assert.equal(particleCount(15000, 4), 5250);
    assert.equal(particleCount(1, 2), 1);
  });
});
