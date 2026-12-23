/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { playerNames, registerWindroseGame } from "./server-infos.js";

describe("registerWindroseGame", () => {
  it("adds Windrose to GameDig with its Valve protocol and query-port offset", () => {
    const games: Record<string, unknown> = {};
    registerWindroseGame(games);
    assert.deepEqual(games.windrose, {
      name: "Windrose",
      release_year: 2024,
      options: {
        port: 7777,
        port_query_offset: 1,
        protocol: "valve",
      },
    });
  });

  it("does not replace a game definition already provided by GameDig", () => {
    const existing = { name: "official Windrose" };
    const games: Record<string, unknown> = { windrose: existing };
    registerWindroseGame(games);
    assert.equal(games.windrose, existing);
  });
});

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
