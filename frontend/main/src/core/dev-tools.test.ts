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
    assert.equal(findExtensionDir([root], "abc"), latest);
  });
  it("cherche dans plusieurs navigateurs et renvoie undefined si absente", () => {
    const other = path.join(root, "autre");
    assert.equal(findExtensionDir([other, root], "abc"), undefined);
    const dir = install("abc", "1.0.0_0");
    assert.equal(findExtensionDir([other, root], "abc"), dir);
  });
  it("liste les dossiers d'extensions selon la plateforme", () => {
    const win = extensionRoots("win32", { LOCALAPPDATA: "C:\\L" }, "C:\\U");
    assert.ok(win[0].includes("Chrome") && win[0].endsWith("Extensions"));
    assert.ok(extensionRoots("linux", {}, "/home/x")[0].includes(".config"));
    assert.ok(extensionRoots("darwin", {}, "/Users/x")[0].includes("Application Support"));
  });
});
