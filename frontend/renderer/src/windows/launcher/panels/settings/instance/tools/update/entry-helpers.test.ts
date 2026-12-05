import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fileSlug, isServerLink, listToYaml, scalarString, simpleList, suggestLink } from "./entry-helpers";

describe("simpleList", () => {
  it("liste à tirets, liste en ligne, vide", () => {
    assert.deepEqual(simpleList('- "*.log"\n- BepInEx/**'), ["*.log", "BepInEx/**"]);
    assert.deepEqual(simpleList('["a", b]'), ["a", "b"]);
    assert.deepEqual(simpleList(undefined), []);
    assert.deepEqual(simpleList("[]"), []);
  });
  it("valeur complexe : null (édition en YAML libre)", () => {
    assert.equal(simpleList("- path: a\n  from: 1.0.0"), null);
    assert.equal(simpleList("- {path: a}"), null);
    assert.equal(simpleList("win32:\n  - a"), null);
  });
});

describe("autres aides", () => {
  it("listToYaml / scalarString", () => {
    assert.equal(listToYaml([" a ", "", "b"]), '["a","b"]');
    assert.equal(listToYaml([" "]), undefined);
    assert.equal(scalarString('"/games/x.zip"'), "/games/x.zip");
    assert.equal(scalarString("win32: /w.zip"), "win32: /w.zip");
    assert.equal(scalarString("[a]"), null);
  });
  it("liens par défaut", () => {
    assert.equal(suggestLink("G", "mods pack", "zip", "1.2.0"), "/games/G/mods-pack-1.2.0.zip");
    assert.equal(suggestLink("G", "game", "manifest"), "/games/G/hash/game.json");
    assert.equal(suggestLink("G", "game", "files"), "/games/G/hash/game/");
    assert.equal(fileSlug("../é"), "entry");
    assert.equal(fileSlug("a..b"), "a.b");
  });
  it("lien du serveur : chemin sûr", () => {
    assert.equal(isServerLink("/games/x/y.zip"), true);
    assert.equal(isServerLink("/games/../y.zip"), false);
    assert.equal(isServerLink("//evil.test/x"), false);
    assert.equal(isServerLink("games/x"), false);
  });
});
