import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildReadme, readmeModsOf } from "./readme";

describe("readme", () => {
  it("readmeModsOf : noms, description localisée, invalide → vide", () => {
    assert.deepEqual(readmeModsOf('[{"name":"A","link":"l","description":{"fr":"d"}},{"x":1},3]'), [{ name: "A", link: "l", description: "d" }]);
    assert.deepEqual(readmeModsOf("{"), []);
  });
  it("buildReadme : sections présentes seulement si utiles", () => {
    const out = buildReadme({ game: "Valheim", version: "1.2.3", channel: "stable", date: "2026-12-06T10:00:00Z", notes: "- fix", mods: [{ name: "A", link: "https://x", description: "une\n description" }, { name: "B" }] });
    assert.match(out, /^# Valheim/);
    assert.match(out, /\*\*Version 1\.2\.3\*\* · canal `stable` · 2026-12-06/);
    assert.match(out, /## Nouveautés\n\n- fix/);
    assert.match(out, /- \[A\]\(https:\/\/x\) — une description\n- B\n/);
    assert.doesNotMatch(buildReadme({ game: "G", version: "1", channel: "s", date: "2026-01-01", notes: "", mods: [] }), /##/);
  });
});
