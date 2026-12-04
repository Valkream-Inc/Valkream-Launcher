import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkLinks, collectLinks } from "./check-links.js";

const release = {
  version: "1.0.0",
  "game-base": {
    base: { type: "hash_url", content: { "bin/a.exe": "abc123", "x/y": "def456" }, "hash-folder": "/h/" },
    win: { type: "zip_url", content: { win32: "/win.zip", linux: ["/l1.zip", "https://cdn.test/l2.zip"] } },
  },
  "game-details": {
    cfg: { type: "zip_url", content: "/cfg.zip" },
    twice: { type: "zip_url", content: ["/cfg.zip", "/cfg.zip", "data:text/plain,x"] },
  },
};

describe("collectLinks", () => {
  it("relève les liens de content (lien, plateforme, liste), pas les données inline ni data:", () => {
    const links = collectLinks(release).map((ref) => `${ref.entry}=${ref.link}`);
    assert.deepEqual(links, [
      "game-base.win=/win.zip",
      "game-base.win=/l1.zip",
      "game-base.win=https://cdn.test/l2.zip",
      "game-details.cfg=/cfg.zip",
      "game-details.twice=/cfg.zip",
    ]);
  });
  it("release invalide : aucun lien", () => assert.deepEqual(collectLinks(null), []));
});

describe("checkLinks", () => {
  it("résout les liens relatifs, ne sonde chaque URL qu'une fois et signale les échecs", async () => {
    const seen: string[] = [];
    const probe = async (url: string) => {
      seen.push(url);
      return url.endsWith("/win.zip") ? { status: 404 } : url.includes("cdn.test") ? { error: "ECONNRESET" } : { status: 200 };
    };
    const results = await checkLinks(collectLinks(release), "https://files.test/", probe);
    assert.deepEqual(results.map((item) => [item.entry, item.ok]), [
      ["game-base.win", false], ["game-base.win", true], ["game-base.win", false], ["game-details.cfg", true], ["game-details.twice", true],
    ]);
    assert.equal(results[0].error, "HTTP 404");
    assert.equal(results[2].error, "ECONNRESET");
    assert.equal(seen.filter((url) => url.endsWith("/cfg.zip")).length, 1);
  });
});
