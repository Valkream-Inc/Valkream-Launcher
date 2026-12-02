/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Le schéma JSON de `index.config.json` (doc/schemas) reste aligné sur le validateur et sur les fichiers réels :
 * mêmes plateformes et canaux, clés racine connues.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { RELEASE_TIERS } from "./release-options.js";
import { ENTRY_TYPES } from "./validate-entry.js";
import { VARIANT_KEYS } from "./variants.js";

const root = path.resolve(import.meta.dirname, "../../../../..");
const schema = JSON.parse(fs.readFileSync(path.join(root, "doc/schemas/index.config.schema.json"), "utf8"));

describe("schéma de index.config.json", () => {
  it("canaux et plateformes identiques à ceux du validateur", () => {
    assert.deepEqual(schema.properties.channels.propertyNames.enum, VARIANT_KEYS.channel);
    assert.deepEqual(schema.properties.enabled.propertyNames.enum, VARIANT_KEYS.platform);
  });

  it("les index du backend n'utilisent que des clés décrites par le schéma", () => {
    const games = path.join(root, "backend/public/games");
    for (const id of fs.readdirSync(games)) {
      const file = path.join(games, id, "index.config.json");
      if (!fs.existsSync(file)) continue;
      const index = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      for (const required of schema.required) assert.ok(required in index, `${id} : « ${required} » requis`);
      for (const key of Object.keys(index)) assert.ok(key in schema.properties, `${id} : clé « ${key} » absente du schéma`);
    }
  });
});

describe("schéma de latest.yml", () => {
  const latest = JSON.parse(fs.readFileSync(path.join(root, "doc/schemas/latest.schema.json"), "utf8"));

  it("types d'entrée et paliers identiques à ceux du validateur", () => {
    assert.deepEqual(latest.properties["game-base"].additionalProperties.properties.type.anyOf[0].enum, ENTRY_TYPES);
    for (const tier of RELEASE_TIERS) assert.ok(tier in latest.properties, tier);
  });

  it("maintenance : start_date décrit", () => {
    assert.ok(schema.properties.maintenance.oneOf[1].properties.start_date);
  });
});

describe("schémas JSON de doc/schemas", () => {
  const dir = path.join(root, "doc/schemas");
  const files = fs.readdirSync(dir).filter((name) => name.endsWith(".schema.json"));

  it("chaque schéma est un JSON valide avec un titre", () => {
    assert.ok(files.length >= 9, files.join(", "));
    for (const name of files) {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
      assert.ok(parsed.title || parsed.description, name);
    }
  });

  it(".vscode/settings.json relie des schémas qui existent (json.schemas et yaml.schemas)", () => {
    const text = fs.readFileSync(path.join(root, ".vscode/settings.json"), "utf8");
    const referenced = [...text.matchAll(/\.\/doc\/schemas\/([\w.-]+\.schema\.json)/g)].map((match) => match[1]);
    assert.ok(referenced.length >= files.length - 1);
    for (const name of referenced) assert.ok(files.includes(name), `${name} introuvable`);
    for (const name of files) assert.ok(referenced.includes(name), `${name} non relié dans VS Code`);
  });

  it("les fichiers réels du backend ont la forme décrite (événement, maintenance, mods, contributeurs)", () => {
    const base = path.join(root, "backend/public/games");
    const read = (...parts: string[]) => JSON.parse(fs.readFileSync(path.join(base, ...parts), "utf8"));
    const dirV3 = path.join("Valheim-Valkream-v3", "beta", "latest", "config");
    if (!fs.existsSync(path.join(base, dirV3))) return;
    const event = read(dirV3, "event.beta.config.json");
    for (const key of JSON.parse(fs.readFileSync(path.join(dir, "event.schema.json"), "utf8")).required) assert.ok(key in event, key);
    assert.ok(Array.isArray(read(dirV3, "mods.beta.config.json")));
    assert.ok(Array.isArray(read(dirV3, "contributors.beta.config.json")));
    assert.equal(typeof read(dirV3, "maintenance.beta.config.json").enabled, "boolean");
  });
});
