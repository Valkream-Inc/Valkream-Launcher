/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalizedError } from "../errors/localized-error.js";
import { assertDiskSpace, asDiskFullError, DISK_MARGIN_BYTES } from "./disk-space.js";

const GB = 1024 ** 3;

describe("espace disque", () => {
  it("refuse quand le besoin + la marge dépasse l'espace libre", () => {
    assert.throws(
      () => assertDiskSpace(20 * GB, 25 * GB, "game"),
      (error) => error instanceof LocalizedError && error.key === "err.diskSpaceFor" && error.vars?.name === "game",
    );
    assert.throws(() => assertDiskSpace(10 * GB + DISK_MARGIN_BYTES - 1, 10 * GB, "game"));
  });

  it("accepte quand ça tient, ou quand l'espace libre est inconnu", () => {
    assert.doesNotThrow(() => assertDiskSpace(40 * GB, 25 * GB, "game"));
    assert.doesNotThrow(() => assertDiskSpace(undefined, 25 * GB, "game"));
    assert.doesNotThrow(() => assertDiskSpace(0, 0, "game"));
  });

  it("traduit ENOSPC et laisse les autres erreurs", () => {
    const full = Object.assign(new Error("write"), { code: "ENOSPC" });
    const mapped = asDiskFullError(full);
    assert.ok(mapped instanceof LocalizedError && mapped.key === "err.diskFull");
    const other = new Error("autre");
    assert.equal(asDiskFullError(other), other);
  });
});
