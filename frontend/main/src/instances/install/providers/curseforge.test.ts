import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseCurseForgeFiles } from "./curseforge.js";

describe("parseCurseForgeFiles", () => {
  it("accepts direct references and CurseForge manifest fields, skipping optional files", () => {
    assert.deepEqual(parseCurseForgeFiles([
      "123-456",
      { projectID: 789, fileID: 1011 },
      { projectId: 12, fileId: 34, required: false },
    ]), [
      { projectId: 123, fileId: 456 },
      { projectId: 789, fileId: 1011 },
    ]);
    assert.deepEqual(parseCurseForgeFiles({ files: [{ projectID: 55, fileID: 66 }] }), [
      { projectId: 55, fileId: 66 },
    ]);
  });

  it("deduplicates references and rejects zero or unsafe ids", () => {
    assert.deepEqual(parseCurseForgeFiles(["123-456", "123-456"]), [
      { projectId: 123, fileId: 456 },
    ]);
    assert.throws(() => parseCurseForgeFiles(["0-456"]), { name: "LocalizedError" });
    assert.throws(() => parseCurseForgeFiles(["9007199254740992-456"]), { name: "LocalizedError" });
  });
});
