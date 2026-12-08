/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Maintenance } from "@shared/types";

import { maintenanceStatus } from "./maintenance.js";

const now = Date.parse("2026-12-01T12:00:00Z");
const base: Maintenance = { enabled: true, description: "x", end_date: "2026-12-01T18:00:00Z" };

describe("maintenanceStatus", () => {
  it("désactivée ou absente : aucune", () => {
    assert.equal(maintenanceStatus(false, now), "none");
    assert.equal(maintenanceStatus(undefined, now), "none");
    assert.equal(maintenanceStatus({ ...base, enabled: false, start_date: "2026-12-01T10:00:00Z" }, now), "none");
  });

  it("sans date de début : en cours (comportement historique)", () => {
    assert.equal(maintenanceStatus(base, now), "active");
  });

  it("début dans le futur : annoncée ; début passé : en cours", () => {
    assert.equal(maintenanceStatus({ ...base, start_date: "2026-12-01T14:00:00Z" }, now), "upcoming");
    assert.equal(maintenanceStatus({ ...base, start_date: "2026-12-01T11:00:00Z" }, now), "active");
  });

  it("la fin prévue dépassée ne termine pas la maintenance (seul `enabled` le fait)", () => {
    assert.equal(maintenanceStatus({ ...base, end_date: "2026-12-01T09:00:00Z" }, now), "active");
  });

  it("date de début illisible : en cours", () => {
    assert.equal(maintenanceStatus({ ...base, start_date: "bientôt" }, now), "active");
  });
});
