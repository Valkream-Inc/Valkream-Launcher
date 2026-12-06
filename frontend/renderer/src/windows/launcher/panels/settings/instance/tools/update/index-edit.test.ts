import assert from "node:assert/strict";
import test from "node:test";

import { addChannel, createIndexValue, splitByChannel, writeIndexValue } from "./index-edit";

const parse = (text: string | null) => JSON.parse(text as string) as Record<string, unknown>;

test("valeur simple remplacée", () => {
  assert.deepEqual(parse(writeIndexValue('{"changelog":{"a":1}}', "changelog", "stable", '{"b":2}')).changelog, { b: 2 });
});
test("table par canal : seul le canal change, ou est créé", () => {
  const index = '{"mods":{"stable":[1],"beta":[2]}}';
  assert.deepEqual(parse(writeIndexValue(index, "mods", "beta", "[3]")).mods, { stable: [1], beta: [3] });
  assert.deepEqual(parse(writeIndexValue(index, "mods", "alpha", "[4]")).mods, { stable: [1], beta: [2], alpha: [4] });
  assert.deepEqual(parse(writeIndexValue('{"mods":{"default":[1]}}', "mods", "beta", "[2]")).mods, { default: [2] });
});
test("table par plateforme refusée, JSON invalide refusé", () => {
  assert.equal(writeIndexValue('{"mods":{"win32":[1]}}', "mods", "stable", "[]"), null);
  assert.equal(writeIndexValue("{", "mods", "stable", "[]"), null);
});
test("canal ajouté une fois", () => {
  const next = addChannel('{"channels":{"stable":"/a"}}', "beta", "/b");
  assert.deepEqual(parse(next).channels, { stable: "/a", beta: "/b" });
  assert.equal(addChannel(next as string, "beta", "/c"), null);
});
test("découpage par canal et création", () => {
  assert.deepEqual(parse(splitByChannel('{"event":{"x":1}}', "event", "beta")).event, { default: { x: 1 }, beta: { x: 1 } });
  assert.equal(splitByChannel('{"event":{"stable":1}}', "event", "beta"), null);
  assert.deepEqual(parse(createIndexValue("{}", "mods", "[]")).mods, []);
  assert.equal(createIndexValue('{"mods":[]}', "mods", "[]"), null);
});
