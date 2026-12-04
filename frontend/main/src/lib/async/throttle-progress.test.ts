import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { throttleProgress } from "./throttle-progress.js";

describe("throttleProgress", () => {
  it("passe le premier, regroupe les suivants, laisse passer un changement de clé, flush envoie le dernier", () => {
    let time = 0;
    const got: string[] = [];
    const throttle = throttleProgress<{ k: string; n: number }>((event) => got.push(`${event.k}${event.n}`), (event) => event.k, 200, () => time);
    throttle.push({ k: "a", n: 1 });
    time = 50;
    throttle.push({ k: "a", n: 2 });
    time = 100;
    throttle.push({ k: "a", n: 3 });
    assert.deepEqual(got, ["a1"]);
    time = 120;
    throttle.push({ k: "b", n: 1 }); // changement d'étape : immédiat
    assert.deepEqual(got, ["a1", "b1"]);
    time = 130;
    throttle.push({ k: "b", n: 2 });
    throttle.flush();
    assert.deepEqual(got, ["a1", "b1", "b2"]);
    throttle.flush(); // rien en attente
    assert.equal(got.length, 3);
  });
  it("envoie le dernier événement après l'intervalle", async () => {
    const got: number[] = [];
    const throttle = throttleProgress<number>((event) => got.push(event), () => "k", 30);
    throttle.push(1);
    throttle.push(2);
    throttle.push(3);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.deepEqual(got, [1, 3]);
  });
});
