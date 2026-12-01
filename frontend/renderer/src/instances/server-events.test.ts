/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { serverEvents } from "./server-events.js";

describe("serverEvents", () => {
  it("rien au premier chargement ni sans changement", () => {
    assert.deepEqual(serverEvents(null, { online: true, maintenance: "none" }), []);
    assert.deepEqual(serverEvents({ online: true, maintenance: "none" }, { online: true, maintenance: "none" }), []);
    assert.deepEqual(serverEvents({ online: null, maintenance: null }, { online: true, maintenance: "none" }), []);
  });

  it("serveur de retour : hors ligne → en ligne seulement", () => {
    assert.deepEqual(serverEvents({ online: false, maintenance: "none" }, { online: true, maintenance: "none" }), ["serverBack"]);
    assert.deepEqual(serverEvents({ online: true, maintenance: "none" }, { online: false, maintenance: "none" }), []);
  });

  it("maintenance terminée ou commencée (l'annonce seule ne compte pas)", () => {
    assert.deepEqual(serverEvents({ online: true, maintenance: "active" }, { online: true, maintenance: "none" }), ["maintenanceEnded"]);
    assert.deepEqual(serverEvents({ online: true, maintenance: "upcoming" }, { online: true, maintenance: "active" }), ["maintenanceStarted"]);
    assert.deepEqual(serverEvents({ online: true, maintenance: "none" }, { online: true, maintenance: "upcoming" }), []);
    assert.deepEqual(serverEvents({ online: true, maintenance: "active" }, { online: true, maintenance: "upcoming" }), []);
  });
});
