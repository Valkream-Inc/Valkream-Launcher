import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fileSlug, isServerLink, listToYaml, prefillEntryFileOptions, scalarString, simpleList, suggestLink } from "./entry-helpers";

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
    assert.equal(suggestLink("G", "mods pack", "zip", "1.2.0"), "/games/G/mods-pack-1.2.0.zip");
    assert.equal(suggestLink("G", "game", "manifest"), "/games/G/hash/game.json");
    assert.equal(suggestLink("G", "game", "files"), "/games/G/hash/game/");
    assert.equal(fileSlug("../é"), "entry");
    assert.equal(fileSlug("a..b"), "a.b");
  });
  it("préremplit les options de fichiers du dernier type identique sans reprendre ses hash/liens", () => {
    const result = prefillEntryFileOptions("G", "new-mods", "hash_url", [
      {
        type: "hash_url",
        entry: "older-mods",
        yaml: { content: "/games/G/hash/older.json", hash: "older" },
      },
      {
        type: "hash_url",
        entry: "last-mods",
        yaml: {
          content: "win32: /games/G/hash/last.json\nlinux: /games/G/hash/last-linux.json",
          hash: "stale",
          "hash-folder": "/games/G/hash/last-files/",
          zip: "/games/G/last.zip",
          to_ignore: '- "*.log"',
        },
      },
    ]);

    assert.equal(result.template?.entry, "last-mods");
    assert.equal(result.options.content, '{"win32":"/games/G/hash/new-mods-win32.json","linux":"/games/G/hash/new-mods-linux.json"}');
    assert.equal(result.options["hash-folder"], '"/games/G/hash/new-mods/"');
    assert.equal(result.options.zip, '"/games/G/new-mods-1.tar.gz"');
    assert.equal(result.options.to_ignore, '- "*.log"');
    assert.equal(result.options.hash, undefined);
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
