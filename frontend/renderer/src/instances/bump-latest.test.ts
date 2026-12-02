/**
 * @author Valkream Team
 * @license MIT-NC
 *
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { archiveName, bumpLatest, bumpVersion } from "./bump-latest.js";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const SAMPLE = [
  "# release",
  "version: 1.2.3",
  'buildDate: "2026-01-01T00:00:00.000Z"',
  "game-base:",
  "  game:",
  "    version: 1.2.3 # jeu",
  "    type: zip_url",
  "game-details:",
  "  mods:",
  '    version: "0.9.9"',
  "    type: empty",
  "",
].join("\n");

describe("bump-latest", () => {
  it("incrémente patch, minor et major", () => {
    assert.equal(bumpVersion("1.2.3", "patch"), "1.2.4");
    assert.equal(bumpVersion("1.2.3", "minor"), "1.3.0");
    assert.equal(bumpVersion("1.2.3", "major"), "2.0.0");
    assert.equal(bumpVersion("1.2", "patch"), null);
  });

  it("ne touche que la racine et la date par défaut", () => {
    const result = bumpLatest(SAMPLE, "patch", NOW);
    assert.ok(result);
    assert.deepEqual([result.from, result.to, result.entries], ["1.2.3", "1.2.4", []]);
    assert.match(result.text, /^version: 1\.2\.4$/m);
    assert.match(result.text, /^buildDate: "2026-12-01T10:00:00.000Z"$/m);
    assert.match(result.text, /^ {4}version: 1\.2\.3 # jeu$/m);
    assert.match(result.text, /^# release$/m);
  });

  it("incrémente aussi les entrées à la demande, guillemets et commentaires conservés", () => {
    const result = bumpLatest(SAMPLE, "minor", NOW, true);
    assert.ok(result);
    assert.deepEqual(result.entries, ["game-base.game", "game-details.mods"]);
    assert.match(result.text, /^ {4}version: 1\.3\.0 # jeu$/m);
    assert.match(result.text, /^ {4}version: "0\.10\.0"$/m);
  });

  it("conserve les fins de ligne CRLF et refuse une racine illisible", () => {
    assert.ok(bumpLatest(SAMPLE.replace(/\n/g, "\r\n"), "patch", NOW)?.text.includes("\r\n"));
    assert.equal(bumpLatest("version: beta\n", "patch", NOW), null);
    assert.equal(bumpLatest("game-base: {}\n", "patch", NOW), null);
  });
});

describe("archiveName", () => {
  it("insère la version avant l'extension", () => {
    assert.equal(archiveName("latest.beta.yml", "1.2.3"), "latest.beta.1.2.3.yml");
    assert.equal(archiveName("latest.yaml", "2.0.0"), "latest.2.0.0.yaml");
    assert.equal(archiveName("latest", "1.0.0"), "latest.1.0.0.yml");
  });
});
