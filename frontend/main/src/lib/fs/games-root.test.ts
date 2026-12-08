/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  cleanupInterruptedMove,
  confirmGamesRoot,
  freeSpaceBytes,
  getMoveProgress,
  isMovingGamesRoot,
  moveGamesRoot,
  needsGamesRootChoice,
  readGamesRoot,
  writeGamesRoot,
} from "./games-root.js";
import { applyLauncherVersion, compareVersions, removeLegacyDirs } from "../settings/launcher-version.js";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "root-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const seed = (root: string) => {
  fs.mkdirSync(path.join(root, "instances", "g", "stable", "game"), { recursive: true });
  fs.writeFileSync(path.join(root, "instances", "g", "stable", "game", "a.txt"), "A");
  fs.writeFileSync(path.join(root, "instances", "g", "stable", "instance.settings.json"), "{}");
};

describe("déplacement du dossier des jeux", () => {
  it("déplace les installations, enregistre le nouveau dossier, supprime l'ancien", async () => {
    const from = path.join(dir, "old");
    const to = path.join(dir, "new");
    const configFile = path.join(dir, "cfg", "paths.json");
    seed(from);
    await moveGamesRoot({ fromRoot: from, toRoot: to, configFile });
    assert.equal(fs.readFileSync(path.join(to, "instances", "g", "stable", "game", "a.txt"), "utf8"), "A");
    assert.equal(fs.existsSync(path.join(from, "instances")), false);
    assert.equal(readGamesRoot(configFile), to);
  });

  it("état de déplacement : actif pendant l'opération (lancement interdit), puis libéré, même après un échec", async () => {
    const from = path.join(dir, "old");
    seed(from);
    const states: boolean[] = [];
    const configFile = path.join(dir, "cfg", "paths.json");
    const pending = moveGamesRoot({ fromRoot: from, toRoot: path.join(dir, "new"), configFile, onProgress: (progress) => states.push(progress.active) });
    assert.equal(isMovingGamesRoot(), true);
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: path.join(dir, "autre"), configFile }), /déplacement|moved/i);
    await pending;
    assert.equal(isMovingGamesRoot(), false);
    assert.equal(states[0], true);
    assert.equal(states.at(-1), false);
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: from, configFile }));
    assert.deepEqual(getMoveProgress(), { active: false, done: 0, total: 0 });
  });

  it("refuse un dossier non vide : rien ne change", async () => {
    const from = path.join(dir, "old");
    const to = path.join(dir, "new");
    seed(from);
    fs.mkdirSync(path.join(to, "instances"), { recursive: true });
    fs.writeFileSync(path.join(to, "instances", "x"), "x");
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: to, configFile: path.join(dir, "p.json") }), /pas vide/);
    assert.ok(fs.existsSync(path.join(from, "instances", "g")));
    assert.equal(readGamesRoot(path.join(dir, "p.json")), undefined);
  });

  it("destination déjà remplie et rien à déplacer : on l'adopte (config seule)", async () => {
    const from = path.join(dir, "old");
    const to = path.join(dir, "new");
    const configFile = path.join(dir, "paths.json");
    seed(to);
    fs.mkdirSync(from, { recursive: true });
    await moveGamesRoot({ fromRoot: from, toRoot: to, configFile });
    assert.equal(readGamesRoot(configFile), to);
    assert.equal(fs.existsSync(path.join(to, "instances", "g", "stable", "game", "a.txt")), true);
  });

  it("progression en octets et ancien dossier supprimé après le déplacement", async () => {
    const from = path.join(dir, "old");
    const to = path.join(dir, "new");
    seed(from);
    fs.writeFileSync(path.join(from, "instances", "g", "stable", "game", "big.bin"), Buffer.alloc(5000));
    const seen: number[] = [];
    await moveGamesRoot({ fromRoot: from, toRoot: to, configFile: path.join(dir, "p.json"), onProgress: (p) => seen.push(p.done) });
    assert.ok(fs.existsSync(path.join(to, "instances", "g", "stable", "game", "big.bin")));
    assert.equal(fs.existsSync(from), false, "l'ancien dossier (vide) est supprimé");
    assert.ok(seen.every((value, index) => index === 0 || value >= seen[index - 1]));
  });

  it("l'ancien dossier est conservé s'il contient autre chose que les jeux", async () => {
    const from = path.join(dir, "old");
    const to = path.join(dir, "new");
    seed(from);
    fs.writeFileSync(path.join(from, "settings.json"), "{}");
    await moveGamesRoot({ fromRoot: from, toRoot: to, configFile: path.join(dir, "p.json") });
    assert.equal(fs.existsSync(path.join(from, "instances")), false);
    assert.equal(fs.existsSync(path.join(from, "settings.json")), true);
  });

  it("refuse dossier imbriqué, identique, relatif ou installation en cours", async () => {
    const from = path.join(dir, "old");
    seed(from);
    const configFile = path.join(dir, "p.json");
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: path.join(from, "sub"), configFile }), /intérieur/);
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: from, configFile }), /identique/);
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: "relatif", configFile }), /absolu/);
    await assert.rejects(moveGamesRoot({ fromRoot: from, toRoot: path.join(dir, "n"), configFile, isBusy: () => true }), /en cours/);
    assert.ok(fs.existsSync(path.join(from, "instances", "g")));
  });

  it("aucun jeu installé : seule la configuration change", async () => {
    const configFile = path.join(dir, "p.json");
    await moveGamesRoot({ fromRoot: path.join(dir, "old"), toRoot: path.join(dir, "new"), configFile });
    assert.equal(readGamesRoot(configFile), path.join(dir, "new"));
  });

  it("restes d'un déplacement interrompu nettoyés", () => {
    fs.mkdirSync(path.join(dir, "instances.moving"), { recursive: true });
    cleanupInterruptedMove(dir);
    assert.equal(fs.existsSync(path.join(dir, "instances.moving")), false);
  });
});

describe("version du launcher", () => {
  it("compare les versions", () => {
    assert.equal(compareVersions(undefined, "2.0.0"), "first-run");
    assert.equal(compareVersions("2.0.0", "2.0.0"), "same");
    assert.equal(compareVersions("2.0.0", "2.3.1"), "minor");
    assert.equal(compareVersions("2.9.0", "3.0.0"), "major");
  });

  it("majeure : installations supprimées, réglages conservés ; mineure : rien", () => {
    const instances = path.join(dir, "instances");
    seed(dir);
    const versionFile = path.join(dir, "launcher-version.json");
    assert.equal(applyLauncherVersion({ versionFile, instancesDir: instances, current: "2.0.0" }).change, "first-run");
    assert.equal(applyLauncherVersion({ versionFile, instancesDir: instances, current: "2.1.0" }).change, "minor");
    assert.ok(fs.existsSync(path.join(instances, "g", "stable", "game", "a.txt")));

    const result = applyLauncherVersion({ versionFile, instancesDir: instances, current: "3.0.0" });
    assert.equal(result.change, "major");
    assert.equal(result.cleaned.length, 1);
    assert.equal(fs.existsSync(path.join(instances, "g", "stable", "game")), false);
    assert.ok(fs.existsSync(path.join(instances, "g", "stable", "instance.settings.json")));
    assert.equal(applyLauncherVersion({ versionFile, instancesDir: instances, current: "3.0.0" }).change, "same");
  });
});

describe("choix du dossier au premier lancement", () => {
  it("demandé tant que rien n'est validé et qu'aucun jeu n'est installé", () => {
    const file = path.join(dir, "paths.json");
    const root = path.join(dir, "data");
    assert.equal(needsGamesRootChoice(file, root), true);
  });

  it("plus demandé après validation (dossier gardé) ou choix explicite, y compris après un retour au défaut", () => {
    const root = path.join(dir, "data");
    const kept = path.join(dir, "kept.json");
    confirmGamesRoot(kept);
    assert.equal(needsGamesRootChoice(kept, root), false);
    assert.equal(readGamesRoot(kept), undefined);

    const chosen = path.join(dir, "chosen.json");
    writeGamesRoot(chosen, path.join(dir, "ailleurs"));
    assert.equal(needsGamesRootChoice(chosen, root), false);
    assert.equal(readGamesRoot(chosen), path.join(dir, "ailleurs"));

    writeGamesRoot(chosen, undefined);
    assert.equal(needsGamesRootChoice(chosen, root), false);
    assert.equal(readGamesRoot(chosen), undefined);
  });

  it("valider garde le dossier déjà choisi", () => {
    const file = path.join(dir, "paths.json");
    fs.writeFileSync(file, JSON.stringify({ gamesRoot: path.join(dir, "x") }));
    confirmGamesRoot(file);
    assert.equal(readGamesRoot(file), path.join(dir, "x"));
  });

  it("installation existante reprise telle quelle : pas de question", () => {
    const root = path.join(dir, "data");
    seed(root);
    assert.equal(needsGamesRootChoice(path.join(dir, "paths.json"), root), false);
  });

  it("fichier de config illisible : on demande (et rien ne plante)", () => {
    const file = path.join(dir, "paths.json");
    fs.writeFileSync(file, "{pas du json");
    assert.equal(needsGamesRootChoice(file, path.join(dir, "data")), true);
    assert.equal(readGamesRoot(file), undefined);
  });

  it("espace libre d'un dossier qui n'existe pas encore : celui du volume parent", () => {
    const free = freeSpaceBytes(path.join(dir, "n", "existe", "pas"));
    assert.ok(typeof free === "number" && free > 0);
  });
});

describe("ancien dossier game du launcher v2", () => {
  it("supprime <données>/game (et pas instances/), sans erreur s'il n'existe pas", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "legacy-"));
    try {
      fs.mkdirSync(path.join(base, "game", "BepInEx"), { recursive: true });
      fs.writeFileSync(path.join(base, "game", "valheim.exe"), "x");
      fs.mkdirSync(path.join(base, "instances", "g", "stable", "game"), { recursive: true });
      assert.deepEqual(await removeLegacyDirs([base, base]), [path.join(base, "game")]);
      assert.equal(fs.existsSync(path.join(base, "game")), false);
      assert.equal(fs.existsSync(path.join(base, "instances", "g", "stable", "game")), true);
      assert.deepEqual(await removeLegacyDirs([base]), []);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
