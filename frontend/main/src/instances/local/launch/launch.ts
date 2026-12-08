/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Décide comment lancer une instance. Module pur : le lancement réel est fait par l'IPC.
 */

import fs from "fs";
import path from "path";

import type { GamePlatform, InstanceSettingValue } from "@shared/types";

import { resolveInside } from "../../../lib/fs/paths.js";

import { LocalizedError } from "../../../lib/errors/localized-error.js";
import type { InstanceMainConfig } from "../../instances.types.js";
import type { InstallLocations } from "../instance-paths.js";
import { buildLaunchArgs } from "./launch-args.js";

export type LaunchPlan =
  /** Jeu sans exécutable déclaré, lancé par Steam (`launchSteam` actif). */
  | { kind: "steam"; url: string }
  | {
      kind: "executable";
      /** Fichier du jeu, ou commande du PATH (`java`) quand `command` est déclarée. */
      path: string;
      cwd: string;
      args: string[];
      /** `launchSteam` actif : démarrer Steam avant (vérification de possession du jeu). */
      ensureSteam: boolean;
    };

/**
 * - `command` déclarée pour la plateforme : `java` = commande du PATH ; `java/bin/javaw.exe` (avec séparateur)
 *   = programme installé dans l'instance, résolu depuis sa racine ;
 * - sinon l'exécutable déclaré, qui doit exister ;
 * - sans exécutable : Steam lance le jeu si `launchSteam` est actif, sinon erreur.
 * `launchSteam` (avec un `steamAppId`) fait démarrer Steam avant le jeu ; `launchArgs` donne les arguments.
 */
export const planLaunch = (
  config: Pick<
    InstanceMainConfig,
    "steamAppId" | "command" | "launchCwd" | "launchArgs" | "launchOnly"
  > & { server?: { host: string; port: number } },
  locations: InstallLocations,
  settings: Record<string, InstanceSettingValue>,
  {
    platform = process.platform as GamePlatform,
    exists = fs.existsSync,
  }: {
    platform?: GamePlatform;
    exists?: (file: string) => boolean;
  } = {},
): LaunchPlan => {
  // « Launch only » : toujours lancé par Steam, rien n'est installé en local
  if (config.launchOnly) {
    if (config.steamAppId === undefined) throw new LocalizedError("err.noExecutable");
    return { kind: "steam", url: `steam://rungameid/${config.steamAppId}` };
  }
  const ensureSteam =
    settings.launchSteam === true && config.steamAppId !== undefined;
  // Variables du serveur du jeu, utilisables dans `launchArgs` (connexion directe) : {serverHost}, {serverPort}, {serverAddress}
  const withServer = config.server
    ? {
        ...settings,
        serverHost: config.server.host,
        serverPort: config.server.port,
        serverAddress: `${config.server.host}:${config.server.port}`,
      }
    : settings;
  const args = buildLaunchArgs(config.launchArgs, withServer, platform);
  const cwdOverride = config.launchCwd
    ? resolveInside(locations.installDir, config.launchCwd)
    : undefined;

  const command = config.command?.[platform];
  if (command) {
    // Commande avec un séparateur (`java/bin/javaw.exe`) : programme installé DANS l'instance (ex : un Java
    // téléchargé dans `/java`), résolu depuis sa racine et obligatoire. Sans séparateur (`java`) : commande du PATH.
    const bundled = /[\\/]/.test(command);
    const file = bundled
      ? resolveInside(locations.installDir, command)
      : command;
    if (bundled && !exists(file))
      throw new LocalizedError("err.executableMissing", { path: file });
    return {
      kind: "executable",
      path: file,
      cwd: cwdOverride ?? locations.installDir,
      args,
      ensureSteam,
    };
  }

  if (!locations.executable) {
    if (ensureSteam)
      return { kind: "steam", url: `steam://rungameid/${config.steamAppId}` };
    throw new LocalizedError("err.noExecutable");
  }
  if (!exists(locations.executable)) {
    throw new LocalizedError("err.executableMissing", {
      path: locations.executable,
    });
  }
  return {
    kind: "executable",
    path: locations.executable,
    cwd: cwdOverride ?? path.dirname(locations.executable),
    args,
    ensureSteam,
  };
};

/** Quote un argument de ligne de commande s'il contient un espace ou un guillemet (aperçu lisible, pas pour exécuter). */
const quoteArg = (value: string): string => (/[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);

/** Aperçu lisible de ce que le launcher exécutera (onglet Debug) : commande, arguments et dossier de travail. */
export const describeLaunchPlan = (plan: LaunchPlan): string => {
  if (plan.kind === "steam") return plan.url;
  const command = [plan.path, ...plan.args].map(quoteArg).join(" ");
  return `${command}\n(cwd : ${plan.cwd}${plan.ensureSteam ? " — Steam démarré avant" : ""})`;
};
