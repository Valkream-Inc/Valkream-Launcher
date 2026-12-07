/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Assistant de mise à jour (onglet Tools) : édition d'un latest.yml, lecture des fichiers du jeu en ligne,
 * archive zip d'un dossier et enregistrement de toute l'arborescence modifiée dans un dossier choisi.
 */

import { dialog, ipcMain, type WebContents } from "electron";
import fs from "fs";
import os from "os";
import path from "path";

import type {
  Channel,
  EditOp,
  LatestEditRequest,
  LatestEditResult,
  OutputFile,
  RemoteGameFiles,
  RemoteTextFile,
  ModScanResult,
  ModVerdict,
  ZipSummary,
} from "@shared/types";

import { LocalizedError } from "../lib/errors/localized-error.js";
import { tarGzFolder } from "../lib/archive/tar-writer.js";
import { pipeline } from "stream/promises";
import { analyzeVersions, deletionPlan, type TreeFile, type TreeText } from "../instances/tools/versions.js";
import { listFiles, zipFolder, type ArchiveProgress } from "../lib/archive/zip-writer.js";
import { classifyMods, scanModsFolder } from "../instances/tools/mods-scan.js";
import { isObject } from "../lib/format/guards.js";
import { resolveInside } from "../lib/fs/paths.js";
import { noCache } from "../core/constants.js";
import { httpGetText } from "../lib/net/http.js";
import instancesConfig from "../instances/instances.config.js";
import { loadRemoteIndex } from "../instances/remote/InstanceRegistry.js";
import { isFetchableLink } from "../instances/remote/link.js";
import { resolveVariants } from "../instances/remote/variants.js";
import { getParamResolver } from "../instances/services.js";
import { applyOps, inspectLatest } from "../instances/tools/latest-editor.js";
import { ENTRY_OPTIONS } from "../instances/remote/entry-options.js";
import { patterns, window } from "./tools-common.js";

const CHANNELS: readonly string[] = ["stable", "beta", "alpha", "old"];
const OP_KINDS = ["set", "add", "remove", "comment", "bump"];
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

const isEditOp = (value: unknown): value is EditOp =>
  isObject(value) && OP_KINDS.includes(String((value as { op?: unknown }).op));

/** Texte d'un fichier du serveur, toujours relu en ligne (un admin veut l'état réel, pas le cache). */
const fetchOnline = (link: string): Promise<string> => httpGetText(getParamResolver().urlOf(link), { noCache, timeout: 8000 });

/** Valeur d'une option de l'index : lien (fichier à lire) ou donnée écrite dans l'index. */
const readIndexFile = async (value: unknown, name: string, errors: string[]): Promise<RemoteTextFile | undefined> => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" && isFetchableLink(value)) {
    try {
      return { link: value, text: await fetchOnline(value) };
    } catch (error) {
      errors.push(`${name} : ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  }
  return { text: JSON.stringify(value, null, 2) };
};

/** Format d'archive demandé : `.tar.gz` par défaut (en flux), `.zip` sur demande. */
const archiveExtension = (format: unknown): string => (format === "zip" ? ".zip" : ".tar.gz");
/** Envoi de l'avancement à l'interface (au plus ~10 fois par seconde ; le dernier avancement est toujours envoyé, retenu au besoin). */
const progressSender = (sender?: WebContents) => {
  let last = 0;
  let pending: ArchiveProgress | null = null;
  let timer: NodeJS.Timeout | undefined;
  const send = (progress: ArchiveProgress): void => {
    last = Date.now();
    pending = null;
    if (sender && !sender.isDestroyed()) sender.send("tools:archive-progress", progress);
  };
  return {
    onProgress(progress: ArchiveProgress): void {
      if (Date.now() - last >= 100 || progress.done >= progress.total) return send(progress);
      pending = progress;
      timer ??= setTimeout(() => {
        timer = undefined;
        if (pending) send(pending);
      }, 100);
    },
    stop: (): void => clearTimeout(timer),
  };
};

const buildArchive = async (directory: string, file: string, ignore: string[], format: unknown, sender?: WebContents) => {
  const { onProgress, stop } = progressSender(sender);
  try {
    return await (format === "zip" ? zipFolder(directory, file, ignore, onProgress) : tarGzFolder(directory, file, ignore, onProgress));
  } finally {
    stop();
  }
};

/** Copie en flux (blocs de 1 Mo, sans bloquer le processus principal) avec les octets copiés au fil de l'eau. */
const copyStream = async (from: string, to: string, onBytes: (count: number) => void): Promise<void> => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const reader = fs.createReadStream(from, { highWaterMark: 1024 * 1024 });
  reader.on("data", (chunk) => onBytes(chunk.length));
  await pipeline(reader, fs.createWriteStream(to));
};

export default function registerAdminUpdateIpc(): void {
  let lastOutput: string | undefined;
  // Dossier `plugins` lu par le dernier scan : le renderer ne fournit jamais de chemin, seulement des noms d'éléments
  let lastScan: { dir: string; names: Set<string> } | null = null;

  // Applique des opérations sur le texte d'un latest.yml et renvoie le texte + le résumé (entrées, changements, alertes)
  ipcMain.handle("tools:latest-edit", (_event, request: unknown): LatestEditResult => {
    const { original, text, ops } = (request ?? {}) as Partial<LatestEditRequest>;
    if (typeof original !== "string" || typeof text !== "string" || !Array.isArray(ops) || !ops.every(isEditOp))
      throw new LocalizedError("err.invalidRequest", {});
    if (text.length > MAX_TEXT_BYTES || original.length > MAX_TEXT_BYTES) throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_BYTES });
    const next = ops.length > 0 ? applyOps(original, text, ops) : text;
    return { text: next, view: inspectLatest(original, next) };
  });

  // Catalogue des options d'entrée connues (formulaire de l'assistant)
  ipcMain.handle("tools:entry-options", () => ENTRY_OPTIONS);

  // Dossier `plugins` choisi par boîte de dialogue : mods présents (un dossier `Auteur-Nom` par mod)
  ipcMain.handle("tools:scan-mods", async (): Promise<ModScanResult | null> => {
    const picked = await dialog.showOpenDialog(window(), { properties: ["openDirectory"], title: "Dossier du profil ou « plugins »" });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const { dir, items } = scanModsFolder(picked.filePaths[0]);
    lastScan = { dir, names: new Set(items.map((item) => item.name)) };
    return { folder: path.basename(dir), items };
  });

  // Où chaque mod existe (Thunderstore, puis Hexium) ; sans réponse des deux API, il est « personnalisé »
  ipcMain.handle("tools:classify-mods", async (_event, ids: unknown): Promise<ModVerdict[]> => {
    if (!Array.isArray(ids) || ids.length > 1000 || !ids.every((id) => typeof id === "string" && id.length < 200)) throw new LocalizedError("err.invalidRequest", {});
    return classifyMods(ids as string[], async (url) => JSON.parse(await httpGetText(url, { timeout: 10_000 })) as unknown);
  });

  // Archive des éléments choisis du dernier scan (mods personnalisés) : chacun à la racine de l'archive
  ipcMain.handle("tools:zip-mods", async (event, names: unknown, format?: unknown): Promise<ZipSummary | null> => {
    if (!lastScan || !Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === "string" && lastScan!.names.has(name)))
      throw new LocalizedError("err.invalidRequest", {});
    const staging = fs.mkdtempSync(path.join(os.tmpdir(), "valkream-custom-"));
    for (const name of names as string[]) await fs.promises.cp(path.join(lastScan.dir, name), path.join(staging, name), { recursive: true });
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "valkream-zip-")), `mods-custom${archiveExtension(format)}`);
    try {
      return { folder: path.basename(lastScan.dir), file, ...(await buildArchive(staging, file, [], format, event.sender)) };
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  });

  // Fichiers en ligne d'un jeu pour un canal : latest, événement, maintenance, notes de version
  ipcMain.handle("tools:remote-game", async (_event, id: unknown, channel: unknown): Promise<RemoteGameFiles> => {
    const config = instancesConfig.find((item) => item.id === id);
    if (!config || typeof channel !== "string" || !CHANNELS.includes(channel)) throw new LocalizedError("err.invalidRequest", {});
    const load = await loadRemoteIndex(getParamResolver(), config.indexUrl, config.id);
    if (load.kind !== "ok") throw new Error(load.errors.join(" ; "));
    const { index } = load;
    const errors: string[] = [];
    const context = { channel: channel as Channel };
    const channels = Object.fromEntries(Object.entries(index.channels ?? {}).filter(([, link]) => typeof link === "string")) as Record<string, string>;
    const latestLink = channels[channel];
    const [latest, event, maintenance, changelog, contributors, mods, indexFile] = await Promise.all([
      latestLink ? readIndexFile(latestLink, "latest", errors) : undefined,
      readIndexFile(resolveVariants(index.event, context), "event", errors),
      readIndexFile(resolveVariants(index.maintenance, context), "maintenance", errors),
      readIndexFile(resolveVariants(index.changelog, context), "changelog", errors),
      readIndexFile(resolveVariants(index.contributors, context), "contributors", errors),
      readIndexFile(resolveVariants(index.mods, context), "mods", errors),
      readIndexFile(config.indexUrl, "index", errors),
    ]);
    return { id: config.id, indexLink: config.indexUrl, channels, entryNames: Object.keys(config.entryPaths ?? {}), latest, event, maintenance, changelog, contributors, mods, index: indexFile, errors };
  });

  // Texte d'un fichier du serveur (lien `/games/...` ou URL https)
  ipcMain.handle("tools:fetch-text", async (_event, link: unknown): Promise<string> => {
    if (typeof link !== "string" || !isFetchableLink(link)) throw new LocalizedError("err.invalidRequest", {});
    return fetchOnline(link);
  });

  // Archive zip d'un dossier choisi (le `to_ignore` de l'entrée exclut des fichiers) : taille, nombre de fichiers, sha256
  ipcMain.handle("tools:build-zip", async (event, ignore: unknown, format?: unknown, knownFolder?: unknown): Promise<ZipSummary | null> => {
    // `knownFolder` : dossier déjà choisi (ex : celui qui vient d'être hashé) → pas de nouvelle boîte de dialogue
    let folder: string;
    if (typeof knownFolder === "string" && knownFolder && fs.existsSync(knownFolder) && fs.statSync(knownFolder).isDirectory()) {
      folder = knownFolder;
    } else {
      const picked = await dialog.showOpenDialog(window(), { properties: ["openDirectory"], title: "Dossier à mettre en archive" });
      if (picked.canceled || !picked.filePaths[0]) return null;
      folder = picked.filePaths[0];
    }
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "valkream-zip-")), `${path.basename(folder) || "archive"}${archiveExtension(format)}`);
    return { folder, file, ...(await buildArchive(folder, file, patterns(ignore), format, event.sender)) };
  });

  // Écrit les fichiers modifiés dans un dossier choisi, à leur place dans l'arborescence du serveur (`games/<id>/…`)
  /** Lecture du dossier `games/<jeu>/` : fichiers (async, un gros dossier ne bloque pas l'application) et textes des latest + index. */
  const readTree = async (root: string): Promise<{ files: TreeFile[]; texts: TreeText[] }> => {
    const files: TreeFile[] = [];
    const walk = async (current: string, prefix: string): Promise<void> => {
      for (const item of await fs.promises.readdir(current, { withFileTypes: true })) {
        const relative = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.isDirectory()) await walk(path.join(current, item.name), relative);
        else if (item.isFile()) {
          const stat = await fs.promises.stat(path.join(current, item.name));
          files.push({ path: relative, size: stat.size, mtime: stat.mtimeMs });
        }
      }
    };
    await walk(root, "");
    const texts: TreeText[] = [];
    for (const file of files) {
      if (file.path === "index.config.json" || /(^|\/)latest[^/]*\.ya?ml$/i.test(file.path)) {
        texts.push({ path: file.path, text: await fs.promises.readFile(path.join(root, ...file.path.split("/")), "utf8") });
      }
    }
    return { files, texts };
  };

  /** Dossier `games/<jeu>` d'un dossier racine choisi par la personne (ex : `backend/public`). */
  const gameRoot = (directory: string, gameId: string): string => {
    if (!/^[A-Za-z0-9._-]+$/.test(gameId)) throw new LocalizedError("err.invalidRequest", {});
    const root = path.join(directory, "games", gameId);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new LocalizedError("err.folderMissing", { directory: root });
    return root;
  };

  ipcMain.handle("tools:versions-scan", async (_event, gameId: unknown) => {
    const picked = await dialog.showOpenDialog(window(), { properties: ["openDirectory"], title: "Dossier du serveur (celui qui contient « games », ex : backend/public)", defaultPath: lastOutput });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const directory = picked.filePaths[0];
    lastOutput = directory;
    const { files, texts } = await readTree(gameRoot(directory, String(gameId)));
    return { directory, ...analyzeVersions(files, texts, String(gameId)) };
  });

  ipcMain.handle("tools:versions-delete", async (_event, directory: unknown, gameId: unknown, versions: unknown, orphans: unknown) => {
    const root = gameRoot(String(directory), String(gameId));
    const { files, texts } = await readTree(root);
    const plan = deletionPlan(files, texts, String(gameId), Array.isArray(versions) ? versions.map(String) : [], orphans === true);
    const sizes = new Map(files.map((file) => [file.path, file.size]));
    let freed = 0;
    for (const relative of plan) {
      const target = resolveInside(root, relative);
      await fs.promises.rm(target, { force: true });
      freed += sizes.get(relative) ?? 0;
      // Dossiers devenus vides (jusqu'au dossier du jeu)
      for (let folder = path.dirname(target); folder !== root && folder.startsWith(root); folder = path.dirname(folder)) {
        if ((await fs.promises.readdir(folder)).length > 0) break;
        await fs.promises.rmdir(folder);
      }
    }
    return { deleted: plan.length, freed };
  });

  ipcMain.handle("tools:save-files", async (event, files: unknown): Promise<{ directory: string; written: string[] } | null> => {
    if (!Array.isArray(files) || files.length === 0) return null;
    const picked = await dialog.showOpenDialog(window(), {
      properties: ["openDirectory", "createDirectory"],
      title: "Dossier de destination (ex : backend/public)",
      defaultPath: lastOutput,
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const directory = picked.filePaths[0];
    lastOutput = directory;

    // Plan : chaque fichier à écrire (texte, fichier, fichiers d'un dossier), validé avant toute écriture
    type Job = { destination: string; raw: string; kind: "text"; text: string } | { destination: string; raw: string; kind: "copy"; source: string; size: number };
    const jobs: Job[] = [];
    const roots: string[] = [];
    for (const raw of files as OutputFile[]) {
      if (!isObject(raw) || typeof raw.path !== "string" || /(^|[\\/])\.\.([\\/]|$)/.test(raw.path))
        throw new LocalizedError("err.saveUnsafePath", { path: String((raw as { path?: unknown })?.path) });
      const destination = resolveInside(directory, raw.path);
      if ("text" in raw && typeof raw.text === "string") jobs.push({ destination, raw: raw.path, kind: "text", text: raw.text });
      else if ("fromFile" in raw && typeof raw.fromFile === "string") jobs.push({ destination, raw: raw.path, kind: "copy", source: raw.fromFile, size: fs.statSync(raw.fromFile).size });
      else if ("fromFolder" in raw && typeof raw.fromFolder === "string") {
        roots.push(raw.path);
        fs.rmSync(destination, { recursive: true, force: true });
        fs.mkdirSync(destination, { recursive: true });
        for (const relative of listFiles(raw.fromFolder, patterns(raw.ignore))) {
          const source = path.join(raw.fromFolder, ...relative.split("/"));
          jobs.push({ destination: path.join(destination, ...relative.split("/")), raw: raw.path, kind: "copy", source, size: fs.statSync(source).size });
        }
      }
    }

    const totalBytes = jobs.reduce((sum, job) => sum + (job.kind === "copy" ? job.size : 0), 0);
    const { onProgress, stop } = progressSender(event.sender);
    let done = 0;
    let bytes = 0;
    const report = (file: string): void => onProgress({ done, total: jobs.length, bytes, totalBytes, file });
    try {
      for (const job of jobs) {
        if (job.kind === "text") {
          fs.mkdirSync(path.dirname(job.destination), { recursive: true });
          await fs.promises.writeFile(job.destination, job.text);
        } else {
          await copyStream(job.source, job.destination, (count) => {
            bytes += count;
            report(job.raw);
          });
        }
        done += 1;
        report(job.raw);
      }
    } finally {
      stop();
    }
    const written = [...new Set([...jobs.map((job) => job.raw), ...roots])];
    return { directory, written };
  });
}
