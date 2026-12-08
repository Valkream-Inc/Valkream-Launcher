import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { applyOps, entryIssues, bumpAny, inspectLatest, listCommented } from "./latest-editor.js";

const LATEST = `# En-tête à garder
version: 1.0.0
buildDate: "2026-01-01T00:00:00.000Z"

game-base:
  valheim:
    version: 0.221.12
    type: steam_library
    content: /games/v/hash/game.json
    hash: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa

game-details:
  mods:
    version: "1"
    type: thunderstore_modpack_url   # mods du pack
    content: [Au-ModA-1.0.0]
  config:
    version: 1.0.0
    type: zip_url
    content: /games/v/config.zip
    hash: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
    to_ignore:
      - "*.log"
#  old-mods:
#    version: "1"
#    type: zip_url
#    content: /games/v/old.zip
`;

const entry = (view: ReturnType<typeof inspectLatest>, name: string) => view.entries.find((item) => item.entry === name)!;

describe("bumpAny", () => {
  it("x.y.z, entier, autre forme", () => {
    assert.equal(bumpAny("1.2.3", "patch"), "1.2.4");
    assert.equal(bumpAny("1.2.3", "minor"), "1.3.0");
    assert.equal(bumpAny("1.2.3", "major"), "2.0.0");
    assert.equal(bumpAny("7", "patch"), "8");
    assert.equal(bumpAny("0.221.12-alpha1", "patch"), null);
  });
});

describe("inspectLatest", () => {
  it("sans modification : aucune alerte hormis « rien à publier » et les entrées désactivées", () => {
    const view = inspectLatest(LATEST, LATEST);
    assert.deepEqual(view.entries.map((item) => item.entry), ["valheim", "mods", "config"]);
    assert.deepEqual(view.warnings.map((item) => item.code), ["noChanges", "commentedEntries"]);
    assert.equal(entry(view, "config").yaml.to_ignore, '- "*.log"');
  });

  it("contenu modifié sans hash ni version : alertes version racine, version d'entrée et hash périmé", () => {
    const text = applyOps(LATEST, LATEST, [{ op: "set", tier: "game-details", entry: "config", key: "content", yaml: "/games/v/config2.zip" }]);
    const view = inspectLatest(LATEST, text);
    assert.deepEqual(view.changes, [{ tier: "game-details", entry: "config", kind: "changed", fields: ["content"] }]);
    const codes = view.warnings.map((item) => `${item.code}:${"entry" in item ? item.entry : ""}`);
    assert.ok(codes.includes("versionNotBumped:"));
    assert.ok(codes.includes("entryVersionNotBumped:game-details.config"));
    assert.ok(codes.includes("hashStale:game-details.config"));
    assert.equal(entry(view, "config").state, "changed");
    assert.equal(entry(view, "mods").state, "same");
  });

  it("hash recalculé : plus d'alerte de hash ; entrée sans hash : alerte", () => {
    let text = applyOps(LATEST, LATEST, [
      { op: "set", tier: "game-details", entry: "config", key: "content", yaml: "/games/v/config2.zip" },
      { op: "set", tier: "game-details", entry: "config", key: "hash", yaml: "ccc" },
    ]);
    assert.ok(!inspectLatest(LATEST, text).warnings.some((item) => item.code === "hashStale"));
    text = applyOps(LATEST, text, [{ op: "set", tier: "game-details", entry: "config", key: "hash" }]);
    assert.ok(inspectLatest(LATEST, text).warnings.some((item) => item.code === "hashMissing"));
  });
});

describe("applyOps", () => {
  it("garde les commentaires ; set liste, retrait d'option, ajout et retrait d'entrée", () => {
    const text = applyOps(LATEST, LATEST, [
      { op: "set", tier: "game-details", entry: "config", key: "gameFolderToRemove", yaml: "- BepInEx/cache\n- BepInEx/old" },
      { op: "set", tier: "game-details", entry: "config", key: "to_ignore" },
      { op: "add", tier: "game-details", entry: "extra", type: "zip_url", yaml: "/games/v/extra.zip" },
      { op: "remove", tier: "game-base", entry: "valheim" },
    ]);
    assert.match(text, /# En-tête à garder/);
    assert.match(text, /# mods du pack/);
    const view = inspectLatest(LATEST, text);
    assert.equal(entry(view, "config").yaml.gameFolderToRemove, "- BepInEx/cache\n- BepInEx/old");
    assert.equal(entry(view, "config").yaml.to_ignore, undefined);
    assert.equal(entry(view, "extra").state, "added");
    assert.equal(view.entries.some((item) => item.entry === "valheim"), false);
    assert.deepEqual(view.changes.map((item) => `${item.kind}:${item.entry}`).sort(), ["added:extra", "changed:config", "removed:valheim"]);
  });

  it("content par plateforme / langue : YAML libre", () => {
    const text = applyOps(LATEST, LATEST, [
      { op: "set", tier: "game-details", entry: "config", key: "content", yaml: "win32: /w.zip\nlinux: /l.zip\ndefault: /d.zip" },
      { op: "set", tier: "game-details", entry: "config", key: "type", yaml: "hash_url" },
    ]);
    const view = inspectLatest(LATEST, text);
    assert.match(entry(view, "config").yaml.content, /win32: \/w\.zip/);
    assert.equal(entry(view, "config").type, "hash_url");
  });

  it("bump : version racine + date, seules les entrées modifiées montent (et pas celles déjà montées à la main)", () => {
    const edited = applyOps(LATEST, LATEST, [
      { op: "set", tier: "game-details", entry: "config", key: "content", yaml: "/games/v/config2.zip" },
      { op: "set", tier: "game-details", entry: "mods", key: "content", yaml: "[Au-ModA-2.0.0]" },
      { op: "set", tier: "game-details", entry: "mods", key: "version", yaml: '"5"' },
    ]);
    const text = applyOps(LATEST, edited, [{ op: "bump", part: "minor", now: "2026-12-04T10:00:00.000Z" }]);
    const view = inspectLatest(LATEST, text);
    assert.equal(view.version, "1.1.0");
    assert.equal(view.buildDate, "2026-12-04T10:00:00.000Z");
    assert.equal(entry(view, "config").version, "1.1.0");
    assert.equal(entry(view, "mods").version, "5");
    assert.equal(entry(view, "valheim").version, "0.221.12");
    assert.ok(!view.warnings.some((item) => item.code === "versionNotBumped" || item.code === "entryVersionNotBumped"));
  });

  it("erreurs claires : entrée absente, YAML invalide, version racine illisible", () => {
    assert.throws(() => applyOps(LATEST, LATEST, [{ op: "remove", tier: "game-base", entry: "nope" }]), /introuvable/);
    assert.throws(() => applyOps(LATEST, LATEST, [{ op: "set", tier: "game-base", entry: "valheim", key: "content", yaml: "[oups" }]), /YAML invalide/);
    assert.throws(() => applyOps("version: abc\n", "version: abc\n", [{ op: "bump", part: "patch", now: "x" }]), /illisible/);
  });

  it("CRLF conservé", () => {
    const crlf = LATEST.replace(/\n/g, "\r\n");
    const text = applyOps(crlf, crlf, [{ op: "set", tier: "game-details", entry: "config", key: "hash", yaml: "zzz" }]);
    assert.ok(text.includes("\r\n") && !/[^\r]\n/.test(text));
  });
});

describe("entrées désactivées", () => {
  it("liste, réactive (indentation recalée) puis désactive à nouveau", () => {
    assert.deepEqual(listCommented(LATEST), [{ tier: "game-details", entry: "old-mods", type: "zip_url" }]);
    const on = applyOps(LATEST, LATEST, [{ op: "comment", tier: "game-details", entry: "old-mods", commented: false }]);
    const view = inspectLatest(LATEST, on);
    assert.equal(entry(view, "old-mods").type, "zip_url");
    assert.equal(entry(view, "old-mods").state, "added");
    assert.deepEqual(view.commented, []);
    const off = applyOps(LATEST, on, [{ op: "comment", tier: "game-details", entry: "mods", commented: true }]);
    const after = inspectLatest(LATEST, off);
    assert.equal(after.entries.some((item) => item.entry === "mods"), false);
    assert.deepEqual(after.commented.map((item) => item.entry), ["mods"]);
    const back = applyOps(LATEST, off, [{ op: "comment", tier: "game-details", entry: "mods", commented: false }]);
    assert.equal(entry(inspectLatest(LATEST, back), "mods").state, "same");
  });
});

describe("validation des entrées", () => {
  it("signale les erreurs du validateur et les options inconnues", () => {
    const text = LATEST.replace("content: /games/v/config.zip", "content: /games/v/config.zip\n    contnt: oops\n    buildid: 5");
    const view = inspectLatest(text, text);
    const config = entry(view, "config");
    assert.deepEqual(config.unknown, ["contnt"]);
    assert.ok(config.issues.some((message) => message.includes("buildid")));
    assert.ok(view.warnings.some((warning) => warning.code === "unknownOption"));
    assert.deepEqual(entry(view, "valheim").issues, []);
  });
});

describe("entryIssues : valeurs par plateforme", () => {
  const sha = "a".repeat(64);
  it("tables par plateforme valides : aucun problème", () => {
    const issues = entryIssues({ type: "depot_steam", version: "1", content: { win32: "/games/x/w.json", linux: "/games/x/l.json" }, hash: { win32: sha, linux: sha }, depot: { win32: { id: 1, manifest: "123" }, linux: { id: 2, manifest: "456" } } });
    assert.deepEqual(issues, []);
  });
  it("un hash invalide sur une plateforme est signalé ; une plateforme sans content n'est pas validée", () => {
    const issues = entryIssues({ type: "depot_steam", version: "1", content: { win32: "/games/x/w.json" }, hash: { win32: "zzz", linux: sha }, depot: { win32: { id: 1, manifest: "1" } } });
    assert.ok(issues.some((message) => message.includes("hash : sha256")));
    assert.ok(!issues.some((message) => message.includes("depot")));
  });
});
