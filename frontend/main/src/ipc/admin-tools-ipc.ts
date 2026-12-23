/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC des outils admin (onglet Tools) : hash d'un dossier, export prêt pour le backend,
 * liste de mods depuis un manifest Thunderstore, enregistrement de fichiers texte.
 * Les dossiers passent toujours par une boîte de dialogue : le renderer n'envoie jamais de chemin.
 */

import { dialog, ipcMain, type WebContents } from "electron";
import fs from "fs";
import os from "os";
import path from "path";

import type {
  ModsApi,
  ModsListResult,
  ModUpdatesResult,
  ReleaseComparison,
  SettingKey,
  Settings,
  ToolsHashFileSummary,
  ToolsHashSummary,
  ToolsLinkCheck,
} from "@shared/types";

import { baseUrl } from "../core/constants.js";
import SettingsManager, { isValidSetting } from "../core/settings.js";
import { buildSettingsExport, parseSettingsImport } from "../lib/settings/settings-transfer.js";
import { classifyLink, resolveLinkUrl } from "../instances/remote/link.js";
import { curseforgeJson } from "../instances/install/providers/curseforge.js";
import { nexusGetJson, parseNexusRef } from "../instances/install/providers/nexus.js";
import { hashAnyFile } from "../instances/tools/hash-file.js";
import {
  exportHashFolder,
  hashFolder,
} from "../instances/tools/hash-folder.js";
import {
  buildModsDisplay,
  buildNexusDisplay,
  nexusItemFromPage,
  parseModList,
  parseNexusList,
  parseNexusPage,
  parsePackagePage,
  refsFromPackagePage,
} from "../instances/tools/mods-list.js";
import { checkModUpdates } from "../instances/tools/mod-updates.js";
import { compareReleases } from "../instances/tools/compare-releases.js";
import { buildCurseForgeDisplay, checkCurseForgeModUpdates, parseCurseForgeModList } from "../instances/tools/curseforge-mods.js";
import { checkLinks, collectLinks, httpProbe } from "../instances/tools/check-links.js";
import { parseData } from "../lib/format/parse-data.js";
import { httpGet, httpGetText } from "../lib/net/http.js";
import { patterns, window } from "./tools-common.js";
import { LocalizedError } from "../lib/errors/localized-error.js";

/** Progression d'un outil, affichée par une barre dans l'onglet Tools. */
const reporter = (sender: WebContents, tool: "hash" | "mods" | "updates") => {
  let last = 0;
  return (done: number, total: number) => {
    // Au plus un événement toutes les 100 ms (le dernier passe toujours) : le renderer ne suit pas des milliers de fichiers
    const now = Date.now();
    if (done < total && now - last < 100) return;
    last = now;
    if (!sender.isDestroyed())
      sender.send("tools:progress", { tool, done, total });
  };
};

/** Taille maximale d'un fichier de liste ouvert depuis l'outil (évite de charger un gros fichier par erreur). */
const MAX_TEXT_FILE_BYTES = 1024 * 1024;
const MAX_MODPACK_ARCHIVE_BYTES = 50 * 1024 * 1024;

const readBoundedResponse = async (response: Response, maxBytes: number, url: string): Promise<Buffer> => {
  const reader = response.body?.getReader();
  if (!reader) throw new LocalizedError("err.noBody", { url });
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void reader.cancel().then(() => undefined, () => undefined);
  }, 30_000);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new LocalizedError("err.fileTooLarge", { max: maxBytes });
      }
      chunks.push(value);
    }
    if (timedOut) throw new LocalizedError("err.timeout", { ms: 30_000, url });
    return Buffer.concat(chunks, size);
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
};

const curseForgeManifestFromZip = async (
  zipPath: string,
): Promise<{ text: string; hasOverrides: boolean }> => {
  const { default: unzipper } = await import("unzipper");
  const archive = await unzipper.Open.file(zipPath);
  const manifest = archive.files.find((file) => file.path === "manifest.json");
  if (!manifest || manifest.uncompressedSize > MAX_TEXT_FILE_BYTES)
    throw new LocalizedError("err.curseforgeManifest");

  let text: string;
  try {
    text = (await manifest.buffer()).toString("utf8").replace(/^\uFEFF/, "");
  } catch {
    throw new LocalizedError("err.curseforgeManifest");
  }
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    throw new LocalizedError("err.curseforgeManifest");
  }
  const overrides = typeof (data as { overrides?: unknown } | null)?.overrides === "string"
    ? (data as { overrides: string }).overrides
    : "overrides";
  const prefix = `${overrides.replace(/\\/g, "/").replace(/\/+$/, "")}/`;
  const hasOverrides = archive.files.some(
    (file) => file.type !== "Directory" && file.path.startsWith(prefix),
  );
  return { text, hasOverrides };
};

const curseForgeSourceFromLink = async (
  link: string,
): Promise<{ text: string; hasOverrides: boolean }> => {
  const url = /^https:\/\//i.test(link) ? link : resolveLinkUrl(link, baseUrl);
  const response = await httpGet(url, {
    timeout: 15_000,
    signal: AbortSignal.timeout(30_000),
  });
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MODPACK_ARCHIVE_BYTES)
    throw new LocalizedError("err.fileTooLarge", { max: MAX_MODPACK_ARCHIVE_BYTES });
  const bytes = await readBoundedResponse(response, MAX_MODPACK_ARCHIVE_BYTES, url);

  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "valkream-curseforge-"));
    const zipPath = path.join(directory, "modpack.zip");
    try {
      fs.writeFileSync(zipPath, bytes);
      return await curseForgeManifestFromZip(zipPath);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
  if (bytes.byteLength > MAX_TEXT_FILE_BYTES)
    throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_FILE_BYTES });
  return { text: bytes.toString("utf8").replace(/^\uFEFF/, ""), hasOverrides: false };
};

export default function registerAdminToolsIpc(): void {
  let lastFolder: string | null = null;

  ipcMain.handle(
    "tools:hash-folder",
    async (event, ignore: unknown): Promise<ToolsHashSummary | null> => {
      const picked = await dialog.showOpenDialog(window(), {
        properties: ["openDirectory"],
        title: "Dossier à hasher",
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      const folder = picked.filePaths[0];
      lastFolder = folder;
      return {
        folder,
        ...(await hashFolder(
          folder,
          patterns(ignore),
          reporter(event.sender, "hash"),
        )),
      };
    },
  );

  // Hash d'un seul fichier : manifeste (hash du launcher) ou fichier quelconque (sha256)
  ipcMain.handle("tools:hash-file", async (_event, ignore: unknown): Promise<ToolsHashFileSummary | null> => {
    const picked = await dialog.showOpenDialog(window(), {
      properties: ["openFile"],
      title: "Fichier ou manifeste à hasher",
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    return hashAnyFile(picked.filePaths[0], patterns(ignore));
  });

  // Écrit hash.json + hash/ pour le dossier choisi précédemment
  ipcMain.handle(
    "tools:export-hash",
    async (event, ignore: unknown): Promise<{ output: string } | null> => {
      const source = lastFolder;
      if (!source) throw new LocalizedError("err.pickFolder");
      const picked = await dialog.showOpenDialog(window(), {
        properties: ["openDirectory", "createDirectory"],
        title: "Dossier de sortie (hash.json + hash/)",
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      const output = picked.filePaths[0];
      if (path.resolve(output) === path.resolve(source))
        throw new LocalizedError("err.sameOutput");
      await exportHashFolder(
        source,
        output,
        patterns(ignore),
        reporter(event.sender, "hash"),
      );
      return { output };
    },
  );

  ipcMain.handle(
    "tools:mods-list",
    async (
      event,
      source: unknown,
      apiChoice?: unknown,
      key?: unknown,
      withDependencies?: unknown,
      community?: unknown,
    ): Promise<ModsListResult> => {
      // Jeu (communauté) pour les liens de page : celui du lien collé, sinon celui demandé
      const game =
        typeof community === "string" && /^[\w-]+$/.test(community.trim())
          ? community.trim()
          : undefined;
      let text = String(source ?? "").trim();
      const choice: ModsApi = ["thunderstore", "hexium", "nexus", "curseforge"].includes(
        String(apiChoice),
      )
        ? (apiChoice as ModsApi)
        : "auto";
      const listKey = typeof key === "string" ? key : undefined;
      const progress = reporter(event.sender, "mods");
      const fetchJson = async (url: string) =>
        JSON.parse(await httpGetText(url, { timeout: 10_000 })) as unknown;
      const nexusJson = async (url: string) =>
        nexusGetJson(url, await SettingsManager.getSetting("nexusApiKey"));
      const showNexus = (items: string[]) =>
        buildNexusDisplay(items, nexusJson, progress);

      if (choice === "curseforge") {
        if (/^https:\/\//i.test(text) || /^\/[^\s]+$/.test(text))
          text = (await curseForgeSourceFromLink(text)).text;
        const apiKey = await SettingsManager.getSetting("curseforgeApiKey");
        return buildCurseForgeDisplay(
          parseCurseForgeModList(text, listKey),
          (url) => curseforgeJson(url, apiKey),
          progress,
        );
      }

      // Page d'un mod : Thunderstore / Hexium (mod + dépendances lus via l'API du site) ou Nexus (fichier principal)
      const page = choice === "nexus" ? null : parsePackagePage(text);
      if (page)
        return buildModsDisplay(
          await refsFromPackagePage(
            page,
            fetchJson,
            undefined,
            withDependencies !== false,
          ),
          fetchJson,
          page.origin,
          progress,
          undefined,
          page.community ?? game,
        );
      const nexusPage =
        choice === "thunderstore" || choice === "hexium"
          ? null
          : parseNexusPage(text);
      if (nexusPage)
        return showNexus([await nexusItemFromPage(nexusPage, nexusJson)]);

      // Un lien vers la liste (JSON ou texte) est aussi accepté : `/chemin` = relatif au serveur de la config
      if (/^https?:\/\/\S+$/.test(text) || /^\/[^\s]+$/.test(text) && classifyLink(text) === "relative")
        text = await httpGetText(resolveLinkUrl(text, baseUrl), { timeout: 10_000 });

      // Liste Nexus (`jeu-idMod-idFichier`), lue avec la clé API du joueur (réglage local)
      if (choice === "nexus" || choice === "auto") {
        const items = parseNexusList(text, listKey);
        if (items) return showNexus(items);
        if (choice === "nexus")
          throw new LocalizedError("err.nexusListInvalid");
      }
      const origin = choice === "hexium" ? "https://hexium.gg" : undefined; // défaut : Thunderstore
      return buildModsDisplay(
        parseModList(text, listKey),
        fetchJson,
        origin,
        progress,
        undefined,
        game,
      );
    },
  );

  // Versions d'une liste de mods face aux dernières publiées (Thunderstore ou Hexium)
  ipcMain.handle(
    "tools:mod-updates",
    async (event, source: unknown, apiChoice?: unknown, key?: unknown): Promise<ModUpdatesResult> => {
      let text = String(source ?? "").trim();
      const fetchJson = async (url: string) => JSON.parse(await httpGetText(url, { timeout: 10_000 })) as unknown;
      if (apiChoice === "curseforge") {
        if (/^https:\/\//i.test(text) || /^\/[^\s]+$/.test(text))
          text = (await curseForgeSourceFromLink(text)).text;
        const apiKey = await SettingsManager.getSetting("curseforgeApiKey");
        return checkCurseForgeModUpdates(
          parseCurseForgeModList(text, typeof key === "string" ? key : undefined),
          (url) => curseforgeJson(url, apiKey),
          reporter(event.sender, "updates"),
        );
      }
      // Nexus : lignes `jeu-idMod-idFichier`, comparées au fichier principal actuel du mod (clé API du joueur)
      if (apiChoice === "nexus") {
        const apiKey = await SettingsManager.getSetting("nexusApiKey");
        const nexusJson = (url: string) => nexusGetJson(url, apiKey);
        const result: ModUpdatesResult = { mods: [], failed: [], updatedList: [] };
        for (const line of text.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)) {
          const ref = parseNexusRef(line);
          const id = `${ref.game}-${ref.mod}`;
          try {
            const latest = parseNexusRef(await nexusItemFromPage({ game: ref.game, mod: ref.mod }, nexusJson)).file;
            result.mods.push({ id, current: ref.file, latest, outdated: latest !== ref.file });
            result.updatedList.push(`${id}-${latest}`);
          } catch (error) {
            // Clé absente / refusée : inutile d'insister mod par mod
            if (error instanceof LocalizedError && (error.key === "err.nexusKeyMissing" || error.key === "err.nexusKeyInvalid")) throw error;
            result.failed.push({ id, error: error instanceof Error ? error.message : String(error) });
            result.updatedList.push(line);
          }
        }
        return result;
      }
      // Page d'un modpack Thunderstore / Hexium : ses dépendances forment la liste à vérifier
      const page = parsePackagePage(text);
      if (page) {
        const refs = (await refsFromPackagePage(page, fetchJson)).slice(1);
        return checkModUpdates(refs, fetchJson, page.origin, reporter(event.sender, "updates"));
      }
      if (/^https?:\/\/\S+$/.test(text) || (/^\/[^\s]+$/.test(text) && classifyLink(text) === "relative"))
        text = await httpGetText(resolveLinkUrl(text, baseUrl), { timeout: 10_000 });
      return checkModUpdates(
        parseModList(text, typeof key === "string" ? key : undefined),
        fetchJson,
        apiChoice === "hexium" ? "https://hexium.gg" : undefined,
        reporter(event.sender, "updates"),
      );
    },
  );

  // Fichier de liste ou manifeste CurseForge exporté choisi par boîte de dialogue.
  ipcMain.handle(
    "tools:open-mod-list-file",
    async (): Promise<{ name: string; text: string; hasOverrides?: boolean } | null> => {
      const picked = await dialog.showOpenDialog(window(), {
        properties: ["openFile"],
        filters: [{ name: "Liste de mods ou export CurseForge", extensions: ["txt", "json", "md", "yml", "yaml", "zip"] }],
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      const file = picked.filePaths[0];
      const stat = fs.statSync(file);
      if (stat.size > MAX_MODPACK_ARCHIVE_BYTES)
        throw new LocalizedError("err.fileTooLarge", { max: MAX_MODPACK_ARCHIVE_BYTES });
      if (path.extname(file).toLowerCase() === ".zip") {
        const manifest = await curseForgeManifestFromZip(file);
        return { name: path.basename(file), ...manifest };
      }
      if (stat.size > MAX_TEXT_FILE_BYTES)
        throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_FILE_BYTES });
      return { name: path.basename(file), text: fs.readFileSync(file, "utf8") };
    },
  );

  ipcMain.handle("tools:read-curseforge-source", async (_event, value: unknown) => {
    if (typeof value !== "string" || (!/^https:\/\//i.test(value) && !/^\/(?!\/)[^\s]*$/.test(value)))
      throw new LocalizedError("err.curseforgeManifest");
    return curseForgeSourceFromLink(value);
  });

  // Fichier texte de latest.yml choisi par boîte de dialogue : le renderer ne fournit jamais de chemin.
  ipcMain.handle(
    "tools:open-text-file",
    async (): Promise<{ name: string; text: string } | null> => {
      const picked = await dialog.showOpenDialog(window(), {
        properties: ["openFile"],
        filters: [{ name: "Liste", extensions: ["txt", "json", "md", "yml", "yaml"] }],
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      const file = picked.filePaths[0];
      if (fs.statSync(file).size > MAX_TEXT_FILE_BYTES)
        throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_FILE_BYTES });
      return { name: path.basename(file), text: fs.readFileSync(file, "utf8") };
    },
  );

  // Compare deux latest.yml (texte + nom du fichier pour le format) : entrées ajoutées, retirées, modifiées
  ipcMain.handle(
    "tools:compare-releases",
    async (_event, a: unknown, b: unknown): Promise<ReleaseComparison> => {
      const read = async (file: unknown) => {
        const { name, text } = (file ?? {}) as { name?: unknown; text?: unknown };
        if (typeof name !== "string" || typeof text !== "string" || text.length > MAX_TEXT_FILE_BYTES)
          throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_FILE_BYTES });
        return parseData(text, name);
      };
      return compareReleases(await read(a), await read(b));
    },
  );

  // Outil Publier : les liens de téléchargement d'un latest.yml répondent-ils ? (HEAD, quelques requêtes à la fois)
  ipcMain.handle("tools:check-links", async (_event, file: unknown): Promise<ToolsLinkCheck[]> => {
    const { name, text } = (file ?? {}) as { name?: unknown; text?: unknown };
    if (typeof name !== "string" || typeof text !== "string" || text.length > MAX_TEXT_FILE_BYTES)
      throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_FILE_BYTES });
    return checkLinks(collectLinks(await parseData(text, name)), baseUrl, httpProbe);
  });

  // Export / import des réglages du launcher (sans la clé API) : toujours via une boîte de dialogue
  ipcMain.handle("tools:settings-export", async (): Promise<string | null> => {
    const picked = await dialog.showSaveDialog(window(), { defaultPath: "valkream-launcher-settings.json" });
    if (picked.canceled || !picked.filePath) return null;
    const keys = Object.keys(SettingsManager.defaultSettings) as SettingKey[];
    const values = Object.fromEntries(await Promise.all(keys.map(async (key) => [key, await SettingsManager.getSetting(key)])));
    fs.writeFileSync(picked.filePath, buildSettingsExport(values as Settings));
    return picked.filePath;
  });

  ipcMain.handle("tools:settings-import", async (): Promise<{ applied: number; ignored: string[] } | null> => {
    const picked = await dialog.showOpenDialog(window(), {
      properties: ["openFile"],
      filters: [{ name: "Réglages", extensions: ["json"] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const file = picked.filePaths[0];
    if (fs.statSync(file).size > MAX_TEXT_FILE_BYTES) throw new LocalizedError("err.fileTooLarge", { max: MAX_TEXT_FILE_BYTES });
    const known = Object.keys(SettingsManager.defaultSettings) as SettingKey[];
    const { accepted, ignored } = parseSettingsImport(fs.readFileSync(file, "utf8"), isValidSetting, known);
    for (const [key, value] of Object.entries(accepted)) {
      await SettingsManager.setSetting(key as SettingKey, value as never);
    }
    return { applied: Object.keys(accepted).length, ignored };
  });

  ipcMain.handle(
    "tools:save-text",
    async (
      _event,
      defaultName: unknown,
      text: unknown,
    ): Promise<string | null> => {
      const picked = await dialog.showSaveDialog(window(), {
        defaultPath: path.basename(String(defaultName ?? "export.json")),
      });
      if (picked.canceled || !picked.filePath) return null;
      fs.writeFileSync(picked.filePath, String(text ?? ""));
      return picked.filePath;
    },
  );
}
