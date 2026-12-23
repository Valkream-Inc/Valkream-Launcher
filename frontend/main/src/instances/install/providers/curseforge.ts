/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * CurseForge modpack exports (`manifest.json` + overrides) and explicit projectId-fileId lists.
 * The CurseForge API key is private to the local player and is never included in the release.
 */

import { createHash } from "crypto";
import fs from "fs";
import path from "path";

import { HttpError, httpGetText } from "../../../lib/net/http.js";
import { LocalizedError } from "../../../lib/errors/localized-error.js";
import { isSafeRelativePath, resolveInside } from "../../../lib/fs/paths.js";
import { createGlobalProgress } from "./global-progress.js";
import type { Provider, Uninstaller } from "./types.js";

export const CURSEFORGE_API = "https://api.curseforge.com";

export interface CurseForgeFileRef {
  projectId: number;
  fileId: number;
}

const parseRef = (value: unknown): CurseForgeFileRef => {
  if (typeof value === "string") {
    const match = /^(\d+)-(\d+)$/.exec(value.trim());
    if (match) return { projectId: Number(match[1]), fileId: Number(match[2]) };
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const candidate = value as Record<string, unknown>;
    const projectId = candidate.projectID ?? candidate.projectId;
    const fileId = candidate.fileID ?? candidate.fileId;
    if (
      (typeof projectId === "number" || typeof projectId === "string") &&
      (typeof fileId === "number" || typeof fileId === "string") &&
      /^\d+$/.test(String(projectId)) &&
      /^\d+$/.test(String(fileId))
    ) {
      return { projectId: Number(projectId), fileId: Number(fileId) };
    }
  }
  throw new LocalizedError("err.curseforgeReference");
};

export const parseCurseForgeFiles = (value: unknown): CurseForgeFileRef[] => {
  const files = Array.isArray(value)
    ? value
    : typeof value === "object" && value !== null && Array.isArray((value as { files?: unknown }).files)
      ? (value as { files: unknown[] }).files
      : undefined;
  if (!files) throw new LocalizedError("err.curseforgeManifest");

  const seen = new Set<string>();
  return files.flatMap((item) => {
    if (
      typeof item === "object" &&
      item !== null &&
      !Array.isArray(item) &&
      (item as { required?: unknown }).required === false
    ) return [];
    const ref = parseRef(item);
    if (!Number.isSafeInteger(ref.projectId) || ref.projectId <= 0 || !Number.isSafeInteger(ref.fileId) || ref.fileId <= 0) {
      throw new LocalizedError("err.curseforgeReference");
    }
    const key = `${ref.projectId}-${ref.fileId}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [ref];
  });
};

export const curseforgeJson = async (url: string, apiKey: string, signal?: AbortSignal): Promise<unknown> => {
  if (!apiKey.trim()) throw new LocalizedError("err.curseforgeKeyMissing");
  try {
    return JSON.parse(await httpGetText(url, {
      headers: { "x-api-key": apiKey.trim(), Accept: "application/json" },
      timeout: 15_000,
      signal,
    })) as unknown;
  } catch (error) {
    if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
      throw new LocalizedError("err.curseforgeKeyInvalid");
    }
    throw error;
  }
};

export const curseforgeDataOf = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new LocalizedError("err.curseforgeResponse");
  }
  const data = (value as { data?: unknown }).data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new LocalizedError("err.curseforgeResponse");
  }
  return data as Record<string, unknown>;
};

const safeFileName = (value: string | undefined, fallback: string): string => {
  const base = path.posix.basename((value ?? "").replace(/\\/g, "/"));
  const safe = [...base]
    .map((character) =>
      character.charCodeAt(0) < 0x20 || '<>:"/\\|?*'.includes(character) ? "_" : character,
    )
    .join("")
    .replace(/[. ]+$/, "");
  return safe && safe !== "." && safe !== ".." ? safe : fallback;
};

const listFiles = (directory: string, base = directory): string[] =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const full = path.join(directory, item.name);
    if (item.isSymbolicLink()) throw new LocalizedError("err.curseforgeUnsafeArchive");
    return item.isDirectory()
      ? listFiles(full, base)
      : [path.relative(base, full).split(path.sep).join("/")];
  });

export const curseforgeProvider: Provider = async (context) => {
  const { entry, entryDir, entryDirs, tempDir, io, resolver, name, signal, beforeCommit } = context;
  const apiKey = await context.curseforgeApiKey();
  const stage = path.join(tempDir, `${name}.stage`);
  const archivePath = path.join(tempDir, `${name}.curseforge.zip`);
  const manifestDir = path.join(tempDir, `${name}.curseforge-manifest`);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.rmSync(manifestDir, { recursive: true, force: true });

  let manifest: unknown;
  if (
    typeof entry.content === "string" &&
    !entry.content.startsWith("local:") &&
    /\.zip(?:$|[?#])/i.test(entry.content)
  ) {
    const url = resolver.urlOf(entry.content);
    await io.download(url, archivePath, signal);
    await io.extract(archivePath, manifestDir, { accept: (relative) => relative === "manifest.json" });
    const manifestPath = path.join(manifestDir, "manifest.json");
    if (!fs.existsSync(manifestPath)) throw new LocalizedError("err.curseforgeManifest");
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8").replace(/^\uFEFF/, "")) as unknown;
    } catch {
      throw new LocalizedError("err.curseforgeManifest");
    }
    const overridesValue = (manifest as { overrides?: unknown }).overrides;
    const overrides = typeof overridesValue === "string" ? overridesValue : "overrides";
    if (!isSafeRelativePath(overrides)) {
      throw new LocalizedError("err.curseforgeManifest");
    }
    fs.mkdirSync(stage, { recursive: true });
    await io.extract(archivePath, stage, { folderInZip: overrides, accept: () => true });
  } else {
    manifest = await context.loadContent<unknown>();
    fs.mkdirSync(stage, { recursive: true });
  }

  const refs = parseCurseForgeFiles(manifest);
  const previousOwnedByPath =
    context.previousOwnedByPath ?? entryDirs.map(() => context.previousOwned);
  const progress = createGlobalProgress(
    (transfer) => context.report("download", context.t("progress.mods", { label: name }), transfer),
    () => refs.length,
  );
  context.report("download", context.t("progress.mods", { label: name }));

  for (const ref of refs) {
    signal?.throwIfAborted();
    const metadata = curseforgeDataOf(await curseforgeJson(
      `${CURSEFORGE_API}/v1/mods/${ref.projectId}/files/${ref.fileId}`,
      apiKey,
      signal,
    ));
    const fileName = safeFileName(
      typeof metadata.fileName === "string" ? metadata.fileName : undefined,
      `${ref.projectId}-${ref.fileId}`,
    );
    const linkResponse = await curseforgeJson(
      `${CURSEFORGE_API}/v1/mods/${ref.projectId}/files/${ref.fileId}/download-url`,
      apiKey,
      signal,
    );
    const downloadUrl = (linkResponse as { data?: unknown }).data;
    if (typeof downloadUrl !== "string" || !/^https:\/\//i.test(downloadUrl)) {
      throw new LocalizedError("err.curseforgeDownloadUnavailable", { file: fileName });
    }
    const url = resolver.urlOf(downloadUrl);
    const downloaded = path.join(tempDir, `${name}-${ref.projectId}-${ref.fileId}.download`);
    let bytes = 0;
    await io.download(url, downloaded, signal, (transfer) => {
      bytes = transfer.processedBytes;
      if (transfer.totalBytes > 0) progress.expect(`${ref.projectId}-${ref.fileId}`, transfer.totalBytes);
      progress.update(`${ref.projectId}-${ref.fileId}`, transfer.percent / 100, bytes);
    });

    if (/\.zip$/i.test(fileName)) {
      const folder = `curseforge-${ref.projectId}-${ref.fileId}`;
      await io.extract(downloaded, path.join(stage, folder), { accept: () => true });
    } else {
      const destination = path.join(stage, fileName);
      if (fs.existsSync(destination)) throw new LocalizedError("err.curseforgeDuplicateFile", { file: fileName });
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(downloaded, destination);
    }
    fs.rmSync(downloaded, { force: true });
    progress.finish(`${ref.projectId}-${ref.fileId}`, bytes);
  }

  fs.rmSync(manifestDir, { recursive: true, force: true });
  fs.rmSync(archivePath, { force: true });
  const owned = listFiles(stage);
  beforeCommit();
  for (const file of owned) context.discard(resolveInside(entryDir, file));
  context.commit(stage);
  for (const [pathIndex, previous] of previousOwnedByPath.entries()) {
    const targetDir = entryDirs[pathIndex] ?? entryDir;
    for (const file of previous.filter((item) => !owned.includes(item))) {
      context.discard(resolveInside(targetDir, file), pathIndex);
    }
  }

  const hash = createHash("sha256").update(JSON.stringify(refs)).digest("hex");
  return { hash: entry.hash ?? hash, owned };
};

export const curseforgeUninstall: Uninstaller = async ({ entryDir, previousOwned }) => {
  for (const file of previousOwned) {
    fs.rmSync(resolveInside(entryDir, file), { recursive: true, force: true });
  }
};
