/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Écriture d'une archive `.zip` à partir d'un dossier (assistant de mise à jour de l'onglet Tools).
 * Format « deflate », sans zip64 : chaque fichier et l'archive font moins de 4 Go. Les chemins sont écrits avec `/`,
 * dans l'ordre alphabétique (archive identique pour un même contenu, hors dates). Les motifs `ignore` sont ceux du `to_ignore`.
 */

import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import zlib from "zlib";

import { LocalizedError } from "../errors/localized-error.js";
import { matchesAny } from "../format/patterns.js";

const MAX_FILE_BYTES = 1024 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 4 * 1024 * 1024 * 1024 - 1;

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

/** Crée `output` avec le contenu de `directory` (le dossier est le dossier racine de l'archive : pas de dossier parent). */
export const zipFolder = (directory: string, output: string, ignore: readonly string[] = []): ZipResult => {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new LocalizedError("err.folderMissing", { directory });
  const files = listFiles(directory, ignore);
  const central: Buffer[] = [];
  const hash = createHash("sha256");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const fd = fs.openSync(output, "w");
  let offset = 0;
  const write = (buffer: Buffer): void => {
    fs.writeSync(fd, buffer);
    hash.update(buffer);
    offset += buffer.length;
  };
  try {
    for (const relative of files) {
      const source = path.join(directory, ...relative.split("/"));
      const stat = fs.statSync(source);
      if (stat.size > MAX_FILE_BYTES) throw new LocalizedError("err.zipFileTooLarge", { file: relative });
      const data = fs.readFileSync(source);
      const packed = zlib.deflateRawSync(data, { level: 6 });
      const useDeflate = packed.length < data.length;
      const body = useDeflate ? packed : data;
      const crc = zlib.crc32(data);
      const name = Buffer.from(relative, "utf8");
      const { time, day } = dosTime(stat.mtime);
      const headerOffset = offset;

      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4); // version nécessaire
      local.writeUInt16LE(0x0800, 6); // noms en UTF-8
      local.writeUInt16LE(useDeflate ? 8 : 0, 8);
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(day, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(body.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(name.length, 26);
      write(local);
      write(name);
      write(body);

      const entry = Buffer.alloc(46);
      entry.writeUInt32LE(0x02014b50, 0);
      entry.writeUInt16LE(20, 4);
      entry.writeUInt16LE(20, 6);
      entry.writeUInt16LE(0x0800, 8);
      entry.writeUInt16LE(useDeflate ? 8 : 0, 10);
      entry.writeUInt16LE(time, 12);
      entry.writeUInt16LE(day, 14);
      entry.writeUInt32LE(crc, 16);
      entry.writeUInt32LE(body.length, 20);
      entry.writeUInt32LE(data.length, 24);
      entry.writeUInt16LE(name.length, 28);
      entry.writeUInt32LE(headerOffset, 42);
      central.push(entry, name);
      if (offset > MAX_ARCHIVE_BYTES) throw new LocalizedError("err.zipTooLarge", {});
    }
    const centralStart = offset;
    for (const part of central) write(part);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(offset - centralStart, 12);
    end.writeUInt32LE(centralStart, 16);
    write(end);
  } catch (error) {
    fs.closeSync(fd);
    fs.rmSync(output, { force: true });
    throw error;
  }
  fs.closeSync(fd);
  return { fileCount: files.length, size: offset, sha256: hash.digest("hex") };
};
