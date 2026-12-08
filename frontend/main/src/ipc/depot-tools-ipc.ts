/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * IPC de l'outil « Versions Steam » : un manifeste à la fois, téléchargé avec DepotDownloader (connexion par QR
 * code), hashé puis supprimé ; sortie = entrée `depot_steam` du latest.yml + `hash-<manifeste>.json`.
 */

import { dialog, ipcMain } from "electron";
import os from "os";
import path from "path";

import type { DepotVersionResult, DepotVersionsOutput, DepotVersionsProgress, DepotVersionsRequest } from "@shared/types";

import DirsManager from "../core/dirs.js";
import { DEPOT_DOWNLOADER_ASSETS } from "../instances/install/depot/depot-config.js";
import { fileAccountStore } from "../instances/install/depot/depot-account.js";
import { realDepotRunner } from "../instances/install/depot/depot-runner.js";
import { depotAssetFor, ensureDepotDownloader } from "../instances/install/depot/depot-tool.js";
import { realInstallIO } from "../instances/install/real-io.js";
import {
  buildLatestSnippet,
  exportDepotVersions,
  generateDepotVersions,
  parseVersionList,
} from "../instances/tools/depot-versions.js";
import { LocalizedError } from "../lib/errors/localized-error.js";
import { cancelSync, runSync } from "./sync-registry.js";
import { patterns, window } from "./tools-common.js";

/** Compte Steam mémorisé : le même pour le jeu et les outils (une seule session DepotDownloader). */
const depotAccount = () => fileAccountStore(path.join(DirsManager.rootPath(), "tools", "depot-account.txt"));

export default function registerDepotToolsIpc(): void {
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
          os: req.os === "windows" || req.os === "linux" || req.os === "macos" ? req.os : undefined,
          workDir: path.join(DirsManager.rootPath(), "tools", "depot-work"),
          signal,
          onLine: (line) => send({ line }),
          onStep: (step) => send({ step }),
          onVersion: (info) => send(info),
          account: depotAccount(),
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
}
