import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fileSlug, isServerLink, listToYaml, scalarString, simpleList, suggestLink, versionFolder } from "./entry-helpers";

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
    assert.equal(scalarString("win32: /w.zip"), null);
    assert.equal(scalarString("[a]"), null);
  });
  it("liens par défaut", () => {
    assert.equal(suggestLink("G", "stable", "mods pack", "zip", "1.2.0"), "/games/G/stable/mods-pack/1.2.0/mods-pack-1.2.0.zip");
    assert.equal(suggestLink("G", "beta", "mods", "tar", "2", "linux"), "/games/G/beta/mods/2/mods-2-linux.tar.gz");
    assert.equal(suggestLink("G", "stable", "game", "manifest", "1.0.3", "win32"), "/games/G/stable/game/1.0.3/game-1.0.3-win32.hash.json");
    assert.equal(suggestLink("G", "stable", "game", "files", "1.0.3"), "/games/G/stable/game/1.0.3/files/");
    assert.equal(versionFolder("G", "stable", "a b", "1.0"), "/games/G/stable/a-b/1.0/");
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

import { optionShape, platformTableToYaml, readPlatformTable } from "./entry-helpers";

describe("options par forme", () => {
  it("table par plateforme", () => {
    assert.deepEqual(readPlatformTable("win32: /a.json\nlinux: /b.json"), { win32: "/a.json", linux: "/b.json" });
    assert.equal(readPlatformTable("fr: x"), null);
    assert.equal(readPlatformTable("/a.json"), null);
    assert.equal(platformTableToYaml({ win32: " /a ", linux: "", darwin: "" }), '{"win32":"/a"}');
    assert.equal(platformTableToYaml({ win32: "" }), undefined);
  });
  it("forme d'éditeur", () => {
    const text = { kind: "text", perPlatform: true } as const;
    assert.equal(optionShape(text, "/a.zip"), "text");
    assert.equal(optionShape(text, "win32: a\nlinux: b"), "platform");
    assert.equal(optionShape(text, "[a, b]"), "yaml");
    assert.equal(optionShape({ kind: "lines", perPlatform: true }, "- a\n- b"), "lines");
    assert.equal(optionShape({ kind: "lines", perPlatform: true }, "- {path: a}"), "yaml");
    assert.equal(optionShape({ kind: "yaml", perPlatform: false }, "{ id: 1 }"), "yaml");
  });
});
