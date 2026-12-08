/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { validateReleaseConfig, validateRemoteIndex } from "../main/src/instances/remote/validate";
import { buildNewGame } from "./new-game";

describe("yarn new:game", () => {
  it("le squelette généré passe les validateurs du launcher", () => {
    const { index, latest } = buildNewGame("Mon-Jeu-v1", ["win32", "linux"]);
    assert.equal(validateRemoteIndex(index, "Mon-Jeu-v1").ok, true);
    // Seule erreur attendue : le dossier d'installation vient de la config main (`entryPaths`), à déclarer ensuite
    const errors = validateReleaseConfig(latest).errors.filter((error) => !error.includes("entryPaths"));
    assert.deepEqual(errors, []);
    assert.deepEqual(index.enabled, { win32: true, linux: true, darwin: false });
  });

  it("refuse un identifiant ou une plateforme invalide", () => {
    assert.throws(() => buildNewGame("../evil"), /identifiant invalide/);
    assert.throws(() => buildNewGame("ok", ["windows"]), /plateforme inconnue/);
  });
});
