/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Contrat IPC vérifié statiquement (sans Electron) : chaque canal appelé par un preload a son
 * handler dans le main, chaque `send` a son `on`, chaque poussée du main a son écouteur, et
 * chaque méthode déclarée dans `ElectronAPI` est implémentée par le preload.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const MAIN = path.resolve(import.meta.dirname, "..", "..");
const SHARED = path.resolve(MAIN, "..", "shared", "types");

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const file = path.join(dir, item.name);
    return item.isDirectory() ? walk(file) : [file];
  });

const mainSources = walk(MAIN)
  .filter((file) => /\.(ts|cts)$/.test(file) && !file.endsWith(".test.ts") && !file.endsWith(".d.ts"))
  .map((file) => ({ file, text: fs.readFileSync(file, "utf8") }));
const preloads = mainSources.filter((source) => source.file.endsWith("Preload.cts"));
const preloadText = preloads.map((source) => source.text).join("\n");
const mainText = mainSources.filter((source) => !source.file.endsWith(".cts")).map((source) => source.text).join("\n");

const channels = (text: string, pattern: RegExp): Set<string> => new Set([...text.matchAll(pattern)].map((match) => match[1]));

describe("contrat IPC", () => {
  it("trouve les preloads et des canaux (garde-fou du test lui-même)", () => {
    assert.ok(preloads.length >= 2);
    assert.ok(channels(preloadText, /ipcRenderer\.invoke\(\s*"([^"]+)"/g).size > 20);
  });

  it("chaque invoke d'un preload a un ipcMain.handle", () => {
    const handled = channels(mainText, /ipcMain\.handle\(\s*"([^"]+)"/g);
    const missing = [...channels(preloadText, /ipcRenderer\.invoke\(\s*"([^"]+)"/g)].filter((name) => !handled.has(name));
    assert.deepEqual(missing, []);
  });

  it("chaque send d'un preload a un ipcMain.on", () => {
    const listened = channels(mainText, /ipcMain\.on\(\s*"([^"]+)"/g);
    const missing = [...channels(preloadText, /ipcRenderer\.send\(\s*"([^"]+)"/g)].filter((name) => !listened.has(name));
    assert.deepEqual(missing, []);
  });

  it("chaque poussée du main (webContents.send) a un ipcRenderer.on dans un preload", () => {
    const listened = channels(preloadText, /ipcRenderer\.on\(\s*"([^"]+)"/g);
    const missing = [...channels(mainText, /webContents\.send\(\s*"([^"]+)"/g)].filter((name) => !listened.has(name));
    assert.deepEqual(missing, []);
  });

  it("chaque méthode d'ElectronAPI est implémentée par le preload principal", () => {
    const declaration = fs.readFileSync(path.join(SHARED, "ipc.d.ts"), "utf8");
    const body = /export interface ElectronAPI \{([\s\S]*?)\n\}/.exec(declaration)?.[1] ?? "";
    const methods = [...body.matchAll(/^ {2}(\w+)\(/gm)].map((match) => match[1]);
    assert.ok(methods.length > 30);
    const main = preloads.find((source) => source.file.endsWith("mainPreload.cts"))?.text ?? "";
    const missing = methods.filter((name) => !new RegExp(`\\b${name}\\s*:`).test(main));
    assert.deepEqual(missing, []);
  });
});
