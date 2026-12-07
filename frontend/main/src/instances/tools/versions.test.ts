import assert from "node:assert/strict";
import test from "node:test";

import { analyzeVersions, deletionPlan, linksOf, type TreeFile, type TreeText } from "./versions.js";

const file = (path: string, size = 10, mtime = 1): TreeFile => ({ path, size, mtime });
const files = [
  file("index.config.json"),
  file("stable/latest.yml"),
  file("stable/history/latest.1.0.yml"),
  file("stable/history/latest.1.1.yml"),
  file("stable/game/1.0/game-1.0.tar.gz", 100),
  file("stable/game/1.1/game-1.1.tar.gz", 100),
  file("stable/mods/1.0/files/a.dll", 50),
  file("stable/mods/1.0/files/b.dll", 50),
  file("stable/old/9/x.zip", 7),
];
const texts: TreeText[] = [
  { path: "index.config.json", text: '{"channels":{"stable":"/games/G/stable/latest.yml"}}' },
  { path: "stable/latest.yml", text: "version: 1.2\nzip: /games/G/stable/game/1.1/game-1.1.tar.gz\nmods: /games/G/stable/mods/1.0/files/" },
  { path: "stable/history/latest.1.0.yml", text: "version: 1.0\nzip: /games/G/stable/game/1.0/game-1.0.tar.gz\nmods: /games/G/stable/mods/1.0/files/" },
  { path: "stable/history/latest.1.1.yml", text: "version: 1.1\nzip: /games/G/stable/game/1.1/game-1.1.tar.gz" },
];

test("liens du jeu uniquement", () => {
  assert.deepEqual(linksOf('a: "/games/G/x/y.zip"\nb: /games/H/z', "G"), ["x/y.zip"]);
});

test("versions : courante protégée, fichiers exclusifs, orphelins", () => {
  const report = analyzeVersions(files, texts, "G");
  const byVersion = Object.fromEntries(report.versions.map((item) => [item.version, item]));
  assert.equal(byVersion["1.2"].current, true);
  assert.deepEqual(byVersion["1.0"].exclusive, ["stable/game/1.0/game-1.0.tar.gz"]);
  assert.equal(byVersion["1.0"].size, 100);
  assert.deepEqual(byVersion["1.1"].exclusive, []); // l'archive 1.1 sert aussi la version courante
  assert.deepEqual(report.orphans.files, ["stable/old/9/x.zip"]);
  assert.equal(report.versions[0].version, "1.2");
});

test("plan de suppression : latest + exclusifs, jamais la version courante", () => {
  assert.deepEqual(deletionPlan(files, texts, "G", ["stable/history/latest.1.0.yml"], false), ["stable/game/1.0/game-1.0.tar.gz", "stable/history/latest.1.0.yml"]);
  assert.deepEqual(deletionPlan(files, texts, "G", ["stable/latest.yml"], false), []);
  const both = deletionPlan(files, texts, "G", ["stable/history/latest.1.0.yml", "stable/history/latest.1.1.yml"], true);
  assert.ok(both.includes("stable/old/9/x.zip"));
  assert.equal(both.includes("stable/game/1.1/game-1.1.tar.gz"), false);
});
