import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildModpackJson, dependenciesFor, existingMap, removedFrom, rowsFromScan, withSource } from "./modpack-builder";

const items = [
  { name: "Au-ModA", kind: "dir" as const, id: "Au-ModA", version: "1.0.0", files: 2 },
  { name: "Hx-ModB", kind: "dir" as const, id: "Hx-ModB", files: 1 },
  { name: "MonMod", kind: "dir" as const, files: 3 },
  { name: "loose.dll", kind: "file" as const, files: 1 },
];
const verdicts = [
  { id: "Au-ModA", source: "thunderstore" as const, thunderstore: "2.0.0", hexium: null },
  { id: "Hx-ModB", source: "hexium" as const, thunderstore: null, hexium: "1.5.0" },
];
const existing = existingMap([["Au-ModA-1.0.0", "Gone-Mod-1.0.0"]]);

describe("modpack-builder", () => {
  it("classe et compare à l'existant", () => {
    const rows = rowsFromScan(items, verdicts, existing);
    assert.deepEqual(rows.map((row) => [row.id, row.source, row.version, row.status]), [
      ["Au-ModA", "thunderstore", "1.0.0", "same"],
      ["Hx-ModB", "hexium", "1.5.0", "new"],
      ["MonMod", "custom", "", "same"],
      ["loose.dll", "custom", "", "same"],
    ]);
    assert.equal(rows[0].latest, "2.0.0");
    assert.deepEqual(removedFrom(existing, rows), ["Gone-Mod"]);
  });
  it("dépendances par source, triées ; changer la source recalcule", () => {
    const rows = rowsFromScan(items, verdicts, existing);
    assert.deepEqual(dependenciesFor(rows, "thunderstore"), ["Au-ModA-1.0.0"]);
    const moved = withSource(rows[1], "thunderstore", existing);
    assert.equal(moved.version, "1.5.0");
    assert.equal(moved.latest, null);
    assert.equal(withSource(rows[0], "custom", existing).version, "");
    rows[0].included = false;
    assert.deepEqual(dependenciesFor(rows, "thunderstore"), []);
  });
  it("JSON du modpack : garde les clés existantes", () => {
    const out = JSON.parse(buildModpackJson('{"name":"V","website_url":"https://x","version_number":"1","dependencies":["Old-1"]}', ["A-B-1.0.0"], "2", "n"));
    assert.deepEqual(out, { name: "V", website_url: "https://x", version_number: "2", dependencies: ["A-B-1.0.0"] });
    assert.equal(JSON.parse(buildModpackJson(null, [], "1", "n")).name, "n");
  });
});
