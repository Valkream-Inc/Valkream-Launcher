import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";

import { ENTRY_OPTIONS, KNOWN_OPTION_KEYS, unknownOptions } from "./entry-options.js";
import { ENTRY_TYPES } from "./validate-entry.js";

describe("entry-options", () => {
  it("chaque option lue par le validateur est au catalogue (en ajouter une sans la déclarer ici échoue)", () => {
    const source = fs.readFileSync(new URL("./validate-entry.ts", import.meta.url), "utf8");
    const read = new Set<string>();
    for (const match of source.matchAll(/\bentry\.([A-Za-z_]\w*)/g)) read.add(match[1]);
    for (const match of source.matchAll(/\bentry\["([\w-]+)"\]/g)) read.add(match[1]);
    // `path` et `installPaths` sont injectés depuis la config main ; `key` de boucle `entry[key]` est couvert ci-dessous
    read.delete("path");
    read.delete("installPaths");
    for (const key of ["gameFolderToRemove", "to_ignore"]) read.add(key);
    const missing = [...read].filter((key) => !KNOWN_OPTION_KEYS.has(key));
    assert.deepEqual(missing, []);
  });
  it("les types cités existent", () => {
    for (const item of ENTRY_OPTIONS) for (const type of [...item.types, ...item.requiredFor]) assert.ok(type === "*" || ENTRY_TYPES.includes(type), `${item.key} : ${type}`);
  });
  it("clés uniques, détection des inconnues", () => {
    assert.equal(new Set(ENTRY_OPTIONS.map((item) => item.key)).size, ENTRY_OPTIONS.length);
    assert.deepEqual(unknownOptions({ version: 1, type: "zip_url", contnt: "x" }), ["contnt"]);
  });
});
