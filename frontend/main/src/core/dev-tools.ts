/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outils de développement : charge l'extension React DevTools (celle de ton Chrome / Edge / Brave / Opera,
 * déjà installée) dans la session Electron, uniquement en dev. Aucune dépendance en plus.
 * Variable `REACT_DEVTOOLS_PATH` : dossier d'extension décompressé à utiliser à la place.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Identifiants connus de React Developer Tools (Chrome Web Store, Microsoft Edge Add-ons). */
export const REACT_DEVTOOLS_IDS = [
  "fmkadmapgofadopljbjfkapdkoienihi", // Chrome Web Store (Chrome, Edge, Brave, Opera)
  "gpphkfbcpidddadnkolkpfckpihlkkil", // Microsoft Edge Add-ons
] as const;

/** Dossiers `Extensions` des navigateurs Chromium courants, selon la plateforme. */
export const extensionRoots = (
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string,
): string[] => {
  if (platform === "win32") {
    const local = env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
    const roaming = env.APPDATA ?? path.join(home, "AppData", "Roaming");
    return [
      path.join(
        local,
        "Google",
        "Chrome",
        "User Data",
        "Default",
        "Extensions",
      ),
      path.join(
        local,
        "Microsoft",
        "Edge",
        "User Data",
        "Default",
        "Extensions",
      ),
      path.join(
        local,
        "BraveSoftware",
        "Brave-Browser",
        "User Data",
        "Default",
        "Extensions",
      ),
      path.join(
        roaming,
        "Opera Software",
        "Opera Stable",
        "Default",
        "Extensions",
      ),
      path.join(
        roaming,
        "Opera Software",
        "Opera GX Stable",
        "Default",
        "Extensions",
      ),
    ];
  }

  if (platform === "darwin") {
    const support = path.join(home, "Library", "Application Support");
    return [
      path.join(support, "Google", "Chrome", "Default", "Extensions"),
      path.join(support, "Microsoft Edge", "Default", "Extensions"),
      path.join(
        support,
        "BraveSoftware",
        "Brave-Browser",
        "Default",
        "Extensions",
      ),
      path.join(support, "com.operasoftware.Opera", "Default", "Extensions"),
      path.join(support, "com.operasoftware.OperaGX", "Default", "Extensions"),
    ];
  }

  const config = env.XDG_CONFIG_HOME ?? path.join(home, ".config");
  return [
    path.join(config, "google-chrome", "Default", "Extensions"),
    path.join(config, "chromium", "Default", "Extensions"),
    path.join(config, "microsoft-edge", "Default", "Extensions"),
    path.join(
      config,
      "BraveSoftware",
      "Brave-Browser",
      "Default",
      "Extensions",
    ),
    path.join(config, "opera", "Default", "Extensions"),
    path.join(config, "opera-gx", "Default", "Extensions"),
  ];
};

/** Dossier de la version la plus récente parmi les extensions `ids` dans l'un des `roots` ; undefined si absente. */
export const findExtensionDir = (
  roots: readonly string[],
  ids: readonly string[],
): string | undefined => {
  for (const root of roots) {
    for (const id of ids) {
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
      if (latest && fs.existsSync(path.join(dir, latest, "manifest.json")))
        return path.join(dir, latest);
    }
  }
  return undefined;
};

/** Charge React DevTools si on la trouve ; ne bloque jamais le démarrage. */
export const loadDevExtensions = async (): Promise<void> => {
  try {
    const dir =
      process.env.REACT_DEVTOOLS_PATH ||
      findExtensionDir(
        extensionRoots(process.platform, process.env, os.homedir()),
        REACT_DEVTOOLS_IDS,
      );
    if (!dir) {
      console.log(
        "ℹ️  React DevTools introuvable : installe-la dans Chrome / Edge / Brave / Opera, ou indique REACT_DEVTOOLS_PATH (dossier décompressé).",
      );
      return;
    }
    const { session } = await import("electron"); // import tardif : le module reste testable hors Electron
    const extension = await session.defaultSession.extensions.loadExtension(
      dir,
      { allowFileAccess: true },
    );
    console.log(
      `🧩 Extension chargée : ${extension.name} ${extension.version}`,
    );
  } catch (error) {
    console.warn("Impossible de charger React DevTools :", error);
  }
};
