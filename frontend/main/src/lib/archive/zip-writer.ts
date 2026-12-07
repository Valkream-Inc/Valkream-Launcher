/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Écriture d'une archive `.zip` à partir d'un dossier (assistant de mise à jour de l'onglet Tools).
 * Format « deflate », en flux (un fichier n'est jamais lu en entier : dossiers de plusieurs dizaines de Go), zip64 dès qu'un
 * fichier, l'archive ou le nombre de fichiers dépasse les limites du zip classique. Les chemins sont écrits avec `/`,
 * dans l'ordre alphabétique (archive identique pour un même contenu, hors dates). Les motifs `ignore` sont ceux du `to_ignore`.
 */

import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { pipeline, Transform } from "stream";
import zlib from "zlib";

import { LocalizedError } from "../errors/localized-error.js";
import { matchesAny } from "../format/patterns.js";

const U32 = 0xffffffff;
const U16 = 0xffff;
/** Au-delà, un fichier est écrit avec les champs zip64 (la compression peut grossir un peu un fichier incompressible). */
const BIG_FILE = U32 - 64 * 1024 * 1024;

export interface ZipResult {
  fileCount: number;
  size: number;
  /** sha256 de l'archive (`hash` d'une entrée `zip_url`). */
  sha256: string;
}

export const listFiles = (directory: string, ignore: readonly string[]): string[] => {
  const files: string[] = [];
  const walk = (current: string, prefix: string): void => {
    for (const item of fs.readdirSync(current, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${item.name}` : item.name;
      if (matchesAny(relative, ignore)) continue;
      if (item.isDirectory()) walk(path.join(current, item.name), relative);
      else if (item.isFile()) files.push(relative);
    }
  };
  walk(directory, "");
  return files.sort();
};

/** Date et heure MS-DOS d'un fichier. */
const dosTime = (date: Date): { time: number; day: number } => ({
  time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
  day: (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
});

/** Avancement d'une archive en cours d'écriture (octets mis à jour en continu, `done` à chaque fichier terminé). */
export interface ArchiveProgress {
  done: number;
  total: number;
  /** Octets lus jusqu'ici / total des fichiers à archiver. */
  bytes: number;
  totalBytes: number;
  file: string;
}

export type ProgressCallback = (progress: ArchiveProgress) => void;

/** Suivi d'avancement d'une liste de fichiers (taille totale calculée une fois). */
export const progressTracker = (directory: string, files: readonly string[], callback?: ProgressCallback) => {
  const totalBytes = files.reduce((sum, relative) => sum + fs.statSync(path.join(directory, ...relative.split("/"))).size, 0);
  let done = 0;
  let bytes = 0;
  const emit = (file: string): void => callback?.({ done, total: files.length, bytes, totalBytes, file });
  return {
    /** `count` octets du fichier en cours viennent d'être lus. */
    advance(file: string, count: number): void {
      bytes += count;
      emit(file);
    },
    complete(file: string): void {
      done += 1;
      emit(file);
    },
  };
};

const yieldLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

interface CentralEntry {
  name: Buffer;
  time: number;
  day: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
  big: boolean;
}

const u64 = (value: number): Buffer => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
};

/** Champ supplémentaire zip64 d'un en-tête local : tailles à 0 (connues après coup, dans le descripteur de données). */
const localZip64 = (): Buffer => Buffer.concat([Buffer.from([0x01, 0x00, 16, 0]), u64(0), u64(0)]);

/**
 * Crée `output` avec le contenu de `directory` (le dossier est le dossier racine de l'archive : pas de dossier parent).
 * Asynchrone et en flux : chaque fichier est lu par morceaux, compressé et écrit au fil de l'eau (mémoire constante),
 * avec un avancement en octets. Prend en charge les dossiers de plusieurs dizaines de Go (zip64).
 */
export const zipFolder = async (directory: string, output: string, ignore: readonly string[] = [], onProgress?: ProgressCallback): Promise<ZipResult> => {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new LocalizedError("err.folderMissing", { directory });
  const files = listFiles(directory, ignore);
  const progress = progressTracker(directory, files, onProgress);
  const central: CentralEntry[] = [];
  const hash = createHash("sha256");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const handle = await fs.promises.open(output, "w");
  let offset = 0;
  const write = async (buffer: Buffer): Promise<void> => {
    let written = 0;
    while (written < buffer.length) written += (await handle.write(buffer, written, buffer.length - written)).bytesWritten;
    hash.update(buffer);
    offset += buffer.length;
  };
  try {
    for (const relative of files) {
      const source = path.join(directory, ...relative.split("/"));
      const stat = await fs.promises.stat(source);
      const name = Buffer.from(relative, "utf8");
      const { time, day } = dosTime(stat.mtime);
      const big = stat.size >= BIG_FILE;
      const headerOffset = offset;
      const extra = big ? localZip64() : Buffer.alloc(0);

      // En-tête local : crc et tailles à 0, donnés après les données (bit 3, descripteur de données)
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(big ? 45 : 20, 4);
      local.writeUInt16LE(0x0808, 6); // noms en UTF-8 + descripteur de données
      local.writeUInt16LE(8, 8);
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(day, 12);
      if (big) {
        local.writeUInt32LE(U32, 18);
        local.writeUInt32LE(U32, 22);
      }
      local.writeUInt16LE(name.length, 26);
      local.writeUInt16LE(extra.length, 28);
      await write(local);
      await write(name);
      await write(extra);

      let crc = 0;
      let size = 0;
      let compressed = 0;
      const tap = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          crc = zlib.crc32(chunk, crc);
          size += chunk.length;
          progress.advance(relative, chunk.length);
          done(null, chunk);
        },
      });
      const deflate = zlib.createDeflateRaw({ level: 6 });
      pipeline(fs.createReadStream(source, { highWaterMark: 1024 * 1024 }), tap, deflate, () => undefined);
      for await (const chunk of deflate) {
        await write(chunk as Buffer);
        compressed += (chunk as Buffer).length;
      }
      // Un fichier qui a changé de taille pendant l'écriture (ou franchi la limite zip64) rendrait l'archive incohérente
      if (size !== stat.size) throw new LocalizedError("err.invalidRequest", {});

      // Descripteur de données : tailles sur 8 octets pour un fichier zip64
      const descriptor = Buffer.alloc(big ? 24 : 16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, 4);
      if (big) {
        descriptor.writeBigUInt64LE(BigInt(compressed), 8);
        descriptor.writeBigUInt64LE(BigInt(size), 16);
      } else {
        descriptor.writeUInt32LE(compressed, 8);
        descriptor.writeUInt32LE(size, 12);
      }
      await write(descriptor);
      central.push({ name, time, day, crc, compressed, size, offset: headerOffset, big });
      progress.complete(relative);
      await yieldLoop();
    }

    const centralStart = offset;
    for (const item of central) {
      // zip64 : les champs trop grands passent dans l'extra (ordre imposé : taille, taille compressée, offset)
      const needOffset = item.offset >= U32;
      const values = [...(item.big ? [item.size, item.compressed] : []), ...(needOffset ? [item.offset] : [])];
      const extra = values.length > 0 ? Buffer.concat([Buffer.from([0x01, 0x00, values.length * 8, 0]), ...values.map(u64)]) : Buffer.alloc(0);
      const entry = Buffer.alloc(46);
      entry.writeUInt32LE(0x02014b50, 0);
      entry.writeUInt16LE(extra.length > 0 ? 45 : 20, 4);
      entry.writeUInt16LE(extra.length > 0 ? 45 : 20, 6);
      entry.writeUInt16LE(0x0808, 8);
      entry.writeUInt16LE(8, 10);
      entry.writeUInt16LE(item.time, 12);
      entry.writeUInt16LE(item.day, 14);
      entry.writeUInt32LE(item.crc, 16);
      entry.writeUInt32LE(item.big ? U32 : item.compressed, 20);
      entry.writeUInt32LE(item.big ? U32 : item.size, 24);
      entry.writeUInt16LE(item.name.length, 28);
      entry.writeUInt16LE(extra.length, 30);
      entry.writeUInt32LE(needOffset ? U32 : item.offset, 42);
      await write(entry);
      await write(item.name);
      await write(extra);
    }
    const centralSize = offset - centralStart;
    const small = files.length < U16 && centralStart < U32 && centralSize < U32;
    if (!small) {
      const zip64End = Buffer.alloc(56);
      zip64End.writeUInt32LE(0x06064b50, 0);
      zip64End.writeBigUInt64LE(44n, 4);
      zip64End.writeUInt16LE(45, 12);
      zip64End.writeUInt16LE(45, 14);
      zip64End.writeBigUInt64LE(BigInt(files.length), 24);
      zip64End.writeBigUInt64LE(BigInt(files.length), 32);
      zip64End.writeBigUInt64LE(BigInt(centralSize), 40);
      zip64End.writeBigUInt64LE(BigInt(centralStart), 48);
      const locator = Buffer.alloc(20);
      locator.writeUInt32LE(0x07064b50, 0);
      locator.writeBigUInt64LE(BigInt(offset), 8);
      locator.writeUInt32LE(1, 16);
      await write(zip64End);
      await write(locator);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(small ? files.length : U16, 8);
    end.writeUInt16LE(small ? files.length : U16, 10);
    end.writeUInt32LE(small ? centralSize : U32, 12);
    end.writeUInt32LE(small ? centralStart : U32, 16);
    await write(end);
  } catch (error) {
    await handle.close();
    fs.rmSync(output, { force: true });
    throw error;
  }
  await handle.close();
  return { fileCount: files.length, size: offset, sha256: hash.digest("hex") };
};
