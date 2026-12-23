import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { acceptNexusProtocolUrl, waitForNexusProtocolToken } from "./nexus-protocol.js";

describe("Nexus protocol token bridge", () => {
  it("delivers a short-lived token only to the matching waiting file", async () => {
    const ref = { game: "valheim", mod: "1234", file: "5678" };
    const token = waitForNexusProtocolToken(ref);
    assert.equal(
      acceptNexusProtocolUrl("nxm://valheim/mods/1234/files/5678?key=temporary-key&expires=4102444800&user_id=1"),
      true,
    );
    assert.deepEqual(await token, { key: "temporary-key", expires: 4102444800 });
  });

  it("rejects malformed and expired protocol links", () => {
    assert.equal(acceptNexusProtocolUrl("nxm://valheim/mods/1234/files/5678?key=x&expires=1"), false);
    assert.equal(acceptNexusProtocolUrl("https://example.com/?key=x&expires=4102444800"), false);
  });
});
