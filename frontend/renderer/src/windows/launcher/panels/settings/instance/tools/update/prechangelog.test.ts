import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildPreChangelog, diffMods, isEmptyDiff } from "./prechangelog";

describe("prechangelog", () => {
  it("diffMods : ajoutés, retirés, mis à jour", () => {
    const diff = diffMods([{ id: "A-a", version: "1" }, { id: "B-b", version: "1" }, { id: "C-c", version: "1" }], [{ id: "A-a", version: "2" }, { id: "C-c", version: "1" }, { id: "D-d", version: "3" }]);
    assert.deepEqual(diff.updated, [{ id: "A-a", from: "1", to: "2" }]);
    assert.deepEqual(diff.removed, [{ id: "B-b", version: "1" }]);
    assert.deepEqual(diff.added, [{ id: "D-d", version: "3" }]);
    assert.equal(isEmptyDiff(diffMods([], [])), true);
  });
  it("buildPreChangelog : sections jeu / configs / mods, en deux langues", () => {
    const entries = [
      { tier: "game-base", entry: "valheim", kind: "changed" as const, from: "1.0", to: "1.1", fields: ["buildid"] },
      { tier: "game-details", entry: "configs", kind: "changed" as const, from: "2", to: "3", fields: [] },
      { tier: "game-details", entry: "mods-thunderstore", kind: "changed" as const, fields: [] },
    ];
    const mods = { "mods-thunderstore": { added: [{ id: "D-d", version: "3" }], removed: [{ id: "B-b", version: "1" }], updated: [{ id: "A-a", from: "1", to: "2" }] } };
    const fr = buildPreChangelog(entries, mods, "fr");
    assert.match(fr, /\*\*Jeu\*\*\n- valheim 1\.0 → 1\.1 — mis à jour \(options : buildid\)/);
    assert.match(fr, /\*\*Configurations\*\*\n- configs 2 → 3/);
    assert.match(fr, /- A-a 1 → 2 — mis à jour\n- B-b — retiré|- D-d 3 — ajouté\n- A-a 1 → 2 — mis à jour\n- B-b — retiré/);
    assert.doesNotMatch(fr, /mods-thunderstore —/);
    assert.match(buildPreChangelog(entries, mods, "en"), /\*\*Mods\*\*/);
    assert.equal(buildPreChangelog([], {}, "fr"), "");
  });
});
