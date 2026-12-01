/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkModUpdates, isOutdated } from "./mod-updates.js";

describe("mises à jour de mods", () => {
  it("compare les versions numériquement", () => {
    assert.equal(isOutdated("1.9.0", "1.10.0"), true);
    assert.equal(isOutdated("2.0.0", "1.10.0"), false);
    assert.equal(isOutdated("1.0", "1.0.0"), false);
    assert.equal(isOutdated("1.0.0-beta", "1.0.0"), true);
  });

  it("liste les mods en retard, les échecs et la liste mise à jour", async () => {
    const fetchJson = async (url: string) => {
      if (url.includes("/Broken/")) throw new Error("404");
      return { latest: { version_number: url.includes("/Old/") ? "2.0.0" : "1.0.0" } };
    };
    const result = await checkModUpdates(
      [
        { author: "A", name: "Old", version: "1.0.0" },
        { author: "A", name: "Same", version: "1.0.0" },
        { author: "A", name: "Broken", version: "3.0.0" },
      ],
      fetchJson,
      undefined,
      undefined,
      { intervalMs: 0 },
    );
    assert.deepEqual(result.mods.filter((m) => m.outdated).map((m) => m.id), ["A-Old"]);
    assert.deepEqual(result.failed.map((f) => f.id), ["A-Broken"]);
    assert.deepEqual(result.updatedList, ["A-Old-2.0.0", "A-Same-1.0.0", "A-Broken-3.0.0"]);
  });
});
