import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { addMinutes, fromInputValue, isoUtc, nowIso, toInputValue } from "./dates";

describe("dates", () => {
  it("UTC", () => {
    assert.equal(fromInputValue("2026-12-24T18:00", "UTC"), "2026-12-24T18:00:00Z");
    assert.equal(toInputValue("2026-12-24T18:00:00Z", "UTC"), "2026-12-24T18:00");
  });
  it("Paris : hiver UTC+1, été UTC+2", () => {
    assert.equal(fromInputValue("2026-12-24T18:00", "Europe/Paris"), "2026-12-24T17:00:00Z");
    assert.equal(fromInputValue("2026-07-01T12:00", "Europe/Paris"), "2026-07-01T10:00:00Z");
    assert.equal(toInputValue("2026-12-24T17:00:00Z", "Europe/Paris"), "2026-12-24T18:00");
  });
  it("Québec : hiver UTC-5, été UTC-4", () => {
    assert.equal(fromInputValue("2026-12-24T18:00", "America/Toronto"), "2026-12-24T23:00:00Z");
    assert.equal(fromInputValue("2026-07-01T12:00", "America/Toronto"), "2026-07-01T16:00:00Z");
  });
  it("aller-retour et saisies invalides", () => {
    for (const zone of ["UTC", "Europe/Paris", "America/Toronto", "local"] as const) assert.equal(toInputValue(fromInputValue("2026-03-29T09:30", zone), zone), "2026-03-29T09:30");
    assert.equal(fromInputValue("", "UTC"), "");
    assert.equal(fromInputValue("n'importe quoi", "Europe/Paris"), "");
    assert.equal(toInputValue("pas une date", "UTC"), "");
  });
  it("utilitaires", () => {
    assert.equal(addMinutes("2026-12-24T18:00:00Z", 90), "2026-12-24T19:30:00Z");
    assert.equal(isoUtc(0), "1970-01-01T00:00:00Z");
    assert.equal(nowIso(Date.parse("2026-12-24T18:00:45Z")), "2026-12-24T18:00:00Z");
  });
});
