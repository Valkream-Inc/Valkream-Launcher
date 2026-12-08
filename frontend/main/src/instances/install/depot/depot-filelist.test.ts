/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { buildDepotArgs } from "./depot-download.js";
import { depotFileListPath, listedFiles, readDepotFileList, writeDepotFileList } from "./depot-filelist.js";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "depot-list-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("liste de fichiers DepotDownloader (mise à jour par différence)", () => {
  it("écrit la liste (séparateur /) quand peu de fichiers changent", () => {
    writeDepotFileList(dir, ["data\\a.dat", "mod.cfg"], 10);
    assert.deepEqual(listedFiles(dir), ["data/a.dat", "mod.cfg"]);
    assert.equal(readDepotFileList(dir), depotFileListPath(dir));
  });

  it("pas de liste pour une installation complète ou presque : téléchargement complet", () => {
    writeDepotFileList(dir, ["a"], 10);
    writeDepotFileList(dir, Array.from({ length: 10 }, (_, i) => `f${i}`), 10);
    assert.equal(readDepotFileList(dir), undefined);
    writeDepotFileList(dir, [], 10);
    assert.equal(readDepotFileList(dir), undefined);
  });

  it("un nom de fichier qui ressemblerait à un motif regex annule la liste", () => {
    writeDepotFileList(dir, ["a"], 10);
    writeDepotFileList(dir, ["regex:.*"], 10);
    assert.equal(readDepotFileList(dir), undefined);
  });

  it("-filelist n'est passé qu'avec une liste", () => {
    const base = ["-app", "1", "-depot", "2", "-manifest", "3"];
    const withList = buildDepotArgs(1, { id: 2, manifest: "3" }, "/out", undefined, undefined, "/x/filelist.txt");
    assert.deepEqual(withList.slice(base.length, base.length + 2), ["-dir", "/out"]);
    assert.ok(withList.join(" ").includes("-filelist /x/filelist.txt"));
    assert.ok(!buildDepotArgs(1, { id: 2, manifest: "3" }, "/out").includes("-filelist"));
  });
});
