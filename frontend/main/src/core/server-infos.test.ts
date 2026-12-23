/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import net from "node:net";
import { describe, it } from "node:test";

import { playerNames, queryTcpReachability, queryWithTcpFallback } from "./server-infos.js";

describe("queryTcpReachability", () => {
  it("reports TCP reachability without inventing GameDig player data", async () => {
    const listener = net.createServer();
    await new Promise<void>((resolve, reject) => {
      listener.once("error", reject);
      listener.listen(0, "127.0.0.1", resolve);
    });
    try {
      const address = listener.address();
      assert.ok(address && typeof address === "object");
      const result = await queryTcpReachability({
        type: "counterstrike2",
        host: "127.0.0.1",
        port: address.port,
        timeout: 500,
      });
      assert.equal(result.status, "server reachable");
      if (result.status === "server reachable") assert.ok(Number.isFinite(result.ping) && result.ping >= 0);
    } finally {
      await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    }
  });
});

describe("queryWithTcpFallback", () => {
  it("uses TCP reachability and ping when GameDig cannot query player statistics", async () => {
    const listener = net.createServer();
    await new Promise<void>((resolve, reject) => {
      listener.once("error", reject);
      listener.listen(0, "127.0.0.1", resolve);
    });
    try {
      const address = listener.address();
      assert.ok(address && typeof address === "object");
      const result = await queryWithTcpFallback(
        { type: "counterstrike2", host: "127.0.0.1", port: address.port, timeout: 500 },
        async () => { throw new Error("No GameDig response"); },
      );
      assert.equal(result.status, "server reachable");
      if (result.status === "server reachable") assert.ok(Number.isFinite(result.ping) && result.ping >= 0);
    } finally {
      await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("keeps GameDig player data when its query succeeds", async () => {
    const expected = { status: "server online", players: { online: 1, max: 8 }, ping: 12 } as const;
    const result = await queryWithTcpFallback(
      { type: "counterstrike2", host: "127.0.0.1", port: 1, timeout: 100 },
      async () => expected,
    );
    assert.deepEqual(result, expected);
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
