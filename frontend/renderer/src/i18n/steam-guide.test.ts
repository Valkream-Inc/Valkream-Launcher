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
    it(`${name} : clés présentes, message simple, détails repliés`, () => {
      const t = translator(dict);
      for (const issue of ["missing", "version"] as const) {
        const { main, details } = buildSteamGuide(t, { issue, depotAvailable: true, depotOnly: false, guideData: data });
        assert.match(main, /Valheim/);
        assert.match(main, /Steam Guard/);
        assert.doesNotMatch(main, /DepotDownloader|QR|build|\{\{/i);
        assert.doesNotMatch(details, /\{\{/);
        assert.ok(details.length > 0);
        // Infos de debug seulement en mode dev
        assert.doesNotMatch(details, /123/);
        assert.match(buildSteamGuide(t, { issue, depotAvailable: true, depotOnly: false, guideData: data }, true).details, /123/);
      }
      const only = buildSteamGuide(t, { issue: "missing", depotAvailable: true, depotOnly: true, guideData: data });
      assert.doesNotMatch(only.details, /Solution 2/);
      // Sans DepotDownloader, il n'y a que les solutions classiques : affichées directement
      const plain = buildSteamGuide(t, { issue: "missing", depotAvailable: false, depotOnly: false, guideData: data });
      assert.match(plain.main, /Solution 2/);
    });
  }
});
