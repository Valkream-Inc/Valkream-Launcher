/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { extensionRoots, findExtensionDir } from "./dev-tools.js";

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "ext-"));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const install = (id: string, version: string) => {
  const dir = path.join(root, id, version);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), "{}");
  return dir;
};

describe("dev-tools", () => {
  it("prend la version la plus récente (tri numérique)", () => {
    install("abc", "6.9.0_0");
    const latest = install("abc", "6.10.1_0");
    assert.equal(findExtensionDir([root], ["abc"]), latest);
  });

  it("cherche dans plusieurs navigateurs et plusieurs IDs, renvoie undefined si absente", () => {
    const other = path.join(root, "autre");
    assert.equal(findExtensionDir([other, root], ["abc", "def"]), undefined);
    const dir = install("def", "1.0.0_0");
    assert.equal(findExtensionDir([other, root], ["abc", "def"]), dir);
  });

  it("liste les dossiers d'extensions selon la plateforme (incluant Opera)", () => {
    const win = extensionRoots(
      "win32",
      { LOCALAPPDATA: "C:\\L", APPDATA: "C:\\R" },
      "C:\\U",
    );
    assert.ok(
      win.some((p) => p.includes("Chrome") && p.endsWith("Extensions")),
    );
    assert.ok(
      win.some((p) => p.includes("Opera Stable") && p.startsWith("C:\\R")),
    );
    assert.ok(
      win.some((p) => p.includes("Opera GX Stable") && p.startsWith("C:\\R")),
    );

    const linux = extensionRoots("linux", {}, "/home/x");
    assert.ok(linux.some((p) => p.includes(".config") && p.includes("opera")));

    const mac = extensionRoots("darwin", {}, "/Users/x");
    assert.ok(
      mac.some(
        (p) =>
          p.includes("Application Support") &&
          p.includes("com.operasoftware.Opera"),
      ),
    );
  });
});
