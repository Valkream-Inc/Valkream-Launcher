/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareReleases } from "./compare-releases.js";

const alpha = {
  version: "1.0.0-alpha",
  "game-base": { game: { version: "0.221.12", type: "steam_library", hash: "a" } },
  "game-details": { config: { version: "1", type: "zip_url" }, old: { version: "1" } },
};
const beta = {
  version: "1.0.0-beta",
  "game-base": { game: { version: "0.222.0", type: "steam_library", hash: "a" } },
  "game-details": { config: { version: "1", type: "zip_url" }, mods: { version: "2", type: "hash_url" } },
};

describe("compareReleases", () => {
  it("liste entrées ajoutées, retirées et champs modifiés", () => {
    const result = compareReleases(alpha, beta);
    assert.equal(result.versionA, "1.0.0-alpha");
    assert.equal(result.versionB, "1.0.0-beta");
    assert.deepEqual(result.added, ["game-details.mods"]);
    assert.deepEqual(result.removed, ["game-details.old"]);
    assert.deepEqual(result.changed, [{ field: "game-base.game.version", from: "0.221.12", to: "0.222.0" }]);
  });

  it("deux fichiers identiques ou invalides : aucune différence", () => {
    const same = compareReleases(alpha, alpha);
    assert.deepEqual([same.added, same.removed, same.changed], [[], [], []]);
    assert.deepEqual(compareReleases(null, "x").added, []);
  });
});
