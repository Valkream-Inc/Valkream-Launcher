/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides communes aux IPC d'instance : validation de l'id et du canal, verrous pendant un déplacement ou une installation.
 */

import type { Channel, GamePlatform } from "@shared/types";

import DirsManager from "../core/dirs.js";
import instancesConfig from "../instances/instances.config.js";
import { installLocations } from "../instances/local/instance-paths.js";
import { deprecatedInstalls, scanInstalledInstances } from "../instances/local/installed-scan.js";
import { getInstanceInstaller, getInstanceRegistry } from "../instances/services.js";
import { LocalizedError } from "../lib/errors/localized-error.js";
import { isMovingGamesRoot } from "../lib/fs/games-root.js";
import { isSyncRunning } from "./sync-registry.js";

export const isChannel = (value: unknown): value is Channel =>
  value === "stable" || value === "beta" || value === "alpha" || value === "old";

/** Pendant le déplacement du dossier des jeux, rien ne doit lancer, installer ni modifier un jeu. */
export const assertNotMoving = (): void => {
  if (isMovingGamesRoot()) throw new LocalizedError("err.rootMoving");
};

/** Valide id et canal reçus du renderer et résout les chemins de l'installation. */
export const resolve = (id: unknown, channel: unknown) => {
  const config = instancesConfig.find((item) => item.id === id);
  if (!config) throw new LocalizedError("err.unknownInstance", { id: String(id) });
  if (!isChannel(channel)) throw new LocalizedError("err.invalidChannel", { channel: String(channel) });
  return {
    config,
    channel,
    locations: installLocations(
      // Dossier des jeux choisi par le joueur (et non le dossier par défaut) : sinon, après un déplacement,
      // le dossier, le journal et les réglages du jeu seraient cherchés au mauvais endroit.
      DirsManager.gamesRoot(),
      config,
      channel,
      process.platform as GamePlatform
    ),
  };
};

/** Refuse de toucher à un dossier pendant une installation, une vérification ou un téléchargement Steam. */
export const assertIdle = (installDir: string): void => {
  if (getInstanceInstaller().isBusy(installDir) || isSyncRunning(`${installDir}#depot`)) {
    throw new LocalizedError("install.alreadyRunning");
  }
};

/** Installations que le launcher ne propose plus (id retiré, instance désactivée, canal supprimé). */
export const listDeprecated = async () =>
  deprecatedInstalls(
    scanInstalledInstances(DirsManager.gamesRoot()),
    new Set(instancesConfig.map((item) => item.id)),
    await getInstanceRegistry().list(),
  );
