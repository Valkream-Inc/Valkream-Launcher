/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  buildGltfOptimizeArgs,
  glbBudgetScore,
  optimizeAssets,
  shouldOptimizeGlb,
  videoAttempts,
} from "./optimize-assets.js";
import { ASSET_BUDGETS, type GlbMetrics } from "./check-assets.js";

let tempDir: string;
let assetsDir: string;

const argumentValue = (args: string[], option: string): string | undefined =>
  args[args.indexOf(option) + 1];

const png = (): Buffer => {
  const data = Buffer.alloc(45);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.writeUInt32BE(13, 8);
  data.write("IHDR", 12, "ascii");
  data.writeUInt32BE(32, 16);
  data.writeUInt32BE(32, 20);
  data[24] = 8;
  data[25] = 6;
  data.writeUInt32BE(0, 33);
  data.write("IEND", 37, "ascii");
  data.writeUInt32BE(0, 41);
  return data;
};

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "optimize-assets-"));
  assetsDir = path.join(tempDir, "assets");
  fs.mkdirSync(assetsDir);
});
afterEach(() => fs.rmSync(tempDir, { recursive: true, force: true }));

describe("optimize-assets", () => {
  it("optimizes oversized GLBs and simplifies only when vertex budget is exceeded", () => {
    const metrics: GlbMetrics = { vertices: ASSET_BUDGETS.vertexMax + 1, textures: [] };
    const args = buildGltfOptimizeArgs("source.glb", "optimized.glb", metrics.vertices);
    assert.equal(shouldOptimizeGlb(ASSET_BUDGETS.glbMaxBytes + 1, metrics), true);
    assert.equal(argumentValue(args, "--simplify"), "true");
    assert.equal(argumentValue(args, "--compress"), "quantize");
    assert.equal(argumentValue(args, "--texture-compress"), "webp");
    assert.equal(argumentValue(buildGltfOptimizeArgs("source.glb", "optimized.glb", 1, ASSET_BUDGETS, 1024), "--texture-size"), "1024");

    const belowBudget = buildGltfOptimizeArgs("source.glb", "optimized.glb", ASSET_BUDGETS.vertexMax);
    assert.equal(argumentValue(belowBudget, "--simplify"), "false");
    assert.ok(glbBudgetScore(1, { vertices: 1, textures: [] }) < 1);
  });

  it("optimizes texture dimensions and chooses bounded transcode profiles", () => {
    assert.equal(
      shouldOptimizeGlb(1, {
        vertices: 1,
        textures: [{ bytes: 1, dimensions: { width: 4096, height: 4096 } }],
      }),
      true,
    );
    assert.ok(videoAttempts(".mp4").some((attempt) => attempt.maxHeight));
    assert.ok(videoAttempts(".webm").every((attempt) => attempt.crf >= 30));
    assert.ok(videoAttempts(".mp4", ASSET_BUDGETS.videoMaxBytes * 3).some((attempt) => attempt.maxHeight === 720));
  });

  it("writes a separate complete copy and leaves source assets unchanged", async () => {
    const image = png();
    const imagePath = path.join(assetsDir, "images", "logo.png");
    fs.mkdirSync(path.dirname(imagePath), { recursive: true });
    fs.writeFileSync(imagePath, image);
    fs.writeFileSync(path.join(assetsDir, "credits.mp3"), "audio");
    const outputDir = path.join(tempDir, "assets-optimized");

    await optimizeAssets(assetsDir, outputDir);

    assert.deepEqual(fs.readFileSync(imagePath), image);
    assert.deepEqual(fs.readFileSync(path.join(outputDir, "images", "logo.png")), image);
    assert.equal(fs.readFileSync(path.join(outputDir, "credits.mp3"), "utf8"), "audio");
  });
});
