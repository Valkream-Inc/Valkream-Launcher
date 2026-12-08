/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { COMMIT_JOURNAL_SUFFIX, commitStaged, resumeInterruptedCommits, stageFile } from "./staging.js";

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "staging-"));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

describe("commitStaged", () => {
  it("bascule les fichiers (sous-dossiers compris), écrase l'existant, garde le reste", () => {
    const stage = path.join(root, "stage");
    const dest = path.join(root, "game");
    write(path.join(stage, "bin/game.exe"), "v2");
    write(path.join(stage, "data/new.txt"), "n");
    write(path.join(dest, "bin/game.exe"), "v1");
    write(path.join(dest, "saves/me.sav"), "save");

    const seen: string[] = [];
    commitStaged(stage, dest, (relative) => seen.push(relative));

    assert.equal(fs.readFileSync(path.join(dest, "bin/game.exe"), "utf8"), "v2");
    assert.equal(fs.readFileSync(path.join(dest, "data/new.txt"), "utf8"), "n");
    assert.equal(fs.readFileSync(path.join(dest, "saves/me.sav"), "utf8"), "save");
    assert.equal(fs.existsSync(stage), false);
    assert.deepEqual(seen.sort(), ["bin/game.exe", "data/new.txt"]);
  });

  it("dossier de préparation absent : sans effet", () => {
    commitStaged(path.join(root, "nope"), path.join(root, "game"));
    assert.equal(fs.existsSync(path.join(root, "game")), false);
  });

  it("un fichier remplace un dossier de même nom", () => {
    const stage = path.join(root, "stage");
    const dest = path.join(root, "game");
    write(path.join(stage, "x"), "fichier");
    write(path.join(dest, "x/inner.txt"), "dossier");
    commitStaged(stage, dest);
    assert.equal(fs.readFileSync(path.join(dest, "x"), "utf8"), "fichier");
  });
});

describe("stageFile", () => {
  it("déplace un fichier prêt dans la préparation", () => {
    const source = path.join(root, "a.part");
    write(source, "ok");
    stageFile(source, path.join(root, "stage"), "dir/a.txt");
    assert.equal(fs.readFileSync(path.join(root, "stage/dir/a.txt"), "utf8"), "ok");
    assert.equal(fs.existsSync(source), false);
  });
});

describe("resumeInterruptedCommits", () => {
  it("termine une bascule coupée à mi-chemin puis supprime le journal", () => {
    const temp = path.join(root, ".tmp");
    const stage = path.join(temp, "mods.stage");
    const dest = path.join(root, "game");
    write(path.join(stage, "b.txt"), "b2"); // a.txt était déjà basculé avant la coupure
    write(path.join(dest, "a.txt"), "a2");
    write(path.join(dest, "b.txt"), "b1");
    fs.writeFileSync(`${stage}${COMMIT_JOURNAL_SUFFIX}`, JSON.stringify({ destDir: dest }));

    assert.deepEqual(resumeInterruptedCommits(temp), [dest]);
    assert.equal(fs.readFileSync(path.join(dest, "b.txt"), "utf8"), "b2");
    assert.equal(fs.readFileSync(path.join(dest, "a.txt"), "utf8"), "a2");
    assert.deepEqual(fs.readdirSync(temp), []);
  });

  it("ignore un journal corrompu ou sans dossier de préparation", () => {
    const temp = path.join(root, ".tmp");
    fs.mkdirSync(temp, { recursive: true });
    fs.writeFileSync(path.join(temp, `x.stage${COMMIT_JOURNAL_SUFFIX}`), "{pas du json");
    fs.writeFileSync(path.join(temp, `y.stage${COMMIT_JOURNAL_SUFFIX}`), JSON.stringify({ destDir: root }));
    assert.deepEqual(resumeInterruptedCommits(temp), []);
    assert.deepEqual(fs.readdirSync(temp), []);
  });

  it("n'écrit plus de journal une fois la bascule terminée", () => {
    const stage = path.join(root, ".tmp/e.stage");
    write(path.join(stage, "f.txt"), "1");
    commitStaged(stage, path.join(root, "game"));
    assert.deepEqual(fs.readdirSync(path.join(root, ".tmp")), []);
  });
});
