/**
 * @author Valkream Team
 * @license MIT-NC
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import fr from "./fr";
import en from "./en";
import { buildSteamGuide } from "./steam-guide";

const translator = (dict: unknown) => (key: string, vars: Record<string, unknown> = {}): string => {
  let node: unknown = dict;
  for (const part of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
  assert.equal(typeof node, "string", `clé manquante : ${key}`);
  return (node as string).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ""));
};

describe("mode d'emploi Steam (clés de traduction)", () => {
  const data = { entry: "Valheim", appId: 892970, branch: "public-test", expectedBuild: 123, installedBuild: "99", files: ["a", "b"] };
  for (const [name, dict] of [["fr", fr], ["en", en]] as const) {
    it(`${name} : toutes les clés existent et les variables sont remplies`, () => {
      const t = translator(dict);
      for (const issue of ["missing", "version"] as const) {
        const { main, others } = buildSteamGuide(t, { issue, depotAvailable: true, depotOnly: false, guideData: data });
        assert.match(main, /Valheim/);
        assert.match(main, /Steam Guard/); // la recommandation annonce d'emblée le prérequis
        assert.doesNotMatch(main + others, /\{\{/);
        assert.doesNotMatch(main, /Solution 2|Solution 2/); // les autres solutions sont repliées
        assert.ok(others.length > 0);
      }
      const only = buildSteamGuide(t, { issue: "missing", depotAvailable: true, depotOnly: true, guideData: data });
      assert.match(only.main, /123/);
      assert.equal(only.others, "");
      // Sans DepotDownloader, il n'y a que les solutions classiques : affichées directement
      const plain = buildSteamGuide(t, { issue: "missing", depotAvailable: false, depotOnly: false, guideData: data });
      assert.match(plain.main, /Solution 2|Solution 2/);
      assert.equal(plain.others, "");
    });
  }
});
