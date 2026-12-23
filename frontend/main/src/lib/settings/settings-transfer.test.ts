/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SettingKey, Settings } from "@shared/types";

import { buildSettingsExport, parseSettingsImport } from "./settings-transfer.js";

const settings: Settings = {
  musicEnabled: false, notificationsEnabled: true, downloadLimitKbps: 0, betaEnabled: true, oldEnabled: true, rollbackBackups: true, launcherTheme: "old",
  backgroundType: "3d", language: "en", nexusApiKey: "SECRET", curseforgeApiKey: "CF_SECRET", nexusProtocolEnabled: true, settingsZoom: 1.5,
};
const KNOWN = Object.keys(settings) as SettingKey[];
const valid = (key: SettingKey, value: unknown) => (key === "settingsZoom" ? typeof value === "number" : typeof value !== "undefined");

describe("export / import des réglages", () => {
  it("n'exporte jamais la clé API et se relit à l'identique", () => {
    const text = buildSettingsExport(settings);
    assert.ok(!text.includes("SECRET"));
    assert.ok(!text.includes("CF_SECRET"));
    const { accepted, ignored } = parseSettingsImport(text, valid, KNOWN);
    assert.equal(accepted.launcherTheme, "old");
    assert.equal(accepted.nexusApiKey, undefined);
    assert.equal(accepted.curseforgeApiKey, undefined);
    assert.equal(accepted.nexusProtocolEnabled, undefined);
    assert.deepEqual(ignored, []);
  });

  it("ignore clés inconnues, secrètes et valeurs invalides", () => {
    const text = JSON.stringify({ format: "valkream-launcher-settings", version: 1, settings: { nexusApiKey: "x", curseforgeApiKey: "x", nexusProtocolEnabled: true, evil: 1, settingsZoom: "grand", musicEnabled: true } });
    const { accepted, ignored } = parseSettingsImport(text, valid, KNOWN);
    assert.deepEqual(accepted, { musicEnabled: true });
    assert.deepEqual(ignored.sort(), ["curseforgeApiKey", "evil", "nexusApiKey", "nexusProtocolEnabled", "settingsZoom"]);
  });

  it("refuse un fichier qui n'est pas un export", () => {
    assert.throws(() => parseSettingsImport("{}", valid, KNOWN), /pas un export/);
    assert.throws(() => parseSettingsImport("pas du json", valid, KNOWN), /JSON invalide/);
  });
});
