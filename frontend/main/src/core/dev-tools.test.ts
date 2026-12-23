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
  adaptFirefoxManifestForElectron,
  extensionRoots,
  firefoxProfileDirectories,
  firefoxProfileRoots,
  findExtensionDir,
  findFirefoxReactDevTools,
} from "./dev-tools.js";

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

  it("cherche React DevTools dans les profils Firefox Windows, Linux et macOS", () => {
    const win = firefoxProfileRoots(
      "win32",
      { APPDATA: "C:\\R" },
      "C:\\U",
    );
    assert.ok(win[0].includes("Mozilla"));
    assert.ok(win[0].endsWith("Profiles"));

    const linux = firefoxProfileRoots("linux", {}, "/home/x");
    assert.ok(linux.some((p) => p.includes(".mozilla") && p.includes("firefox")));

    const mac = firefoxProfileRoots("darwin", {}, "/Users/x");
    assert.ok(mac.some((p) => p.includes("Application Support") && p.endsWith("Profiles")));
  });

  it("lit les profils Firefox personnalisés déclarés dans profiles.ini", () => {
    const profileRoot = path.join(root, "firefox", "Profiles");
    const customProfile = path.join(root, "firefox", "custom-profile");
    const xpi = path.join(customProfile, "extensions", "@react-devtools.xpi");
    fs.mkdirSync(path.dirname(xpi), { recursive: true });
    fs.mkdirSync(profileRoot, { recursive: true });
    fs.writeFileSync(
      path.join(root, "firefox", "profiles.ini"),
      "[Profile0]\nName=custom\nIsRelative=1\nPath=custom-profile\n",
    );
    fs.writeFileSync(xpi, "xpi");

    assert.ok(firefoxProfileDirectories([profileRoot]).includes(customProfile));
    assert.deepEqual(findFirefoxReactDevTools([profileRoot]), { path: xpi, archived: true });
  });

  it("convertit le background Firefox MV3 en service worker Chromium pour Electron", () => {
    const extensionDir = path.join(root, "firefox-extension");
    fs.mkdirSync(extensionDir);
    const manifestPath = path.join(extensionDir, "manifest.json");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        manifest_version: 3,
        browser_specific_settings: { gecko: { id: "@react-devtools" } },
        background: { scripts: ["build/background.js"] },
        web_accessible_resources: [{ resources: ["panel.html"], matches: ["<all_urls>"], extension_ids: [] }],
      }),
    );

    adaptFirefoxManifestForElectron(extensionDir);

    assert.deepEqual(JSON.parse(fs.readFileSync(manifestPath, "utf8")), {
      manifest_version: 3,
      background: { service_worker: "build/background.js" },
      web_accessible_resources: [{ resources: ["panel.html"], matches: ["<all_urls>"] }],
    });
  });

  it("trouve le XPI Firefox et une extension déjà décompressée", () => {
    const profileRoot = path.join(root, "profiles");
    const xpi = path.join(profileRoot, "profile-x", "extensions", "@react-devtools.xpi");
    fs.mkdirSync(path.dirname(xpi), { recursive: true });
    fs.writeFileSync(xpi, "xpi");
    assert.deepEqual(findFirefoxReactDevTools([profileRoot]), { path: xpi, archived: true });
    fs.rmSync(xpi);

    const unpacked = path.join(profileRoot, "profile-y", "extensions", "@react-devtools");
    fs.mkdirSync(unpacked, { recursive: true });
    fs.writeFileSync(path.join(unpacked, "manifest.json"), "{}");
    assert.deepEqual(findFirefoxReactDevTools([profileRoot]), { path: unpacked, archived: false });
  });
});
