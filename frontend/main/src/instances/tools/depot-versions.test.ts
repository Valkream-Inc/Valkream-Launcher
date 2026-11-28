/**
 * @author Valkream Team
 * @license MIT-NC
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { DepotVersionResult } from "@shared/types";
import type { DepotRunner } from "../install/depot/depot-runner.js";
import {
  buildLatestSnippet,
  exportDepotVersions,
  generateDepotVersions,
  parseVersionList,
} from "./depot-versions.js";

describe("parseVersionList", () => {
  it("manifeste, buildid et libellé facultatifs, commentaires et doublons ignorés", () => {
    const list = parseVersionList("# titre\n111 17000 0.221.12\r\n\n222 beta test\n111 99\n333");
    assert.deepEqual(list, [
      { manifest: "111", buildid: "17000", label: "0.221.12" },
      { manifest: "222", label: "beta test" },
      { manifest: "333" },
    ]);
  });

  it("manifeste non numérique : erreur", () => {
    assert.throws(() => parseVersionList("abc 1"), /manifeste invalide/);
  });
});

describe("generateDepotVersions", () => {
  let work: string;
  beforeEach(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), "depot-versions-"));
  });
  afterEach(() => fs.rmSync(work, { recursive: true, force: true }));

  // Écrit un fichier dont le contenu dépend du manifeste, dans le `-dir` demandé
  const runner: DepotRunner = async (_cmd, args, { onLine }) => {
    const manifest = args[args.indexOf("-manifest") + 1];
    const dir = args[args.indexOf("-dir") + 1];
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "game.dat"), `v${manifest}`);
    onLine(" 100.00% game.dat");
    return 0;
  };

  it("télécharge, hashe chaque version, puis supprime les dossiers", async () => {
    const seen: string[] = [];
    const results = await generateDepotVersions({
      tool: "tool",
      runner,
      appId: 892970,
      depotId: "892971",
      os: "linux",
      versions: parseVersionList("111 1 a\n222"),
      ignore: [],
      workDir: path.join(work, "w"),
      onVersion: (info) => seen.push(`${info.index}/${info.total}:${info.phase}`),
    });
    assert.equal(results.length, 2);
    assert.notEqual(results[0].hash, results[1].hash);
    assert.equal(results[0].fileCount, 1);
    assert.equal(results[0].buildid, "1");
    assert.ok(seen.includes("0/2:download") && seen.includes("1/2:hash"));
    assert.deepEqual(fs.readdirSync(path.join(work, "w")), []);
  });

  it("depot invalide : erreur, et dossier supprimé si le téléchargement échoue", async () => {
    await assert.rejects(
      () => generateDepotVersions({ tool: "t", runner, appId: 1, depotId: "x", os: "linux", versions: [{ manifest: "1" }], ignore: [], workDir: work }),
      /depot invalide/,
    );
    await assert.rejects(() =>
      generateDepotVersions({ tool: "t", runner: async () => 1, appId: 1, depotId: "2", os: "linux", versions: [{ manifest: "1" }], ignore: [], workDir: work }),
    );
    assert.deepEqual(fs.readdirSync(work), []);
  });
});

describe("buildLatestSnippet / exportDepotVersions", () => {
  const results: DepotVersionResult[] = [
    { manifest: "111", buildid: "17", label: "0.221", hash: "ab", fileCount: 2, totalBytes: 10, files: { "a.txt": "h1" } },
    { manifest: "222", hash: "cd", fileCount: 1, totalBytes: 5, files: { "b.txt": "h2" } },
  ];

  it("une entrée depot_steam par version, lien content normalisé", () => {
    const snippet = buildLatestSnippet({ appId: 7, depotId: "8", entryName: "valheim", contentBase: "/games/x/hash/", ignore: ["*.log"], results });
    assert.match(snippet, /content: "\/games\/x\/hash\/hash-111\.json"/);
    assert.match(snippet, /hash: ab/);
    assert.match(snippet, /buildid: 17/);
    assert.match(snippet, /depot: \{ id: 8, manifest: "222" \}/);
    assert.match(snippet, /to_ignore: \["\*\.log"\]/);
    assert.equal(snippet.match(/type: depot_steam/g)?.length, 2);
  });

  it("export : un hash-<manifeste>.json par version et latest-snippet.yml", () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "depot-export-"));
    try {
      exportDepotVersions(path.join(out, "o"), "snippet", results);
      assert.deepEqual(fs.readdirSync(path.join(out, "o")).sort(), ["hash-111.json", "hash-222.json", "latest-snippet.yml"]);
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, "o", "hash-111.json"), "utf8")), { "a.txt": "h1" });
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });
});
