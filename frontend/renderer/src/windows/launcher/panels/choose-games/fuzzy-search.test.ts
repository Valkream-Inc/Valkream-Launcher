/**
 * @author Valkream Team
 * @license MIT-NC
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fuzzyMatch, normalize } from "./fuzzy-search";

describe("recherche floue des jeux", () => {
  it("normalise : minuscules, sans accents ni espaces", () => {
    assert.equal(normalize("Valhéim  Valkream-v3"), "valheimvalkreamv3");
  });

  it("sous-chaîne exacte : distance 0 et position", () => {
    assert.deepEqual(fuzzyMatch("heim", "valheim"), { distance: 0, position: 3 });
  });

  it("faute de frappe tolérée, sous-séquence classée après", () => {
    const typo = fuzzyMatch("valhim", "valheim");
    const subsequence = fuzzyMatch("vhm", "valheim");
    assert.ok(typo && subsequence && typo.distance < subsequence.distance);
  });

  it("aucun rapport : pas de résultat", () => {
    assert.equal(fuzzyMatch("zzz", "valheim"), null);
  });
});
