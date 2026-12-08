/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { listEntries, setEntryHash } from "./latest-hash.js";

const SAMPLE = [
  "version: 1.0.0",
  "game-base:",
  "  game:",
  "    version: 1.0.0",
  "    type: zip_url",
  "    hash: aa # ancien",
  "game-details:",
  "  configs:",
  "    version: 1.0.0",
  "    type: zip_url",
  "  mods:",
  "    type: empty",
  "",
].join("\n");

describe("latest-hash", () => {
  it("liste les entrées des paliers", () => {
    assert.deepEqual(listEntries(SAMPLE), [
      { tier: "game-base", entry: "game" },
      { tier: "game-details", entry: "configs" },
      { tier: "game-details", entry: "mods" },
    ]);
  });
  it("remplace un hash existant en gardant le commentaire", () => {
    const out = setEntryHash(SAMPLE, { tier: "game-base", entry: "game" }, "bb")!;
    assert.match(out, /^ {4}hash: bb # ancien$/m);
    assert.equal(out.match(/hash:/g)?.length, 1);
  });
  it("ajoute le hash après type, sans toucher aux autres entrées", () => {
    const out = setEntryHash(SAMPLE, { tier: "game-details", entry: "configs" }, "cc")!;
    assert.match(out, /type: zip_url\n {4}hash: cc\n {2}mods:/);
    assert.match(out, /hash: aa # ancien/);
  });
  it("renvoie null si l'entrée n'existe pas", () => {
    assert.equal(setEntryHash(SAMPLE, { tier: "game-base", entry: "x" }, "dd"), null);
  });
});
