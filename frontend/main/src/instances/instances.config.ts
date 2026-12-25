/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Config main de chaque instance.
 * Ajouter une instance = ajouter une entrée ici, une dans `renderer/src/instances`
 * et un dossier `backend/public/games/<id>/` avec son `index.config.json`.
 */

import type { InstanceMainConfig } from "./instances.types.js";

/** Réglages par défaut d'une instance (le joueur peut les changer dans Réglages > Game). */
const DEFAULT_SETTINGS = {
  launchSteam: true,
  launcherBehavior: "close",
} as const;

const instancesConfig: InstanceMainConfig[] = [
  {
    id: "Valheim-Valkream-v2",
    server: {
      type: "valheim",
      host: "51.222.46.122",
      port: 2457,
      timeout: 2000,
    },
    indexUrl: "/games/Valheim-Valkream-v2/index.config.json",
    // Où chaque entrée du latest.yml s'installe (relatif à la racine de l'installation).
    entryPaths: {
      valheim: "game",
      bepinex: "game",
      "mods-thunderstore": "game/BepInEx/plugins",
      "mods-admin": "game/BepInEx/plugins",
      "mods-boostfps": "game/BepInEx/plugins",
      "mods-boostgraphic": "game/BepInEx/plugins",
      configs: "game/BepInEx/config",
    },
    // Relatifs à la racine de l'installation (`instances/<id>/<canal>/`).
    executable: { win32: "game/valheim.exe", linux: "game/valheim.x86_64" },
    steamAppId: 892970,
    launchInServerDetails: false, // bouton « Rejoindre » (steam://connect) dans les détails du serveur
    defaultSettings: DEFAULT_SETTINGS,
  },
  {
    id: "Valheim-Valkream-v3",
    server: {
      type: "valheim",
      host: "51.222.46.122",
      port: 2460,
      timeout: 2000,
    },
    indexUrl: "/games/Valheim-Valkream-v3/index.config.json",
    // "default" évite la répétition quand le chemin est identique sur tous les OS.
    entryPaths: {
      valheim: "game",
      bepinex: "game",
      configs: "game/BepInEx/config",
      "mods-thunderstore": "game/BepInEx/plugins/thunderstore",
      "mods-hexium": "game/BepInEx/plugins/hexium",
      "mods-admin": "game/BepInEx/plugins/admin",
    },
    // Exécutables propres avec injection Doorstop active sur chaque plateforme
    executable: {
      win32: "game/valheim.exe",
      linux: "game/start_game_bepinex.sh",
      darwin: "game/start_game_bepinex.sh",
    },
    steamAppId: 892970,
    launchInServerDetails: false, // bouton « Rejoindre » (steam://connect) dans les détails du serveur
    defaultSettings: DEFAULT_SETTINGS,
  },
  {
    id: "SevenDtoD-Valkream-v2",
    server: {
      type: "sdtd",
      host: "7days.valkream.com",
      port: 26900,
      timeout: 2000,
    },
    indexUrl: "/games/SevenDtoD-Valkream-v2/index.config.json",
    entryPaths: {
      sevendtod: "game",
      modpack: "game/Mods",
    },
    executable: { win32: "game/7DaysToDie.exe" },
    steamAppId: 251570,
    launchInServerDetails: false,
    defaultSettings: DEFAULT_SETTINGS,
  },
  {
    id: "WindRose-Valkream-v1",
    server: {
      type: "windrose",
      host: "51.222.46.122",
      port: 7777,
      timeout: 2000,
    },
    indexUrl: "/games/WindRose-Valkream-v1/index.config.json",
    entryPaths: {
      windrose: "game",
      // Les entrées `build-*` partagent le contenu : chaque entrée installe maintenant vers client + serveur.
      ue4ss: ["game/R5/Binaries/Win64", "game/R5/Builds/WindowsServer/R5/Binaries/Win64"],
      "mods-ue4ss-1": [
        "game/R5/Binaries/Win64/ue4ss/Mods",
        "game/R5/Builds/WindowsServer/R5/Binaries/Win64/ue4ss/Mods",
      ],
      "mods-ue4ss-2": [
        "game/R5/Binaries/Win64/ue4ss/Mods",
        "game/R5/Builds/WindowsServer/R5/Binaries/Win64/ue4ss/Mods",
      ],
      "mods-admin-ue4ss": [
        "game/R5/Binaries/Win64/ue4ss/Mods",
        "game/R5/Builds/WindowsServer/R5/Binaries/Win64/ue4ss/Mods",
      ],
      "mods-logic": ["game/R5/Content/Paks/LogicMods", "game/R5/Builds/WindowsServer/R5/Content/Paks/LogicMods"],
      "mods-r5": ["game/R5/Content/Paks/~mods", "game/R5/Builds/WindowsServer/R5/Content/Paks/~mods"],
      "mods-admin-r5": ["game/R5/Content/Paks/~mods", "game/R5/Builds/WindowsServer/R5/Content/Paks/~mods"],
    },
    steamAppId: 3041230,
    executable: { win32: "game/R5/Binaries/Win64/R5-Win64-Shipping.exe" },
    launchInServerDetails: false, // bouton « Rejoindre » (steam://connect) dans les détails du serveur
    defaultSettings: DEFAULT_SETTINGS,
  },
  {
    id: "OnceHuman-Steam",
    indexUrl: "/games/OnceHuman-Steam/index.config.json",
    entryPaths: {},
    steamAppId: 2139460,
    launchOnly: true,
  },
  {
    id: "WorldOfSeaBattle-Steam",
    indexUrl: "/games/WorldOfSeaBattle-Steam/index.config.json",
    entryPaths: {},
    steamAppId: 2948190,
    launchOnly: true,
  },
  {
    id: "PathOfExile2-Steam",
    indexUrl: "/games/PathOfExile2-Steam/index.config.json",
    entryPaths: {},
    steamAppId: 2694490,
    launchOnly: true,
  },
];

export default instancesConfig;
