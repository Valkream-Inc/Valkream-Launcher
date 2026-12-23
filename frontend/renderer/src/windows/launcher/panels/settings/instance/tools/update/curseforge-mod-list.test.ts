import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { curseForgeRowsFromText, curseForgeRowsFromValue, withCurseForgeFiles } from "./curseforge-mod-list";

describe("CurseForge mod list", () => {
  it("reads reference lines and exported manifests while skipping optional files", () => {
    assert.deepEqual(curseForgeRowsFromText("# pack\n123-456\n"), [{ id: "123", version: "456" }]);
    assert.deepEqual(
      curseForgeRowsFromValue({ files: [{ projectID: 123, fileID: 456 }, { projectID: 789, fileID: 1011, required: false }] }),
      [{ id: "123", version: "456" }],
    );
  });

  it("rejects malformed and duplicate project entries", () => {
    assert.equal(curseForgeRowsFromText("123-456\n123-789"), null);
    assert.equal(curseForgeRowsFromText("not-a-reference"), null);
    assert.equal(curseForgeRowsFromText("9007199254740992-456"), null);
  });

  it("updates file IDs while preserving the rest of the export manifest", () => {
    const output = withCurseForgeFiles(
      JSON.stringify({ name: "Pack", version: "1.0.0", overrides: "overrides", files: [] }),
      [{ id: "123", version: "789" }],
      "1.0.1",
      "fallback",
    );
    assert.deepEqual(JSON.parse(output!), {
      name: "Pack",
      version: "1.0.1",
      overrides: "overrides",
      files: [{ projectID: 123, fileID: 789, required: true }],
    });
  });
});
