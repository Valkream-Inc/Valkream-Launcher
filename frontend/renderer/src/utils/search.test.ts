/**
 * @author Valkream Team
 * @license MIT-NC
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { foldText, searchSorted, sortByName } from "./search";

interface Mod {
  name: string;
  description?: string;
}
const fields = (mod: Mod) => [
  { text: mod.name, weight: 2 },
  { text: mod.description ?? "", weight: 0.75 },
];

describe("recherche des listes", () => {
  it("foldText : sans accents ni casse", () => assert.equal(foldText("  Éléphant "), "elephant"));

  it("tri alphabétique : casse, accents et nombres naturels", () => {
    const sorted = sortByName([{ name: "mod10" }, { name: "Épée" }, { name: "mod2" }, { name: "alpha" }], (item) => item.name);
    assert.deepEqual(sorted.map((item) => item.name), ["alpha", "Épée", "mod2", "mod10"]);
  });

  it("sans requête : liste inchangée ; avec requête : pertinence puis ordre alphabétique", () => {
    const sorted = sortByName(
      [{ name: "Better UI", description: "interface" }, { name: "Valheim Plus" }, { name: "Plus Armor", description: "plus" }],
      (item) => item.name,
    );
    assert.equal(searchSorted(sorted, "  ", fields), sorted);
    const found = searchSorted(sorted, "plus", fields).map((item) => item.name);
    assert.deepEqual(found, ["Plus Armor", "Valheim Plus"]); // début de nom avant sous-chaîne
    assert.deepEqual(searchSorted(sorted, "zzzz", fields), []);
  });

  it("plusieurs mots : tous doivent correspondre pour cumuler le score", () => {
    const list = [{ name: "Valheim Plus" }, { name: "Valheim" }];
    assert.equal(searchSorted(list, "valheim plus", fields)[0].name, "Valheim Plus");
  });
});
