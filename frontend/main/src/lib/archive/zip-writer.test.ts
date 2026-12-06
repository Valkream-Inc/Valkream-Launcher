import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { zipFolder } from "./zip-writer.js";

describe("zipFolder", () => {
  it("archive lisible : contenu, sous-dossiers, motifs ignorés, hash de l'archive", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "zip-"));
    try {
      const source = path.join(base, "src");
      fs.mkdirSync(path.join(source, "BepInEx", "config"), { recursive: true });
      fs.writeFileSync(path.join(source, "BepInEx", "config", "a.cfg"), "hello ".repeat(500));
      fs.writeFileSync(path.join(source, "b.bin"), Buffer.from([1, 2, 3, 250, 251]));
      fs.writeFileSync(path.join(source, "é accentué.txt"), "x");
      fs.writeFileSync(path.join(source, "debug.log"), "ignoré");
      const output = path.join(base, "out", "pack.zip");
      const events: number[] = [];
      const result = await zipFolder(source, output, ["*.log"], (progress) => events.push(progress.done));
      assert.equal(events.at(-1), result.fileCount);
      assert.equal(result.fileCount, 3);
      assert.equal(result.size, fs.statSync(output).size);
      assert.equal(result.sha256, createHash("sha256").update(fs.readFileSync(output)).digest("hex"));
      // Relecture avec un outil indépendant, si disponible
      try {
        const listing = execFileSync("unzip", ["-l", output], { encoding: "utf8" });
        assert.match(listing, /BepInEx\/config\/a\.cfg/);
        assert.match(listing, /b\.bin/);
        assert.doesNotMatch(listing, /debug\.log/);
        execFileSync("unzip", ["-tq", output]);
        const extracted = execFileSync("unzip", ["-p", output, "BepInEx/config/a.cfg"]);
        assert.equal(extracted.toString(), "hello ".repeat(500));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("dossier absent : erreur", () => assert.rejects(() => zipFolder("/nope/nope", "/tmp/x.zip")));
});
