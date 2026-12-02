/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outils de développement : charge l'extension React DevTools (celle de ton Chrome / Edge / Brave,
 * déjà installée) dans la session Electron, uniquement en dev. Aucune dépendance en plus.
 * Variable `REACT_DEVTOOLS_PATH` : dossier d'extension décompressé à utiliser à la place.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Identifiant de React Developer Tools sur le Chrome Web Store. */
export const REACT_DEVTOOLS_ID = "fmkadmapgofadopljbjfkapdkoienihi";

/** Dossiers `Extensions` des navigateurs Chromium courants, selon la plateforme. */
export const extensionRoots = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] => {
  const browsers: [string, string][] =
    platform === "win32"
      ? [
          ["Google/Chrome", "User Data"],
          ["Microsoft/Edge", "User Data"],
          ["BraveSoftware/Brave-Browser", "User Data"],
        ]
      : platform === "darwin"
        ? [
            ["Google/Chrome", ""],
            ["Microsoft Edge", ""],
            ["BraveSoftware/Brave-Browser", ""],
          ]
        : [
            ["google-chrome", ""],
            ["chromium", ""],
            ["microsoft-edge", ""],
            ["BraveSoftware/Brave-Browser", ""],
          ];
  const base =
    platform === "win32"
      ? (env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"))
      : platform === "darwin"
        ? path.join(home, "Library", "Application Support")
        : (env.XDG_CONFIG_HOME ?? path.join(home, ".config"));
  return browsers.map(([browser, sub]) => path.join(base, browser, sub, "Default", "Extensions"));
};

/** Dossier de la version la plus récente de l'extension `id` dans l'un des `roots` ; undefined si absente. */
export const findExtensionDir = (roots: readonly string[], id: string): string | undefined => {
  for (const root of roots) {
    const dir = path.join(root, id);
    let versions: string[];
    try {
      versions = fs.readdirSync(dir);
    } catch {
      continue;
    }
    // Versions « 7.0.1_0 » : tri numérique, la plus récente en dernier
    versions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const latest = versions.at(-1);
    if (latest && fs.existsSync(path.join(dir, latest, "manifest.json"))) return path.join(dir, latest);
  }
  return undefined;
};

/** Charge React DevTools si on la trouve ; ne bloque jamais le démarrage. */
export const loadDevExtensions = async (): Promise<void> => {
  try {
    const dir =
      process.env.REACT_DEVTOOLS_PATH ||
      findExtensionDir(extensionRoots(process.platform, process.env, os.homedir()), REACT_DEVTOOLS_ID);
    if (!dir) {
      console.log(
        "ℹ️  React DevTools introuvable : installe-la dans Chrome / Edge, ou indique REACT_DEVTOOLS_PATH (dossier décompressé).",
      );
      return;
    }
    const { session } = await import("electron"); // import tardif : le module reste testable hors Electron
    const extension = await session.defaultSession.extensions.loadExtension(dir, { allowFileAccess: true });
    console.log(`🧩 Extension chargée : ${extension.name} ${extension.version}`);
  } catch (error) {
    console.warn("Impossible de charger React DevTools :", error);
  }
};
