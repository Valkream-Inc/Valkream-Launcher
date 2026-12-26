import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { copyFileWithProgress } from "./copy-progress.js";

let directory: string;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "copy-progress-"));
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

describe("copyFileWithProgress", () => {
  it("limite les notifications tout en rapportant tous les octets copiés", async () => {
    const source = path.join(directory, "source.bin");
    const destination = path.join(directory, "destination.bin");
    const contents = Buffer.alloc(1024 * 1024, 42);
    fs.writeFileSync(source, contents);

    const originalNow = Date.now;
    Date.now = () => 1_000;
    const reported: number[] = [];
    let copied = 0;
    try {
      await copyFileWithProgress(
        source,
        destination,
        (bytes) => {
          copied += bytes;
          reported.push(bytes);
        },
      );
    } finally {
      Date.now = originalNow;
    }

    assert.ok(reported.length <= 2, "la progression est regroupée au lieu d'être émise à chaque bloc");
    assert.equal(copied, contents.length);
    assert.deepEqual(fs.readFileSync(destination), contents);
  });
});
