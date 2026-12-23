import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildCurseForgeDisplay, checkCurseForgeModUpdates, parseCurseForgeModList } from "./curseforge-mods.js";

describe("CurseForge admin tools", () => {
  it("parses project/file references and exported manifests", () => {
    assert.deepEqual(parseCurseForgeModList("123-456\n#ignored\n789-1011"), [
      { projectId: 123, fileId: 456 },
      { projectId: 789, fileId: 1011 },
    ]);
    assert.deepEqual(
      parseCurseForgeModList(JSON.stringify({ files: [{ projectID: 123, fileID: 456 }, { projectID: 789, fileID: 1011, required: false }] })),
      [{ projectId: 123, fileId: 456 }],
    );
  });

  it("generates Mods-tab metadata from the pinned projects", async () => {
    const result = await buildCurseForgeDisplay(
      [{ projectId: 123, fileId: 456 }],
      async () => ({ data: { name: "Example mod", summary: "Summary", logo: { url: "https://cdn.example/icon.png" }, links: { websiteUrl: "https://www.curseforge.com/example" } } }),
    );
    assert.deepEqual(result.mods, [{
      id: "123",
      name: "Example mod",
      description: "Summary",
      icon: "https://cdn.example/icon.png",
      link: "https://www.curseforge.com/example",
    }]);
    assert.deepEqual(result.failed, []);
  });

  it("updates to the newest file ID and preserves an explicit failure", async () => {
    const result = await checkCurseForgeModUpdates(
      [{ projectId: 123, fileId: 456 }],
      async () => ({ data: [{ id: 456, fileDate: "2024-01-01T00:00:00Z" }, { id: 789, fileDate: "2025-01-01T00:00:00Z" }] }),
    );
    assert.deepEqual(result.mods, [{ id: "123", current: "456", latest: "789", outdated: true }]);
    assert.deepEqual(result.updatedList, ["123-789"]);
  });
});
