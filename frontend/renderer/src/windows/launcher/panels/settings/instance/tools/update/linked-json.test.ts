import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { maintenancePreview, mergeModsList, notesOf, parseObject, toLocalized, withField, withLocalized, withNotes } from "./linked-json";

describe("linked-json", () => {
  it("parseObject : vide, objet, tableau / invalide", () => {
    assert.deepEqual(parseObject(""), {});
    assert.deepEqual(parseObject('{"a":1}'), { a: 1 });
    assert.equal(parseObject("[1]"), null);
    assert.equal(parseObject("{oups"), null);
  });
  it("toLocalized : une chaîne tant que l'anglais est vide", () => {
    assert.equal(toLocalized("Salut", ""), "Salut");
    assert.deepEqual(toLocalized("Salut", "Hi"), { fr: "Salut", en: "Hi" });
  });
  it("withField / withLocalized gardent les clés inconnues", () => {
    let text = '{"enabled":true,"extra":1,"description":"Maintenance"}';
    text = withLocalized(text, "description", "en", "Maintenance EN");
    text = withField(text, "end_date", "2026-12-24");
    text = withField(text, "extra", "");
    assert.deepEqual(JSON.parse(text), { enabled: true, description: { fr: "Maintenance", en: "Maintenance EN" }, end_date: "2026-12-24" });
  });
  it("notes de version : ajout classé du plus récent au plus ancien, lecture, retrait", () => {
    let text = '{"1.0.0":"Première","1.2.0":{"fr":"Deux","en":"Two"}}';
    text = withNotes(text, "1.10.0", "Dix", "");
    assert.deepEqual(Object.keys(JSON.parse(text)), ["1.10.0", "1.2.0", "1.0.0"]);
    assert.deepEqual(notesOf(text, "1.2.0"), { fr: "Deux", en: "Two" });
    assert.deepEqual(notesOf(text, "9.9.9"), { fr: "", en: "" });
    assert.deepEqual(Object.keys(JSON.parse(withNotes(text, "1.0.0", "", ""))), ["1.10.0", "1.2.0"]);
  });
  it("aperçu de maintenance : même règle que le launcher", () => {
    const now = Date.parse("2026-12-04T10:00:00Z");
    assert.equal(maintenancePreview({ enabled: false }, now), "none");
    assert.equal(maintenancePreview({ enabled: true, start_date: "2026-12-05T00:00:00Z" }, now), "upcoming");
    assert.equal(maintenancePreview({ enabled: true, start_date: "2026-12-01T00:00:00Z" }, now), "active");
    assert.equal(maintenancePreview({ enabled: true }, now), "active");
  });
});

import { contributorsOf, contributorsToJson } from "./linked-json";

describe("contributeurs", () => {
  it("lecture / écriture, champs vides omis", () => {
    const list = contributorsOf('[{"name":"Ana","role":{"fr":"Dev","en":"Dev EN"},"link":"https://x"},{"name":"Bob","role":"Admin"}]')!;
    assert.deepEqual(list[0], { name: "Ana", avatar: "", link: "https://x", roleFr: "Dev", roleEn: "Dev EN" });
    assert.equal(list[1].roleFr, "Admin");
    const out = JSON.parse(contributorsToJson([{ name: "Ana", avatar: "", link: "", roleFr: "", roleEn: "" }]));
    assert.deepEqual(out, [{ name: "Ana" }]);
    assert.deepEqual(contributorsOf(""), []);
    assert.equal(contributorsOf("{}"), null);
    assert.equal(contributorsOf("nope"), null);
  });
  it("mergeModsList : retire, remplace en place, ajoute à la fin, garde les autres", () => {
    const existing = JSON.stringify([{ id: "A-a", name: "a" }, { id: "B-b", name: "b" }, { name: "sans id" }, { id: "C-c", name: "c" }]);
    const out = JSON.parse(mergeModsList(existing, [{ id: "B-b", name: "b2" }, { id: "D-d", name: "d" }], ["C-c"])!);
    assert.deepEqual(out.map((m: { name: string }) => m.name), ["a", "b2", "sans id", "d"]);
    assert.equal(mergeModsList("{}", []), null);
    assert.equal(JSON.parse(mergeModsList("", [{ id: "X-x", name: "x" }])!).length, 1);
  });
});
