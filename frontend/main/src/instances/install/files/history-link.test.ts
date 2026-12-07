import assert from "node:assert/strict";
import test from "node:test";

import { archivedName, historyLinks, isVersionText } from "./history-link.js";

test("liens du latest archivé", () => {
  assert.equal(archivedName("latest.beta.yml", "1.2.3"), "latest.beta.1.2.3.yml");
  assert.deepEqual(historyLinks("/games/G/stable/latest.yml", "3.0.12"), ["/games/G/stable/history/latest.3.0.12.yml", "/games/G/stable/latest.3.0.12.yml"]);
  assert.equal(isVersionText("1.2.3"), true);
  assert.equal(isVersionText("../x"), false);
});
