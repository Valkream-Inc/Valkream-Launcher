/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Validation d'une entrée de `latest.yml` (type, contenu, hash, options) : liste d'erreurs lisibles.
 */

import { isLocalContent, parseLocalContent } from "../install/files/local-content.js";
import { isValidKey } from "../../lib/format/json-key.js";
import { classifyLink, isFetchableLink, isPerPlatformContent } from "./link.js";
import { isSafeRelativePath } from "../../lib/fs/paths.js";
import { isValidRange } from "../../lib/format/version.js";
import { isNonEmptyString, isObject, isSha256 } from "../../lib/format/guards.js";

export const ENTRY_TYPES = [
  "zip_url",
  "hash_url",
  "thunderstore_modpack_url",
  "steam_library",
  "depot_steam",
  "nexus_modpack_url",
  "curseforge_modpack_url",
  "empty",
];

/** Types dont `content` est un manifeste de hash (`{ fichier: sha256 }`). */
const isHashType = (type: string): boolean => type === "hash_url" || type === "steam_library" || type === "depot_steam";
/** Types dont le jeu est un manifeste de hash fourni par Steam (et non hébergé). */
const isSteamType = (type: string): boolean => type === "steam_library" || type === "depot_steam";

const NEXUS_REFERENCE = /^[a-z0-9_]+-\d+-\d+$/; // jeu-idMod-idFichier
const THUNDERSTORE_DEPENDENCY = /^[^-\s]+-[^-\s]+-[^\s]+$/; // Auteur-Nom-Version
const CURSEFORGE_REFERENCE = /^[1-9]\d*-[1-9]\d*$/; // projectId-fileId
const isCurseForgeId = (value: unknown): boolean =>
  (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))) &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) > 0;

const isModpackType = (type: string): boolean =>
  type === "thunderstore_modpack_url" || type === "nexus_modpack_url" || type === "curseforge_modpack_url";

const checkContentValue = (
  type: string,
  content: unknown,
  where: string,
): string[] => {
  if (typeof content === "string" && isLocalContent(content)) {
    if (!isHashType(type) && !isModpackType(type)) {
      return [`${where} : local: réservé aux manifestes de hash, aux providers Steam et aux modpacks`];
    }
    return parseLocalContent(content) ? [] : [`${where} : local:<entrée>/<fichier> attendu (chemin relatif sûr) : ${content}`];
  }

  if (typeof content === "string") {
    return isFetchableLink(content)
      ? []
      : [`${where} : lien invalide (attendu http(s)://… ou /chemin) : ${content}`];
  }

  if (type === "zip_url") {
    return [`${where} : un lien vers l'archive est attendu`];
  }

  if (Array.isArray(content)) {
    if (isHashType(type)) return [`${where} : lien ou manifeste {chemin: sha256} attendu`];
    const nexus = type === "nexus_modpack_url";
    const curseforge = type === "curseforge_modpack_url";
    return content.flatMap((item, index) =>
      typeof item === "string" &&
      (nexus ? NEXUS_REFERENCE : curseforge ? CURSEFORGE_REFERENCE : THUNDERSTORE_DEPENDENCY).test(item)
        ? []
        : [`${where}[${index}] : ${nexus ? "« jeu-idMod-idFichier » (ex : valheim-1234-5678)" : curseforge ? "« projectId-fileId » (ex : 12345-67890)" : "« Auteur-Nom-Version »"} attendu`],
    );
  }

  if (isObject(content)) {
    if (type === "curseforge_modpack_url") {
      if (!Array.isArray(content.files)) return [`${where}.files : liste CurseForge attendue`];
      const errors = content.files.flatMap((item, index) => {
        if (!isObject(item)) {
          return typeof item === "string" && CURSEFORGE_REFERENCE.test(item)
            ? []
            : [`${where}.files[${index}] : projectID et fileID numériques attendus`];
        }
        const projectId = item.projectID ?? item.projectId;
        const fileId = item.fileID ?? item.fileId;
        return isCurseForgeId(projectId) && isCurseForgeId(fileId)
          ? []
          : [`${where}.files[${index}] : projectID et fileID numériques attendus`];
      });
      if (content.overrides !== undefined && (typeof content.overrides !== "string" || !isSafeRelativePath(content.overrides))) {
        errors.push(`${where}.overrides : chemin relatif sûr attendu`);
      }
      return errors;
    }
    if (!isHashType(type)) return [`${where} : lien ou liste attendu`];
    return Object.entries(content).flatMap(([filePath, hash]) => [
      ...(isSafeRelativePath(filePath) ? [] : [`${where}.${filePath} : chemin invalide`]),
      ...(isSha256(hash)
        ? []
        : [`${where}.${filePath} : sha256 attendu`]),
    ]);
  }

  return [`${where} : lien, liste ou manifeste attendu`];
};

const checkPathList = (value: unknown, where: string): string[] => {
  if (!Array.isArray(value)) return [`${where} : tableau attendu`];
  return value.flatMap((item, index) =>
    typeof item === "string" && isSafeRelativePath(item)
      ? []
      : [`${where}[${index}] : chemin relatif sûr attendu (sans « .. », ni lecteur)`],
  );
};

const normalizedPath = (value: string): string =>
  value
    .replace(/\\/g, "/")
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".")
    .join("/")
    .toLowerCase();

const checkPreserveList = (value: unknown, where: string): string[] => {
  if (!Array.isArray(value)) return [`${where} : tableau attendu`];
  return value.flatMap((item, index) => {
    const at = `${where}[${index}]`;
    if (typeof item === "string") {
      return isSafeRelativePath(item) ? [] : [`${at} : chemin relatif sûr attendu`];
    }
    if (!isObject(item)) return [`${at} : chemin ou { path, from } attendu`];
    const errors: string[] = [];
    if (typeof item.path !== "string" || !isSafeRelativePath(item.path)) {
      errors.push(`${at}.path : chemin relatif sûr attendu`);
    }
    if (item.from !== undefined && !isValidRange(item.from)) {
      errors.push(`${at}.from : plage de versions invalide (ex : >=1.2.0, 1.x, *)`);
    }
    for (const key of Object.keys(item)) {
      if (key !== "path" && key !== "from") errors.push(`${at}.${key} : clé inconnue (path, from)`);
    }
    return errors;
  });
};

/**
 * Une chaîne « lien » (`https://…`, `/chemin`) tient lieu de valeur pour les options de
 * données : le fichier est lu avant la validation (`flattenRelease`). Si la lecture a
 * échoué, l'erreur est déjà dans le rapport, inutile d'en ajouter une seconde ici.
 */
const isDataLink = (value: unknown): boolean => typeof value === "string" && isFetchableLink(value);

export const checkEntry = (entry: unknown, where: string): string[] => {
  if (!isObject(entry)) return [`${where} : objet attendu`];
  const errors: string[] = [];

  if (!isNonEmptyString(entry.version) && typeof entry.version !== "number") {
    errors.push(`${where}.version : requise`);
  }

  // Injecté depuis la config main (entryPaths) par `flattenRelease`.
  if (entry.path === undefined) {
    errors.push(`${where}.path : aucun dossier d'installation dans la config main (entryPaths) pour cette entrée`);
  } else if (!isNonEmptyString(entry.path) || !isSafeRelativePath(entry.path) || normalizedPath(entry.path) === "") {
    errors.push(`${where}.path : chemin relatif sûr requis (sans « .. », ni lecteur)`);
  }
  if (entry.installPaths !== undefined) {
    const paths = entry.installPaths;
    if (!Array.isArray(paths) || paths.length < 2) {
      errors.push(`${where}.installPaths : au moins deux chemins attendus`);
    } else {
      errors.push(...checkPathList(paths, `${where}.installPaths`));
      if (paths[0] !== entry.path) errors.push(`${where}.installPaths[0] : doit correspondre à path`);
      const normalized = paths
        .filter((item): item is string => typeof item === "string")
        .map(normalizedPath);
      if (
        normalized.some((item) => item === "") ||
        normalized.some((item, index) =>
          normalized.some((other, otherIndex) =>
            index !== otherIndex && (item === other || item.startsWith(`${other}/`) || other.startsWith(`${item}/`)),
          ),
        )
      ) {
        errors.push(`${where}.installPaths : destinations identiques ou imbriquées interdites`);
      }
    }
  }

  const type = typeof entry.type === "string" ? entry.type : "";
  if (!ENTRY_TYPES.includes(type) && !isDataLink(entry.type)) {
    errors.push(`${where}.type : ${ENTRY_TYPES.join(", ")} attendu`);
  }

  if (
    entry.hash !== undefined &&
    !isDataLink(entry.hash) &&
    !(isSha256(entry.hash))
  ) {
    errors.push(`${where}.hash : sha256 hexadécimal attendu`);
  }

  if (type === "empty") {
    // Rien à télécharger : ni content ni hash n'ont de sens.
  } else if (entry.content === undefined || entry.content === null) {
    errors.push(`${where}.content : requis`);
  } else if (ENTRY_TYPES.includes(type)) {
    const content = entry.content as Parameters<typeof isPerPlatformContent>[0];
    if (isPerPlatformContent(content)) {
      for (const [platform, value] of Object.entries(content)) {
        errors.push(...checkContentValue(type, value, `${where}.content.${platform}`));
      }
    } else {
      errors.push(...checkContentValue(type, content, `${where}.content`));
    }
  }

  // `steam_library` : `hash-folder` est facultatif (fichiers à nous absents de Steam : config, mods…)
  if (type === "hash_url" && !isFetchableLink(entry["hash-folder"])) {
    errors.push(`${where}.hash-folder : URL de base des fichiers requise`);
  } else if (isSteamType(type) && entry["hash-folder"] !== undefined && !isFetchableLink(entry["hash-folder"])) {
    errors.push(`${where}.hash-folder : URL de base des fichiers attendue`);
  }

  if (entry.buildid !== undefined && !isDataLink(entry.buildid)) {
    if (!isSteamType(type)) errors.push(`${where}.buildid : réservé à steam_library et depot_steam`);
    else if (typeof entry.buildid !== "string" && typeof entry.buildid !== "number") errors.push(`${where}.buildid : numéro de build attendu`);
  }

  if (entry["steam-beta"] !== undefined && !isSteamType(type)) {
    errors.push(`${where}.steam-beta : réservé à steam_library et depot_steam`);
  } else if (entry["steam-beta"] !== undefined && !isNonEmptyString(entry["steam-beta"])) {
    errors.push(`${where}.steam-beta : nom de branche attendu`);
  }

  if (entry.depot !== undefined) {
    const depot = entry.depot;
    if (!isSteamType(type)) errors.push(`${where}.depot : réservé à steam_library et depot_steam`);
    else if (!isObject(depot) || !/^\d{1,20}$/.test(String(depot.id)) || !/^\d{1,20}$/.test(String(depot.manifest))) {
      errors.push(`${where}.depot : { id, manifest } numériques attendus`);
    }
  }

  if (type === "depot_steam" && entry.depot === undefined) {
    errors.push(`${where}.depot : requis pour depot_steam (le jeu est toujours téléchargé avec DepotDownloader)`);
  }

  if (entry.key !== undefined && !isDataLink(entry.key)) {
    if (!isHashType(type) && !isModpackType(type)) {
      errors.push(`${where}.key : réservé aux manifestes de hash, aux providers Steam et aux modpacks`);
    } else if (typeof entry.key !== "string" || !isValidKey(entry.key)) {
      errors.push(`${where}.key : chemin pointé attendu (ex : dependencies.mods, ou « . »)`);
    }
  }

  if (entry.zip !== undefined) {
    if (type !== "hash_url") errors.push(`${where}.zip : réservé à hash_url`);
    else if (!isFetchableLink(entry.zip)) errors.push(`${where}.zip : lien de l'archive attendu`);
  }

  if (entry.folder_in_zip !== undefined && !isDataLink(entry.folder_in_zip)) {
    if (type !== "zip_url" && type !== "hash_url") {
      errors.push(`${where}.folder_in_zip : réservé à zip_url et hash_url`);
    } else if (typeof entry.folder_in_zip === "string") {
      if (!isSafeRelativePath(entry.folder_in_zip)) errors.push(`${where}.folder_in_zip : chemin relatif sûr attendu`);
    } else if (Array.isArray(entry.folder_in_zip)) {
      errors.push(...checkPathList(entry.folder_in_zip, `${where}.folder_in_zip`));
      const pathCount = Array.isArray(entry.installPaths) ? entry.installPaths.length : 1;
      if (entry.folder_in_zip.length !== pathCount) {
        errors.push(`${where}.folder_in_zip : ${pathCount} valeur(s) attendue(s), une par destination`);
      }
    } else {
      errors.push(`${where}.folder_in_zip : chemin relatif sûr ou liste de chemins attendue`);
    }
  }

  if (entry["api-url"] !== undefined) {
    const apiUrl = entry["api-url"];
    const isApiType = type === "thunderstore_modpack_url" || type === "nexus_modpack_url";
    if (!isApiType) errors.push(`${where}.api-url : réservé à thunderstore et nexus`);
    else if (typeof apiUrl !== "string" || classifyLink(apiUrl) !== "url") {
      errors.push(`${where}.api-url : URL http(s) attendue`);
    }
  }

  if (entry["api-urls"] !== undefined && !isDataLink(entry["api-urls"])) {
    const urls = entry["api-urls"];
    if (type !== "thunderstore_modpack_url") errors.push(`${where}.api-urls : réservé à thunderstore_modpack_url`);
    else if (urls === null || typeof urls !== "object" || Array.isArray(urls)) {
      errors.push(`${where}.api-urls : objet { Auteur-Nom: URL } attendu`);
    } else {
      for (const [mod, url] of Object.entries(urls)) {
        if (!/^[^-\s]+-[^-\s]+$/.test(mod)) errors.push(`${where}.api-urls.${mod} : « Auteur-Nom » attendu`);
        else if (typeof url !== "string" || classifyLink(url) !== "url") errors.push(`${where}.api-urls.${mod} : URL http(s) attendue`);
      }
    }
  }

  for (const key of ["gameFolderToRemove", "to_ignore"] as const) {
    if (entry[key] !== undefined && !isDataLink(entry[key])) errors.push(...checkPathList(entry[key], `${where}.${key}`));
  }

  if (entry.gameFolderToPreserve !== undefined && !isDataLink(entry.gameFolderToPreserve)) {
    errors.push(...checkPreserveList(entry.gameFolderToPreserve, `${where}.gameFolderToPreserve`));
  }

  if (entry.optional !== undefined && !isDataLink(entry.optional)) {
    if (!isObject(entry.optional) || !isNonEmptyString(entry.optional.setting)) {
      errors.push(`${where}.optional : { setting: <nom du réglage> } attendu`);
    }
  }

  if (entry.dependencies !== undefined && !isDataLink(entry.dependencies)) {
    const dependencies = entry.dependencies;
    if (type !== "thunderstore_modpack_url") {
      errors.push(`${where}.dependencies : réservé à thunderstore_modpack_url`);
    } else if (!isObject(dependencies)) {
      errors.push(`${where}.dependencies : objet attendu ({ skip?: [Auteur-Nom] })`);
    } else if (
      dependencies.skip !== undefined &&
      !(Array.isArray(dependencies.skip) && dependencies.skip.every(isNonEmptyString))
    ) {
      errors.push(`${where}.dependencies.skip : liste de dossiers « Auteur-Nom » attendue`);
    }
  }

  return errors;
};

