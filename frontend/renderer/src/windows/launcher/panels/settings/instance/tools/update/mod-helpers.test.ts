import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { contentSlots, dependenciesOf, modId, nextEntryVersion, updateDependencies, withContentSlots, withPlatformSlot, withUpdatedDependencies } from "./mod-helpers";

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

import { parseModInput, withDependencyList } from "./mod-helpers";

describe("mods : saisie et liste complète", () => {
  it("parseModInput", () => {
    assert.deepEqual(parseModInput("Au-Mod-1.2.3"), { id: "Au-Mod", version: "1.2.3" });
    assert.deepEqual(parseModInput("Au-Mod"), { id: "Au-Mod", version: undefined });
    assert.deepEqual(parseModInput("https://thunderstore.io/c/valheim/p/Au/Mod/"), { id: "Au-Mod", version: undefined });
    assert.deepEqual(parseModInput("https://thunderstore.io/package/Au/Mod/1.0.0/"), { id: "Au-Mod", version: "1.0.0" });
    assert.equal(parseModInput("n'importe quoi"), null);
  });
  it("withDependencyList : remplace la liste, chemin imbriqué, manifeste minimal", () => {
    const out = JSON.parse(withDependencyList('{"version_number":"1","dependencies":["A-B-1"],"x":1}', "dependencies", ["C-D-2.0.0"], "3", "n")!);
    assert.deepEqual(out, { version_number: "3", dependencies: ["C-D-2.0.0"], x: 1 });
    assert.deepEqual(JSON.parse(withDependencyList('{"packs":{}}', "packs.mods", ["C-D-2"], "", "n")!).packs.mods, ["C-D-2"]);
    assert.equal(JSON.parse(withDependencyList(null, "dependencies", [], "1", "nom")!).name, "nom");
    assert.equal(withDependencyList("pas json", "dependencies", [], "1", "n"), null);
  });
  it("contentSlots / withContentSlots : simple et par plateforme", () => {
    assert.deepEqual(contentSlots('["A-a-1"]'), { perPlatform: false, slots: [{ key: "all", value: ["A-a-1"] }] });
    assert.deepEqual(contentSlots(undefined).slots, []);
    const table = "{ win32: [A-a-1], linux: /games/x/l.json }";
    assert.deepEqual(contentSlots(table).slots.map((slot) => slot.key), ["win32", "linux"]);
    const out = JSON.parse(withContentSlots(table, { win32: ["A-a-2"], darwin: ["A-a-2"] }));
    assert.deepEqual(out, { win32: ["A-a-2"], linux: "/games/x/l.json", darwin: ["A-a-2"] });
    assert.equal(withContentSlots('"/x.json"', { all: "/y.json" }), '"/y.json"');
  });
  it("withPlatformSlot : all remplace, plateforme crée ou complète la table", () => {
    assert.equal(withPlatformSlot('{ win32: a }', "all", "x"), '"x"');
    assert.deepEqual(JSON.parse(withPlatformSlot(undefined, "linux", "x")), { linux: "x" });
    assert.deepEqual(JSON.parse(withPlatformSlot("{ win32: a }", "linux", "x")), { win32: "a", linux: "x" });
  });
});
