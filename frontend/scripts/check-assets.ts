/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Contrôle les budgets des médias du renderer sans modifier ni compresser les fichiers.
 *
 *   yarn check:assets
 */

import fs from "node:fs";
import path from "node:path";

const MB = 1_000_000;

export interface AssetBudgets {
  videoMaxBytes: number;
  pngMaxBytes: number;
  glbMaxBytes: number;
  textureMaxBytes: number;
  textureTotalMaxBytes: number;
  textureMaxDimension: number;
  vertexMax: number;
}

export const ASSET_BUDGETS: Readonly<AssetBudgets> = {
  videoMaxBytes: 25 * MB,
  pngMaxBytes: 1 * MB,
  glbMaxBytes: 20 * MB,
  textureMaxBytes: 2 * MB,
  textureTotalMaxBytes: 10 * MB,
  textureMaxDimension: 2048,
  vertexMax: 300_000,
};

interface Dimensions {
  width: number;
  height: number;
}

export interface GlbTexture {
  bytes: number;
  dimensions?: Dimensions;
}

export interface GlbMetrics {
  vertices: number;
  textures: GlbTexture[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asIndex = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

const pngDimensions = (data: Buffer): Dimensions | undefined => {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (data.length < 33 || !data.subarray(0, 8).equals(signature)) return undefined;

  let dimensions: Dimensions | undefined;
  let offset = 8;
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > data.length) return undefined;

    const type = data.toString("ascii", offset + 4, offset + 8);
    if (offset === 8 && (type !== "IHDR" || length !== 13)) return undefined;
    if (type === "IHDR") {
      const width = data.readUInt32BE(offset + 8);
      const height = data.readUInt32BE(offset + 12);
      if (width === 0 || height === 0) return undefined;
      dimensions = { width, height };
    }
    if (type === "IEND") return length === 0 ? dimensions : undefined;
    offset = end;
  }
  return undefined;
};

const jpegDimensions = (data: Buffer): Dimensions | undefined => {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return undefined;

  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 4 <= data.length) {
    if (data[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (data[offset] === 0xff) offset++;
    const marker = data[offset];
    offset++;
    if (marker === undefined) return undefined;
    if (marker === 0xd9 || marker === 0xda) return undefined;
    if (marker >= 0xd0 && marker <= 0xd7 || marker === 0x01) continue;
    if (offset + 2 > data.length) return undefined;
    const length = data.readUInt16BE(offset);
    if (length < 2 || offset + length > data.length) return undefined;
    if (startOfFrame.has(marker)) {
      if (length < 7) return undefined;
      return {
        height: data.readUInt16BE(offset + 3),
        width: data.readUInt16BE(offset + 5),
      };
    }
    offset += length;
  }
  return undefined;
};

const webpDimensions = (data: Buffer): Dimensions | undefined => {
  if (data.length < 20 || data.toString("ascii", 0, 4) !== "RIFF" || data.toString("ascii", 8, 12) !== "WEBP") {
    return undefined;
  }

  let offset = 12;
  while (offset + 8 <= data.length) {
    const type = data.toString("ascii", offset, offset + 4);
    const length = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (end > data.length) return undefined;

    if (type === "VP8X" && length >= 10) {
      return {
        width: 1 + data[start + 4]! + (data[start + 5]! << 8) + (data[start + 6]! << 16),
        height: 1 + data[start + 7]! + (data[start + 8]! << 8) + (data[start + 9]! << 16),
      };
    }
    if (type === "VP8 " && length >= 10 && data[start + 3] === 0x9d && data[start + 4] === 0x01 && data[start + 5] === 0x2a) {
      return {
        width: data.readUInt16LE(start + 6) & 0x3fff,
        height: data.readUInt16LE(start + 8) & 0x3fff,
      };
    }
    if (type === "VP8L" && length >= 5 && data[start] === 0x2f) {
      return {
        width: 1 + data[start + 1]! + ((data[start + 2]! & 0x3f) << 8),
        height: 1 + (data[start + 2]! >> 6) + (data[start + 3]! << 2) + ((data[start + 4]! & 0x0f) << 10),
      };
    }
    offset = end + (length & 1);
  }
  return undefined;
};

const ktx2Dimensions = (data: Buffer): Dimensions | undefined => {
  const signature = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (data.length < 28 || !data.subarray(0, 12).equals(signature)) return undefined;
  const width = data.readUInt32LE(20);
  const height = data.readUInt32LE(24);
  return width > 0 && height > 0 ? { width, height } : undefined;
};

const imageDimensions = (data: Buffer): Dimensions | undefined =>
  pngDimensions(data) ?? jpegDimensions(data) ?? webpDimensions(data) ?? ktx2Dimensions(data);

export const inspectGlb = (file: string, assetsRoot: string): GlbMetrics => {
  const data = fs.readFileSync(file);
  if (data.length < 20 || data.toString("ascii", 0, 4) !== "glTF") throw new Error("en-tête GLB invalide");
  if (data.readUInt32LE(4) !== 2) throw new Error("version GLB 2 requise");
  if (data.readUInt32LE(8) !== data.length) throw new Error("longueur déclarée différente de la taille du fichier");

  let jsonChunk: Buffer | undefined;
  let binaryChunk: Buffer | undefined;
  let offset = 12;
  while (offset < data.length) {
    if (offset + 8 > data.length) throw new Error("en-tête de chunk tronqué");
    const length = data.readUInt32LE(offset);
    const type = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (length % 4 !== 0 || end > data.length) throw new Error("longueur de chunk GLB invalide");
    if (type === 0x4e4f534a) {
      if (jsonChunk) throw new Error("plusieurs chunks JSON");
      jsonChunk = data.subarray(start, end);
    } else if (type === 0x004e4942) {
      if (binaryChunk) throw new Error("plusieurs chunks BIN");
      binaryChunk = data.subarray(start, end);
    }
    offset = end;
  }
  if (!jsonChunk) throw new Error("chunk JSON manquant");

  let document: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(jsonChunk.toString("utf8").trimEnd());
    if (!isRecord(parsed)) throw new Error("racine JSON invalide");
    document = parsed;
  } catch (error) {
    throw new Error(`chunk JSON illisible : ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }

  const asset = isRecord(document.asset) ? document.asset : undefined;
  if (asset?.version !== "2.0") throw new Error("asset.version doit être 2.0");

  const accessors = Array.isArray(document.accessors) ? document.accessors : [];
  const meshes = Array.isArray(document.meshes) ? document.meshes : [];
  let vertices = 0;
  for (const mesh of meshes) {
    if (!isRecord(mesh) || !Array.isArray(mesh.primitives)) continue;
    for (const primitive of mesh.primitives) {
      if (!isRecord(primitive) || !isRecord(primitive.attributes) || primitive.attributes.POSITION === undefined) continue;
      const accessorIndex = asIndex(primitive.attributes.POSITION);
      const accessor = accessorIndex === undefined ? undefined : accessors[accessorIndex];
      if (!isRecord(accessor) || asIndex(accessor.count) === undefined) {
        throw new Error("accessor POSITION invalide");
      }
      vertices += accessor.count as number;
    }
  }

  const bufferViews = Array.isArray(document.bufferViews) ? document.bufferViews : [];
  const images = Array.isArray(document.images) ? document.images : [];
  const textures: GlbTexture[] = [];
  for (const [index, image] of images.entries()) {
    if (!isRecord(image)) throw new Error(`image ${index + 1} invalide`);
    let imageData: Buffer;
    const viewIndex = asIndex(image.bufferView);
    if (viewIndex !== undefined) {
      const view = bufferViews[viewIndex];
      if (!isRecord(view) || !binaryChunk) throw new Error(`bufferView de l'image ${index + 1} invalide`);
      const bufferIndex = asIndex(view.buffer) ?? 0;
      const byteOffset = asIndex(view.byteOffset) ?? 0;
      const byteLength = asIndex(view.byteLength);
      if (bufferIndex !== 0 || byteLength === undefined || byteOffset + byteLength > binaryChunk.length) {
        throw new Error(`plage binaire de l'image ${index + 1} invalide`);
      }
      imageData = binaryChunk.subarray(byteOffset, byteOffset + byteLength);
    } else if (typeof image.uri === "string") {
      if (image.uri.startsWith("data:")) {
        const comma = image.uri.indexOf(",");
        if (comma < 0) throw new Error(`data URI de l'image ${index + 1} invalide`);
        const metadata = image.uri.slice(0, comma);
        const payload = image.uri.slice(comma + 1);
        imageData = /;base64/i.test(metadata)
          ? Buffer.from(payload, "base64")
          : Buffer.from(decodeURIComponent(payload), "utf8");
      } else {
        if (/^(?:https?:)?\/\//i.test(image.uri)) throw new Error(`image distante ${index + 1} non vérifiable`);
        let imagePath: string;
        try {
          imagePath = path.resolve(path.dirname(file), decodeURIComponent(image.uri));
        } catch (error) {
          throw new Error(
            `URI de l'image ${index + 1} invalide : ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
          );
        }
        const relativeImage = path.relative(assetsRoot, imagePath);
        if (
          relativeImage === ".." ||
          relativeImage.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relativeImage)
        ) {
          throw new Error(`fichier image hors du dossier assets : ${image.uri}`);
        }
        if (!fs.existsSync(imagePath)) throw new Error(`fichier image absent : ${image.uri}`);
        imageData = fs.readFileSync(imagePath);
      }
    } else {
      throw new Error(`source de l'image ${index + 1} absente`);
    }
    textures.push({ bytes: imageData.length, dimensions: imageDimensions(imageData) });
  }
  return { vertices, textures };
};

export const listFiles = (root: string): string[] => {
  const files: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile()) files.push(file);
    }
  };
  visit(root);
  return files.sort();
};

export const listAssets = (root: string): string[] => {
  const supported = new Set([".png", ".mp4", ".m4v", ".mov", ".webm", ".glb"]);
  return listFiles(root).filter((file) => supported.has(path.extname(file).toLowerCase()));
};

export const relativePath = (root: string, file: string): string => path.relative(root, file).split(path.sep).join("/");
const mb = (bytes: number): string => `${(bytes / MB).toFixed(2)} MB`;
const formatBytes = (bytes: number): string => (bytes >= MB ? mb(bytes) : `${bytes} bytes`);

/** Renvoie chaque dépassement ou fichier média illisible. */
export const checkAssets = (assetsDir: string, budgets: Readonly<AssetBudgets> = ASSET_BUDGETS): string[] => {
  if (!fs.existsSync(assetsDir) || !fs.statSync(assetsDir).isDirectory()) {
    return [`Dossier d'assets introuvable : ${assetsDir}`];
  }

  const problems: string[] = [];
  for (const file of listAssets(assetsDir)) {
    const name = relativePath(assetsDir, file);
    const extension = path.extname(file).toLowerCase();
    const size = fs.statSync(file).size;

    if (extension === ".png") {
      if (size > budgets.pngMaxBytes) problems.push(`PNG ${name} : ${formatBytes(size)} > ${formatBytes(budgets.pngMaxBytes)}`);
      if (!pngDimensions(fs.readFileSync(file))) problems.push(`PNG ${name} : signature, dimensions ou structure invalide`);
      continue;
    }
    if ([".mp4", ".m4v", ".mov", ".webm"].includes(extension)) {
      if (size > budgets.videoMaxBytes) problems.push(`Vidéo ${name} : ${formatBytes(size)} > ${formatBytes(budgets.videoMaxBytes)}`);
      continue;
    }

    if (size > budgets.glbMaxBytes) problems.push(`GLB ${name} : ${formatBytes(size)} > ${formatBytes(budgets.glbMaxBytes)}`);
    try {
      const metrics = inspectGlb(file, assetsDir);
      if (metrics.vertices > budgets.vertexMax) {
        problems.push(`GLB ${name} : ${metrics.vertices} vertices > ${budgets.vertexMax}`);
      }
      const textureTotal = metrics.textures.reduce((total, texture) => total + texture.bytes, 0);
      if (textureTotal > budgets.textureTotalMaxBytes) {
        problems.push(
          `GLB ${name} : textures intégrées ${formatBytes(textureTotal)} > ${formatBytes(budgets.textureTotalMaxBytes)}`,
        );
      }
      for (const [index, texture] of metrics.textures.entries()) {
        if (texture.bytes > budgets.textureMaxBytes) {
          problems.push(`GLB ${name} : texture ${index + 1} ${formatBytes(texture.bytes)} > ${formatBytes(budgets.textureMaxBytes)}`);
        }
        if (!texture.dimensions) {
          problems.push(`GLB ${name} : dimensions de la texture ${index + 1} illisibles ou format non pris en charge`);
        } else {
          const dimension = Math.max(texture.dimensions.width, texture.dimensions.height);
          if (dimension > budgets.textureMaxDimension) {
            problems.push(`GLB ${name} : texture ${index + 1} ${texture.dimensions.width}x${texture.dimensions.height} > ${budgets.textureMaxDimension}px`);
          }
        }
      }
    } catch (error) {
      problems.push(`GLB ${name} : ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return problems;
};

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const assetsDir = path.resolve("renderer", "src", "assets");
  const problems = checkAssets(assetsDir);
  if (problems.length > 0) {
    console.error(`❌ Budgets médias dépassés ou fichiers invalides :\n- ${problems.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log("✅ PNG, vidéos et modèles GLB respectent les budgets définis.");
  }
}
