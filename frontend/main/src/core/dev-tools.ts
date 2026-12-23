/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outils de développement : charge l'extension React DevTools déjà installée dans un navigateur,
 * dans la session Electron, uniquement en dev.
 * Variable `REACT_DEVTOOLS_PATH` : dossier décompressé ou package Firefox `.xpi` à utiliser à la place.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import { isPathInside } from "../lib/fs/paths.js";

/** Identifiants connus de React Developer Tools (Chrome Web Store, Microsoft Edge Add-ons). */
export const REACT_DEVTOOLS_IDS = [
  "fmkadmapgofadopljbjfkapdkoienihi", // Chrome Web Store (Chrome, Edge, Brave, Opera)
  "gpphkfbcpidddadnkolkpfckpihlkkil", // Microsoft Edge Add-ons
] as const;

export const FIREFOX_REACT_DEVTOOLS_ID = "@react-devtools";

/** Dossiers `Extensions` des navigateurs Chromium courants, selon la plateforme. */
export const extensionRoots = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] => {
  if (platform === "win32") {
    const local = env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
    const roaming = env.APPDATA ?? path.join(home, "AppData", "Roaming");
    return [
      path.join(local, "Google", "Chrome", "User Data", "Default", "Extensions"),
      path.join(local, "Microsoft", "Edge", "User Data", "Default", "Extensions"),
      path.join(local, "BraveSoftware", "Brave-Browser", "User Data", "Default", "Extensions"),
      path.join(roaming, "Opera Software", "Opera Stable", "Default", "Extensions"),
      path.join(roaming, "Opera Software", "Opera GX Stable", "Default", "Extensions"),
    ];
  }

  if (platform === "darwin") {
    const support = path.join(home, "Library", "Application Support");
    return [
      path.join(support, "Google", "Chrome", "Default", "Extensions"),
      path.join(support, "Microsoft Edge", "Default", "Extensions"),
      path.join(support, "BraveSoftware", "Brave-Browser", "Default", "Extensions"),
      path.join(support, "com.operasoftware.Opera", "Default", "Extensions"),
      path.join(support, "com.operasoftware.OperaGX", "Default", "Extensions"),
    ];
  }

  const config = env.XDG_CONFIG_HOME ?? path.join(home, ".config");
  return [
    path.join(config, "google-chrome", "Default", "Extensions"),
    path.join(config, "chromium", "Default", "Extensions"),
    path.join(config, "microsoft-edge", "Default", "Extensions"),
    path.join(config, "BraveSoftware", "Brave-Browser", "Default", "Extensions"),
    path.join(config, "opera", "Default", "Extensions"),
    path.join(config, "opera-gx", "Default", "Extensions"),
  ];
};

/** Racines contenant les profils Firefox, selon la plateforme. */
export const firefoxProfileRoots = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] => {
  if (platform === "win32") {
    const roaming = env.APPDATA ?? path.join(home, "AppData", "Roaming");
    const roots = [path.join(roaming, "Mozilla", "Firefox", "Profiles")];
    const packages = path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Packages");
    try {
      roots.push(
        ...fs
          .readdirSync(packages, { withFileTypes: true })
          .filter((item) => item.isDirectory() && item.name.startsWith("Mozilla.Firefox_"))
          .map((item) =>
            path.join(packages, item.name, "LocalCache", "Roaming", "Mozilla", "Firefox", "Profiles"),
          ),
      );
    } catch {
      // Firefox n'est pas installé depuis le Microsoft Store.
    }
    return roots;
  }
  if (platform === "darwin") {
    return [path.join(home, "Library", "Application Support", "Firefox", "Profiles")];
  }
  return [
    path.join(home, ".mozilla", "firefox"),
    path.join(home, "snap", "firefox", "common", ".mozilla", "firefox"),
    path.join(home, ".var", "app", "org.mozilla.firefox", ".mozilla", "firefox"),
    ...(env.XDG_CONFIG_HOME ? [path.join(env.XDG_CONFIG_HOME, "mozilla", "firefox")] : []),
  ];
};

/** Profils Firefox directement présents ou déclarés dans profiles.ini. */
export const firefoxProfileDirectories = (profileRoots: readonly string[]): string[] => {
  const profiles = new Set<string>();
  for (const root of profileRoots) {
    profiles.add(root);
    try {
      for (const item of fs.readdirSync(root, { withFileTypes: true })) {
        if (item.isDirectory()) profiles.add(path.join(root, item.name));
      }
    } catch {
      // Le répertoire Firefox peut ne pas exister sur cette machine.
    }

    for (const configDir of new Set([root, path.dirname(root)])) {
      let contents: string;
      try {
        contents = fs.readFileSync(path.join(configDir, "profiles.ini"), "utf8");
      } catch {
        continue;
      }

      let isProfile = false;
      let profilePath: string | undefined;
      let isRelative = true;
      const addProfile = (): void => {
        if (isProfile && profilePath) {
          profiles.add(isRelative ? path.resolve(configDir, profilePath) : path.normalize(profilePath));
        }
      };
      for (const line of contents.replace(/^\uFEFF/, "").split(/\r?\n/)) {
        const section = /^\s*\[([^\]]+)\]\s*$/.exec(line)?.[1];
        if (section) {
          addProfile();
          isProfile = /^Profile\d+$/i.test(section);
          profilePath = undefined;
          isRelative = true;
          continue;
        }
        if (!isProfile) continue;
        const [key, ...valueParts] = line.split("=");
        const value = valueParts.join("=").trim();
        if (key?.trim().toLowerCase() === "path") profilePath = value;
        if (key?.trim().toLowerCase() === "isrelative") isRelative = value !== "0";
      }
      addProfile();
    }
  }
  return [...profiles];
}

/** Extension React DevTools dans les profils Firefox : dossier décompressé ou package `.xpi`. */
export const findFirefoxReactDevTools = (
  profileRoots: readonly string[],
): { path: string; archived: boolean } | undefined => {
  for (const profile of firefoxProfileDirectories(profileRoots)) {
    const extensions = path.join(profile, "extensions");
    const unpacked = path.join(extensions, FIREFOX_REACT_DEVTOOLS_ID);
    if (fs.existsSync(path.join(unpacked, "manifest.json"))) {
      return { path: unpacked, archived: false };
    }
    const xpi = `${unpacked}.xpi`;
    if (fs.existsSync(xpi)) return { path: xpi, archived: true };
  }
  return undefined;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Adapte les quelques clés spécifiques au manifeste Firefox pour Chromium/Electron. */
export const adaptFirefoxManifestForElectron = (extensionDir: string): void => {
  const manifestPath = path.join(extensionDir, "manifest.json");
  const parsed: unknown = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (!isRecord(parsed)) throw new Error("Manifeste Firefox React DevTools invalide");

  if (parsed.manifest_version === 3 && isRecord(parsed.background) && Array.isArray(parsed.background.scripts)) {
    const scripts = parsed.background.scripts;
    if (scripts.length !== 1 || typeof scripts[0] !== "string") {
      throw new Error("Le manifeste Firefox React DevTools contient des scripts de fond non compatibles");
    }
    delete parsed.background.scripts;
    parsed.background.service_worker = scripts[0];
  }

  delete parsed.browser_specific_settings;
  if (Array.isArray(parsed.web_accessible_resources)) {
    for (const resource of parsed.web_accessible_resources) {
      if (isRecord(resource)) delete resource.extension_ids;
    }
  }

  fs.writeFileSync(manifestPath, `${JSON.stringify(parsed, null, 2)}\n`);
};

/** Electron charge les extensions décompressées ; extrait donc le XPI Firefox vers les données dev du launcher. */
export const unpackFirefoxExtension = async (xpiPath: string, outputDir: string): Promise<string> => {
  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });
  const { default: unzipper } = await import("unzipper");
  const archive = await unzipper.Open.file(xpiPath);
  for (const file of archive.files) {
    if (file.type === "Directory") continue;
    const relative = file.path.replace(/\\/g, "/");
    const destination = path.resolve(outputDir, relative);
    if (!isPathInside(outputDir, destination)) {
      throw new Error(`Chemin d'extension Firefox hors destination : ${file.path}`);
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    await pipeline(file.stream(), fs.createWriteStream(destination));
  }
  if (!fs.existsSync(path.join(outputDir, "manifest.json"))) {
    throw new Error("manifest.json absent de l'extension Firefox React DevTools");
  }
  adaptFirefoxManifestForElectron(outputDir);
  return outputDir;
};

/** Dossier de la version la plus récente parmi les extensions `ids` dans l'un des `roots` ; undefined si absente. */
export const findExtensionDir = (roots: readonly string[], ids: readonly string[]): string | undefined => {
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
      if (latest && fs.existsSync(path.join(dir, latest, "manifest.json"))) return path.join(dir, latest);
    }
  }
  return undefined;
};

/** Charge React DevTools si on la trouve ; ne bloque jamais le démarrage. */
export const loadDevExtensions = async (): Promise<void> => {
  try {
    const explicitPath = process.env.REACT_DEVTOOLS_PATH;
    let dir =
      explicitPath || findExtensionDir(extensionRoots(process.platform, process.env, os.homedir()), REACT_DEVTOOLS_IDS);
    const firefoxRoots = firefoxProfileRoots(process.platform, process.env, os.homedir());
    const firefox = dir
      ? undefined
      : findFirefoxReactDevTools(firefoxRoots);
    if (!dir && !firefox) {
      console.log(
        `ℹ️  React DevTools introuvable : installe-la dans Chrome / Edge / Brave / Opera / Firefox, ou indique REACT_DEVTOOLS_PATH. Profils Firefox vérifiés : ${firefoxRoots.join(", ")}`,
      );
      return;
    }
    const { app, session } = await import("electron"); // import tardif : le module reste testable hors Electron
    if (explicitPath?.toLowerCase().endsWith(".xpi")) {
      dir = await unpackFirefoxExtension(
        explicitPath,
        path.join(app.getPath("userData"), "dev-extensions", "react-devtools-firefox"),
      );
    } else if (!dir && firefox) {
      dir = firefox.archived
        ? await unpackFirefoxExtension(
            firefox.path,
            path.join(app.getPath("userData"), "dev-extensions", "react-devtools-firefox"),
          )
        : firefox.path;
    }
    if (!dir) throw new Error("Aucun chemin de React DevTools à charger");
    const extension = await session.defaultSession.extensions.loadExtension(dir, { allowFileAccess: true });
    console.log(`🧩 Extension chargée : ${extension.name} ${extension.version}`);
  } catch (error) {
    console.warn(
      "Impossible de charger React DevTools (les extensions Firefox ne sont pas toutes compatibles avec Electron) :",
      error,
    );
  }
};
