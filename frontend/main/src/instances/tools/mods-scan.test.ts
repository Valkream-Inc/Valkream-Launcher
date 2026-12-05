import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { classifyMods, pluginsDirOf, scanModsFolder } from "./mods-scan.js";

const make = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
  const plugins = path.join(root, "BepInEx", "plugins");
  fs.mkdirSync(path.join(plugins, "Au-ModA"), { recursive: true });
  fs.writeFileSync(path.join(plugins, "Au-ModA", "manifest.json"), JSON.stringify({ version_number: "1.2.3" }));
  fs.writeFileSync(path.join(plugins, "Au-ModA", "a.dll"), "x");
  fs.mkdirSync(path.join(plugins, "MonMod"), { recursive: true });
  fs.writeFileSync(path.join(plugins, "MonMod", "m.dll"), "x");
  fs.writeFileSync(path.join(plugins, "loose.dll"), "x");
  fs.mkdirSync(path.join(plugins, ".cache"));
  return root;
};

describe("mods-scan", () => {
  it("lit BepInEx/plugins, ignore les cachés, lit manifest.json", () => {
    const root = make();
    assert.equal(pluginsDirOf(root), path.join(root, "BepInEx", "plugins"));
    const { items } = scanModsFolder(root);
    assert.deepEqual(items.map((item) => item.name), ["Au-ModA", "loose.dll", "MonMod"]);
    assert.equal(items[0].id, "Au-ModA");
    assert.equal(items[0].version, "1.2.3");
    assert.equal(items[0].files, 2);
    assert.equal(items[2].id, undefined);
    assert.equal(items[1].kind, "file");
  });
  it("classe Thunderstore, puis Hexium, sinon personnalisé", async () => {
    const fetchJson = async (url: string): Promise<unknown> => {
      if (url.startsWith("https://thunderstore.io") && url.includes("/Au/ModA/")) return { latest: { version_number: "2.0.0" } };
      if (url.startsWith("https://hexium.gg") && url.includes("/Hx/ModB/")) return { latest: { version_number: "1.0.1" } };
      throw new Error("HTTP 404");
    };
    const result = await classifyMods(["Au-ModA", "Hx-ModB", "Cu-Own", "MonMod"], fetchJson, undefined, { concurrency: 2, intervalMs: 0 });
    assert.deepEqual(result.map((item) => item.source), ["thunderstore", "hexium", "custom", "custom"]);
    assert.equal(result[0].thunderstore, "2.0.0");
    assert.equal(result[2].error, undefined);
  });
  it("une erreur réseau est signalée", async () => {
    const [verdict] = await classifyMods(["Au-ModA"], async () => { throw new Error("ECONNRESET"); }, undefined, { concurrency: 1, intervalMs: 0 });
    assert.equal(verdict.source, "custom");
    assert.equal(verdict.error, "ECONNRESET");
  });
});
