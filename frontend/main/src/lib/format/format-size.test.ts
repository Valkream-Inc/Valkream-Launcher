/**
 * @author Valkream Team
 * @license MIT-NC
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatSize, formatSpeed } from "./format-size.js";

const NBSP = new RegExp(`${String.fromCharCode(0xa0)}|${String.fromCharCode(0x202f)}`, "g");
const norm = (text: string) => text.replace(NBSP, " ");

describe("formatSize", () => {
  it("octets entiers, zéro et valeurs invalides", () => {
    assert.equal(formatSize(0), "0 o");
    assert.equal(formatSize(-5), "0 o");
    assert.equal(formatSize(Number.NaN, "en"), "0 B");
    assert.equal(formatSize(512, "en"), "512 B");
  });
  it("décimales adaptées à la taille du nombre", () => {
    assert.equal(norm(formatSize(1.234 * 1024 ** 3, "en")), "1.23 GB");
    assert.equal(norm(formatSize(12.34 * 1024 ** 2, "en")), "12.3 MB");
    assert.equal(norm(formatSize(123.4 * 1024 ** 2, "en")), "123 MB");
  });
  it("virgule décimale et unités françaises", () => {
    assert.equal(norm(formatSize(1.5 * 1024 ** 3, "fr")), "1,50 Go");
    assert.equal(norm(formatSize(2048, "fr")), "2,00 Ko");
  });
  it("ne montre jamais « 1024 »", () => {
    assert.equal(norm(formatSize(1024 ** 2 - 1, "en")), "1.00 MB");
  });
  it("sépare les milliers au-delà du To", () => {
    assert.equal(norm(formatSize(2048 * 1024 ** 4, "en")), "2,048 TB");
  });
  it("débit", () => {
    assert.equal(norm(formatSpeed(10 * 1024 ** 2, "fr")), "10,0 Mo/s");
  });
});
