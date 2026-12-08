/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { playerNames } from "./server-infos.js";

describe("playerNames", () => {
  it("nettoie, dédoublonne et trie les pseudos ; ignore les entrées sans nom", () => {
    assert.deepEqual(playerNames([{ name: "  Zoé " }, { name: "Alex\u0000" }, { name: "Alex" }, { name: "" }, {}, { name: 42 }]), ["Alex", "Zoé"]);
    assert.deepEqual(playerNames(undefined), []);
  });

  it("40 caractères et 100 joueurs au plus", () => {
    assert.equal(playerNames([{ name: "x".repeat(80) }])[0].length, 40);
    assert.equal(playerNames(Array.from({ length: 150 }, (_, i) => ({ name: `p${i}` }))).length, 100);
  });
});
