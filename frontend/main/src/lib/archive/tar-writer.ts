/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Écriture d'une archive `.tar.gz` à partir d'un dossier, en flux (un fichier à la fois, jamais en mémoire entière) :
 * format par défaut de l'assistant de mise à jour (le launcher l'extrait pendant le téléchargement). ustar, avec un
 * en-tête pax pour les chemins de plus de 100 octets. Ordre alphabétique, dates fixées à celles des fichiers.
 */

import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { Readable, Transform } from "stream";
import zlib from "zlib";

import { LocalizedError } from "../errors/localized-error.js";
import { listFiles, progressTracker, type ProgressCallback, type ZipResult } from "./zip-writer.js";

const BLOCK = 512;

const octal = (value: number, length: number): string => value.toString(8).padStart(length - 1, "0") + "\0";

/** En-tête de 512 octets (type `0` fichier, `x` pax). */
const header = (name: string, size: number, mtime: number, type: "0" | "x", mode = 0o644): Buffer => {
  const block = Buffer.alloc(BLOCK);
  block.write(name, 0, 100, "utf8");
  block.write(octal(mode, 8), 100, "ascii");
  block.write(octal(0, 8), 108, "ascii");
  block.write(octal(0, 8), 116, "ascii");
  block.write(octal(size, 12), 124, "ascii");
  block.write(octal(Math.max(0, Math.floor(mtime)), 12), 136, "ascii");
  block.write("        ", 148, "ascii");
  block.write(type, 156, "ascii");
  block.write("ustar\0" + "00", 257, "ascii");
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
  return block;
};

const padding = (size: number): Buffer => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

/** Enregistrement pax `<longueur> path=<valeur>\n` (la longueur compte ses propres chiffres). */
const paxRecord = (key: string, value: string): Buffer => {
  const body = ` ${key}=${value}\n`;
  let length = Buffer.byteLength(body) + 1;
  while (String(length).length + Buffer.byteLength(body) !== length) length = String(length).length + Buffer.byteLength(body);
  return Buffer.from(`${length}${body}`, "utf8");
};

async function* entries(directory: string, files: string[], progress: ReturnType<typeof progressTracker>): AsyncGenerator<Buffer> {
  for (const relative of files) {
    const source = path.join(directory, ...relative.split("/"));
    const stat = fs.statSync(source);
    const mtime = stat.mtimeMs / 1000;
    const name = Buffer.from(relative, "utf8");
    if (name.length > 100) {
      const pax = paxRecord("path", relative);
      yield header("PaxHeader", pax.length, mtime, "x");
      yield pax;
      yield padding(pax.length);
    }
    yield header(name.length > 100 ? relative.slice(-50) : relative, stat.size, mtime, "0");
    let sent = 0;
    for await (const chunk of fs.createReadStream(source, { highWaterMark: 1024 * 1024 })) {
      sent += (chunk as Buffer).length;
      progress.advance(relative, (chunk as Buffer).length);
      yield chunk as Buffer;
    }
    if (sent !== stat.size) throw new LocalizedError("err.invalidRequest", {});
    yield padding(stat.size);
    progress.complete(relative);
  }
  yield Buffer.alloc(BLOCK * 2);
}

/** Crée `output` (`.tar.gz`) avec le contenu de `directory` (racine de l'archive = le dossier). */
export const tarGzFolder = async (directory: string, output: string, ignore: readonly string[] = [], onProgress?: ProgressCallback): Promise<ZipResult> => {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new LocalizedError("err.folderMissing", { directory });
  const files = listFiles(directory, ignore);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const hash = createHash("sha256");
  let size = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      size += chunk.length;
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.from(entries(directory, files, progressTracker(directory, files, onProgress))), zlib.createGzip({ level: 6 }), tap, fs.createWriteStream(output));
  } catch (error) {
    fs.rmSync(output, { force: true });
    throw error;
  }
  return { fileCount: files.length, size, sha256: hash.digest("hex") };
};
