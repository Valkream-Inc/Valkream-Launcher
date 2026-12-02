/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Le renderer a une copie du formateur de tailles du main : les deux doivent donner exactement le même texte.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatSize as fromMain } from "../main/src/lib/format/format-size.js";
import { formatSize as fromRenderer } from "../renderer/src/i18n/format-size.js";

describe("parité formatSize main / renderer", () => {
  it("même résultat sur une large plage de valeurs, dans les deux langues", () => {
    const values = [0, 1, 999, 1023, 1024, 1536, 1024 ** 2 - 1, 5 * 1024 ** 2, 123.4 * 1024 ** 2, 1024 ** 3, 1.5 * 1024 ** 3, 2048 * 1024 ** 4, -3, Number.NaN];
    for (const lang of ["fr", "en"] as const)
      for (const value of values) assert.equal(fromRenderer(value, lang), fromMain(value, lang), `${lang} ${value}`);
  });
});
