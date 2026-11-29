/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC des outils admin (onglet Tools) : hash d'un dossier, export prêt pour le backend,
 * liste de mods depuis un manifest Thunderstore, enregistrement de fichiers texte.
 * Les dossiers passent toujours par une boîte de dialogue : le renderer n'envoie jamais de chemin.
 */

import { BrowserWindow, dialog, ipcMain, type WebContents } from "electron";
import fs from "fs";
import os from "os";
import path from "path";

import type {
  DepotVersionResult,
  DepotVersionsOutput,
  DepotVersionsProgress,
  DepotVersionsRequest,
  ModsApi,
  ModsListResult,
  ToolsHashFileSummary,
  ToolsHashSummary,
} from "@shared/types";

import { baseUrl } from "../core/constants.js";
import DirsManager from "../core/dirs.js";
import { DEPOT_DOWNLOADER_ASSETS } from "../instances/install/depot/depot-config.js";
import { realDepotRunner } from "../instances/install/depot/depot-runner.js";
import { depotAssetFor, ensureDepotDownloader } from "../instances/install/depot/depot-tool.js";
import { realInstallIO } from "../instances/install/real-io.js";
import {
  buildLatestSnippet,
  exportDepotVersions,
  generateDepotVersions,
  parseVersionList,
} from "../instances/tools/depot-versions.js";
import { cancelSync, runSync } from "./sync-registry.js";
import SettingsManager from "../core/settings.js";
import { classifyLink, resolveLinkUrl } from "../instances/remote/link.js";
import { nexusGetJson } from "../instances/install/providers/nexus.js";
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
import { httpGetText } from "../lib/net/http.js";
import { LocalizedError } from "../lib/errors/localized-error.js";

const window = () =>
  BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

/** Progression d'un outil, affichée par une barre dans l'onglet Tools. */
const reporter = (sender: WebContents, tool: "hash" | "mods") => {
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

const patterns = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map(String)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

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

  // Versions Steam : télécharge un manifeste d'un depot (DepotDownloader, QR code), le hashe et prépare le latest.yml
  const DEPOT_TASK = "tools#depot-versions";
  ipcMain.handle(
    "tools:depot-versions",
    async (event, request: unknown): Promise<DepotVersionsOutput> => {
      const req = (request ?? {}) as Partial<DepotVersionsRequest>;
      const appId = Number(req.appId);
      const depotId = String(req.depotId ?? "").trim();
      const platformKey = `${process.platform}-${os.arch()}`;
      if (!depotAssetFor(DEPOT_DOWNLOADER_ASSETS, platformKey)) throw new LocalizedError("err.depotUnavailable");
      const [version] = parseVersionList(String(req.manifest ?? ""));
      const buildid = String(req.buildid ?? "").trim();
      const label = String(req.label ?? "").trim();
      const versions = version
        ? [{ manifest: version.manifest, ...(/^\d{1,20}$/.test(buildid) ? { buildid } : {}), ...(label ? { label } : {}) }]
        : [];
      const ignore = patterns(req.ignore);
      const send = (payload: Partial<DepotVersionsProgress>) => {
        if (!event.sender.isDestroyed()) event.sender.send("tools:depot-progress", payload);
      };
      return runSync(DEPOT_TASK, async (signal) => {
        const tool = await ensureDepotDownloader({
          toolsDir: path.join(DirsManager.rootPath(), "tools"),
          platformKey,
          assets: DEPOT_DOWNLOADER_ASSETS,
          io: realInstallIO,
          signal,
          onProgress: (percent) => send({ percent, phase: "download" }),
          onStep: (step) => send({ step }),
        });
        const results = await generateDepotVersions({
          tool,
          runner: realDepotRunner,
          appId,
          depotId,
          versions,
          ignore,
          workDir: path.join(DirsManager.rootPath(), "tools", "depot-work"),
          signal,
          onLine: (line) => send({ line }),
          onStep: (step) => send({ step }),
          onVersion: (info) => send(info),
        });
        const entryName = String(req.entryName ?? "").trim();
        return {
          results,
          snippet: buildLatestSnippet({
            appId,
            depotId,
            entryName: /^[\w-]+$/.test(entryName) ? entryName : "game",
            contentBase: String(req.contentBase ?? "").trim() || "/games/<jeu>/hash",
            ignore,
            results,
          }),
        };
      });
    },
  );
  ipcMain.handle("tools:depot-cancel", () => cancelSync(DEPOT_TASK));

  // Enregistre hash-<manifeste>.json (un par version) + latest-snippet.yml dans un dossier choisi
  ipcMain.handle(
    "tools:depot-export",
    async (_event, results: DepotVersionResult[], snippet: unknown): Promise<{ output: string } | null> => {
      const picked = await dialog.showOpenDialog(window(), {
        properties: ["openDirectory", "createDirectory"],
        title: "Dossier de sortie",
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      exportDepotVersions(picked.filePaths[0], String(snippet ?? ""), Array.isArray(results) ? results : []);
      return { output: picked.filePaths[0] };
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
      const choice: ModsApi = ["thunderstore", "hexium", "nexus"].includes(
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

  // Fichier de liste (texte ou JSON) choisi par boîte de dialogue : le renderer ne fournit jamais de chemin
  ipcMain.handle(
    "tools:open-text-file",
    async (): Promise<{ name: string; text: string } | null> => {
      const picked = await dialog.showOpenDialog(window(), {
        properties: ["openFile"],
        filters: [{ name: "Liste", extensions: ["txt", "json", "md"] }],
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      const file = picked.filePaths[0];
      if (fs.statSync(file).size > MAX_TEXT_FILE_BYTES)
        throw new LocalizedError("err.fileTooLarge", { max: "1 Mo" });
      return { name: path.basename(file), text: fs.readFileSync(file, "utf8") };
    },
  );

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
