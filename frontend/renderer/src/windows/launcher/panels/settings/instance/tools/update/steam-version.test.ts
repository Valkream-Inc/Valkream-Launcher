import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildSteamOps, depotOs, ignoreFor, nextContentLink, readSteam } from "./steam-version";

const yaml = {
  content: "win32: /games/V/beta/latest/hash/valheim-1.0.30-win32.hash.json\nlinux: /games/V/beta/latest/hash/valheim-1.0.30-linux.hash.json",
  hash: "win32: aaa\nlinux: bbb",
  depot: 'win32: { id: 892972, manifest: "3007837673982863752" }\nlinux: { id: 892971, manifest: "853228340114251592" }',
};

describe("steam-version", () => {
  it("lit les plateformes et complète les depots par défaut", () => {
    const state = readSteam(yaml, "steam_library");
    assert.equal(state.perPlatform, true);
    assert.equal(state.rows[0].manifest, "3007837673982863752");
    assert.equal(state.rows[2].platform, "darwin");
    assert.equal(state.rows[2].depotId, "892973");
  });
  it("lien suivant : la version est remplacée", () => {
    assert.equal(nextContentLink("/games/V/hash/valheim-1.0.30-win32.hash.json", "1.0.30", "1.0.31", { gameId: "V", entry: "valheim", platform: "win32" }), "/games/V/hash/valheim-1.0.31-win32.hash.json");
    assert.equal(nextContentLink(undefined, "", "1.0.31", { gameId: "V", entry: "valheim", platform: "linux" }), "/games/V/stable/valheim/1.0.31/valheim-1.0.31-linux.hash.json");
  });
  it("ne remplace que les plateformes retéléchargées", () => {
    const state = readSteam(yaml, "steam_library");
    const ops = buildSteamOps({ tier: "game-base", entry: "valheim" }, yaml, state, [{ platform: "win32", depotId: "892972", manifest: "999", content: "/n.json", hash: "ccc" }], "1.0.31", "123");
    const hash = ops.find((op) => op.op === "set" && op.key === "hash");
    assert.deepEqual(hash && "yaml" in hash ? JSON.parse(hash.yaml!) : null, { win32: "ccc", linux: "bbb" });
    const depot = ops.find((op) => op.op === "set" && op.key === "depot");
    assert.deepEqual(depot && "yaml" in depot ? JSON.parse(depot.yaml!) : null, { win32: { id: 892972, manifest: "999" }, linux: { id: 892971, manifest: "853228340114251592" } });
    assert.equal(ops.length, 5);
  });
  it("entrée sans table par plateforme", () => {
    const single = { content: "/a.json", hash: "h", depot: '{ id: 5, manifest: "7" }' };
    const state = readSteam(single, "depot_steam");
    assert.equal(state.perPlatform, false);
    assert.equal(state.rows[0].manifest, "7");
    const ops = buildSteamOps({ tier: "t", entry: "e" }, single, state, [{ platform: "all", depotId: "5", manifest: "8", content: "/b.json", hash: "k" }], "", "");
    assert.equal(ops.length, 3);
  });
  it("buildid par plateforme : table fusionnée, scalaire existant gardé en default", () => {
    const state = readSteam(yaml, "steam_library");
    const ops = buildSteamOps({ tier: "t", entry: "e" }, { ...yaml, buildid: "100" }, state, [{ platform: "win32", depotId: "892972", manifest: "9", content: "/n.json", hash: "c", buildid: "200" }], "", "");
    const build = ops.find((op) => op.op === "set" && op.key === "buildid");
    assert.deepEqual(build && "yaml" in build ? JSON.parse(build.yaml!) : null, { default: "100", win32: "200" });
  });
  it("to_ignore par plateforme et OS du depot", () => {
    assert.deepEqual(ignoreFor("[\"*.log\", \"BepInEx/**\"]", "win32"), ["*.log", "BepInEx/**"]);
    assert.deepEqual(ignoreFor("{ win32: [a], default: [b] }", "linux"), ["b"]);
    assert.deepEqual(ignoreFor(undefined, "win32"), []);
    assert.equal(depotOs("darwin"), "macos");
  });
});
