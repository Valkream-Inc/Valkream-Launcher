import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { tarGzFolder } from "./tar-writer.js";

describe("tarGzFolder", () => {
  it("archive lisible : contenu, chemins longs, motifs ignorés, hash", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "tgz-"));
    try {
      const source = path.join(base, "src");
      const deep = path.join(source, "a".repeat(60), "b".repeat(60));
      fs.mkdirSync(deep, { recursive: true });
      fs.writeFileSync(path.join(deep, "long.cfg"), "hello ".repeat(500));
      fs.writeFileSync(path.join(source, "b.bin"), Buffer.alloc(1000, 7));
      fs.writeFileSync(path.join(source, "é.txt"), "x");
      fs.writeFileSync(path.join(source, "debug.log"), "ignoré");
      const output = path.join(base, "out", "pack.tar.gz");
      const events: number[] = [];
      const result = await tarGzFolder(source, output, ["*.log"], (progress) => events.push(progress.done));
      assert.deepEqual(events, [1, 2, 3]);
      assert.equal(result.fileCount, 3);
      assert.equal(result.size, fs.statSync(output).size);
      assert.equal(result.sha256, createHash("sha256").update(fs.readFileSync(output)).digest("hex"));
      try {
        const listing = execFileSync("tar", ["-tzf", output], { encoding: "utf8" });
        assert.match(listing, new RegExp(`${"a".repeat(60)}/${"b".repeat(60)}/long\\.cfg`));
        assert.match(listing, /b\.bin/);
        assert.doesNotMatch(listing, /debug\.log/);
        const out = path.join(base, "x");
        fs.mkdirSync(out);
        execFileSync("tar", ["-xzf", output, "-C", out]);
        assert.equal(fs.readFileSync(path.join(out, "a".repeat(60), "b".repeat(60), "long.cfg"), "utf8"), "hello ".repeat(500));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("dossier absent : erreur", async () => assert.rejects(() => tarGzFolder("/nope/nope", "/tmp/x.tar.gz")));
});
