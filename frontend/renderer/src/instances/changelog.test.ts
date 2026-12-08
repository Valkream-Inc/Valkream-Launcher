/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { changelogSource, isChangelogLink, versionsNewestFirst } from "./changelog.js";

describe("changelog", () => {
  it("distingue lien et markdown", () => {
    assert.equal(isChangelogLink("https://x.fr/CHANGELOG.md"), true);
    assert.equal(isChangelogLink(" /games/v/CHANGELOG.md "), true);
    assert.equal(isChangelogLink("//evil.com/x"), false);
    assert.equal(isChangelogLink("- voir https://x.fr"), false);
    assert.equal(isChangelogLink("## 1.0\nhttps://x.fr"), false);
  });

  it("choisit la langue (repli fr puis en) et renvoie null si vide", () => {
    assert.deepEqual(changelogSource({ fr: "Nouveau", en: "New" }, "en"), { kind: "markdown", markdown: "New" });
    assert.deepEqual(changelogSource({ en: "New" }, "fr"), { kind: "markdown", markdown: "New" });
    assert.deepEqual(changelogSource("/a/b.md", "fr"), { kind: "link", link: "/a/b.md" });
    assert.equal(changelogSource(undefined, "fr"), null);
    assert.equal(changelogSource("  ", "fr"), null);
  });

  it("trie les versions numériquement, la plus récente d'abord", () => {
    assert.deepEqual(versionsNewestFirst({ "1.2.0": 1, "1.10.0": 1, "0.9.9": 1, "2.0.0": 1 }), ["2.0.0", "1.10.0", "1.2.0", "0.9.9"]);
  });
});
