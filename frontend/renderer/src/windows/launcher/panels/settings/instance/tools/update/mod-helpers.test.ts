import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dependenciesOf, modId, nextEntryVersion, updateDependencies, withUpdatedDependencies } from "./mod-helpers";

const latest = new Map([["A-Mod", "2.0.0"], ["B-Other", "1.1.0"]]);

describe("mod-helpers", () => {
  it("modId et mise à jour d'une liste", () => {
    assert.equal(modId("Au-Mod-1.2.3"), "Au-Mod");
    assert.equal(modId("Au-Mod"), "Au-Mod");
    assert.deepEqual(updateDependencies(["A-Mod-1.0.0", "C-Keep-3.0.0"], latest), ["A-Mod-2.0.0", "C-Keep-3.0.0"]);
  });
  it("JSON de modpack : dépendances et version_number", () => {
    const json = JSON.stringify({ name: "p", version_number: "3.0.12", dependencies: ["A-Mod-1.0.0", "B-Other-1.0.0", "C-Keep-1.0.0"] });
    assert.deepEqual(dependenciesOf(json), ["A-Mod-1.0.0", "B-Other-1.0.0", "C-Keep-1.0.0"]);
    const out = JSON.parse(withUpdatedDependencies(json, "dependencies", latest, "3.0.13")!);
    assert.deepEqual(out.dependencies, ["A-Mod-2.0.0", "B-Other-1.1.0", "C-Keep-1.0.0"]);
    assert.equal(out.version_number, "3.0.13");
    assert.equal(withUpdatedDependencies(json, "absent", latest), null);
    assert.equal(withUpdatedDependencies("pas du json", "dependencies", latest), null);
  });
  it("version suivante", () => {
    assert.equal(nextEntryVersion("1.0.30"), "1.0.31");
    assert.equal(nextEntryVersion("7"), "8");
    assert.equal(nextEntryVersion("beta"), "beta");
  });
});
