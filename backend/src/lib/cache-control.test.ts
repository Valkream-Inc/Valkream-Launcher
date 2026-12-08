/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cacheControlFor } from "./cache-control.ts";

describe("cacheControlFor", () => {
  it("revalide toujours les fichiers de description", () => {
    for (const file of ["games/valkream/latest.yml", "games/valkream/index.config.json", "x/hash.json", "A.YML"])
      assert.equal(cacheControlFor(file), "no-cache", file);
  });

  it("autorise un cache court pour les gros fichiers", () => {
    for (const file of ["games/valkream/game.zip", "img/logo.PNG", "music/a.mp3"])
      assert.equal(cacheControlFor(file), "public, max-age=300, must-revalidate", file);
  });

  it("revalide par défaut les types inconnus", () => {
    assert.equal(cacheControlFor("games/v/fichier.xyz"), "no-cache");
  });
});
