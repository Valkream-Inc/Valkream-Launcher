/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { checkAssets, type AssetBudgets } from "./check-assets.js";

let assetsDir: string;

const write = (file: string, data: Buffer): void => {
  const target = path.join(assetsDir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
};

const png = (width: number, height: number): Buffer => {
  const data = Buffer.alloc(45);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.writeUInt32BE(13, 8);
  data.write("IHDR", 12, "ascii");
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  data[24] = 8;
  data[25] = 6;
  data.writeUInt32BE(0, 33);
  data.write("IEND", 37, "ascii");
  data.writeUInt32BE(0, 41);
  return data;
};

const glb = (vertices: number, image: Buffer, externalUri?: string): Buffer => {
  const document = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: image.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: image.length }],
    accessors: [{ count: vertices, componentType: 5126, type: "VEC3" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    images: [externalUri ? { uri: externalUri } : { bufferView: 0, mimeType: "image/png" }],
  };
  const json = Buffer.from(JSON.stringify(document), "utf8");
  const jsonLength = Math.ceil(json.length / 4) * 4;
  const binLength = Math.ceil(image.length / 4) * 4;
  const output = Buffer.alloc(12 + 8 + jsonLength + 8 + binLength);
  output.write("glTF", 0, "ascii");
  output.writeUInt32LE(2, 4);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(jsonLength, 12);
  output.write("JSON", 16, "ascii");
  json.copy(output, 20);
  output.fill(0x20, 20 + json.length, 20 + jsonLength);
  const binaryHeader = 20 + jsonLength;
  output.writeUInt32LE(binLength, binaryHeader);
  output.write("BIN\u0000", binaryHeader + 4, "ascii");
  image.copy(output, binaryHeader + 8);
  return output;
};

const budgets: AssetBudgets = {
  videoMaxBytes: 100,
  pngMaxBytes: 100,
  glbMaxBytes: 10_000,
  textureMaxBytes: 100,
  textureTotalMaxBytes: 200,
  textureMaxDimension: 4096,
  vertexMax: 100,
};

beforeEach(() => {
  assetsDir = fs.mkdtempSync(path.join(os.tmpdir(), "check-assets-"));
});
afterEach(() => fs.rmSync(assetsDir, { recursive: true, force: true }));

describe("checkAssets", () => {
  it("accepts valid assets within the size, texture, dimension, and vertex budgets", () => {
    write("images/logo.png", png(32, 32));
    write("videos/trailer.mp4", Buffer.from("video"));
    write("models/scene.glb", glb(3, png(256, 256)));
    assert.deepEqual(checkAssets(assetsDir, budgets), []);
  });

  it("reports exceeded media, GLB, embedded texture, dimension, and vertex budgets", () => {
    const largeTexture = png(4096, 4096);
    write("images/background.png", Buffer.alloc(120, 0));
    write("videos/trailer.mp4", Buffer.alloc(120, 0));
    write("models/scene.glb", glb(101, largeTexture));
    const problems = checkAssets(assetsDir, {
      ...budgets,
      pngMaxBytes: 100,
      videoMaxBytes: 100,
      glbMaxBytes: 100,
      textureMaxBytes: 40,
      textureTotalMaxBytes: 40,
      textureMaxDimension: 2048,
      vertexMax: 100,
    }).join("\n");
    assert.match(problems, /PNG images\/background\.png/);
    assert.match(problems, /Vidéo videos\/trailer\.mp4/);
    assert.match(problems, /GLB models\/scene\.glb/);
    assert.match(problems, /textures intégrées/);
    assert.match(problems, /texture 1 .* > 40 bytes/);
    assert.match(problems, /4096x4096 > 2048px/);
    assert.match(problems, /101 vertices > 100/);
    assert.match(problems, /signature, dimensions ou structure invalide/);
  });

  it("rejects malformed GLB files instead of treating them as valid models", () => {
    write("models/broken.glb", Buffer.from("not a glb"));
    assert.match(checkAssets(assetsDir).join("\n"), /GLB models\/broken\.glb : en-tête GLB invalide/);
  });

  it("does not read external images outside the assets directory", () => {
    write("models/scene.glb", glb(3, png(1, 1), "../../outside.png"));
    assert.match(checkAssets(assetsDir).join("\n"), /fichier image hors du dossier assets/);
  });

  it("reports a missing asset directory", () => {
    assert.match(checkAssets(path.join(assetsDir, "missing")).join(), /Dossier d'assets introuvable/);
  });
});
