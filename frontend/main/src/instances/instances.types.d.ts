/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Types internes au process main pour le système d'instances.
 */

import type { GamePlatform, InstanceId, InstanceSettingValue, RawOption } from "@shared/types";

import type { ServerQueryConfig } from "../types/core.js";
import type { LaunchArgs } from "./local/launch/launch-args.js";

/**
 * Config main d'une instance : ce que le remote n'a pas le droit de décider
 * (chemins d'installation, exécutable) et ce qui ne change qu'avec une release du launcher.
 */
export interface InstanceMainConfig {
  /** Clé commune aux trois couches (main, render, remote). */
  id: InstanceId;
  /** Serveur de jeu interrogé avec GameDig ; absent pour une instance `launchOnly`. */
  server?: ServerQueryConfig;
  /** Lien vers `games/<id>/index.config.json` (`/chemin` relatif au serveur de fichiers, ou URL). */
  indexUrl: string;
  /**
   * Dossier(s) d'installation de chaque entrée du `latest.yml`, par NOM d'entrée, relatif à
   * la racine de l'instance. Le remote ne choisit jamais où le launcher écrit : une entrée
   * absente d'ici est refusée. Une valeur peut être déclinée par plateforme
   * (`{ win32: "game", default: "game-linux" }`) ou être un tableau de chemins pour déployer
   * le même contenu dans plusieurs dossiers ; sans valeur pour la plateforme, l'entrée n'est pas proposée.
   */
  entryPaths: Record<string, RawOption<string | string[]>>;
  /** Exécutable du jeu, relatif à la racine de l'instance. */
  executable?: Partial<Record<GamePlatform, string>>;
  /**
   * Commande lancée à la place de `executable`, par plateforme : `java` = commande du PATH ;
   * `java/bin/javaw.exe` (avec séparateur) = programme installé dans l'instance (ex : Java téléchargé dans `/java`). Le fichier du jeu se passe alors dans `launchArgs` (`-jar`, …).
   */
  command?: Partial<Record<GamePlatform, string>>;
  /** Dossier de lancement, relatif à la racine de l'instance (défaut : dossier de l'exécutable, ou la racine avec `command`). */
  launchCwd?: string;
  /**
   * Arguments passés à l'exécutable, éventuellement selon les réglages (voir `local/launch-args.ts`) :
   * `["-Xmx{ram}M", { when: "fullscreen", args: ["--fullscreen"] }]`.
   */
  launchArgs?: LaunchArgs;
  /**
   * App Steam. Sa présence active le réglage `launchSteam` (démarrer Steam avant le jeu, pour la
   * vérification de possession) et le lien vers la page du jeu dans les réglages.
   */
  steamAppId?: number;
  /**
   * Jeu « launch only » : rien n'est téléchargé en local, le launcher ne fait que lancer le jeu Steam
   * (`steamAppId` obligatoire) et l'afficher dans la palette de jeux Valkream (serveur, événement, maintenance,
   * mods et contributeurs de l'index). Pas de `latest.yml`, pas d'installation, pas de réglages propres au jeu.
   */
  launchOnly?: boolean;
  /**
   * Affiche le bouton « Rejoindre » (`steam://connect/hôte:port`) dans les détails du serveur.
   * À activer pour un jeu Steam que Steam sait connecter directement ; sinon (lancement par
   * `command` / `launchArgs`) c'est « Jouer » qui connecte. Défaut : non.
   */
  launchInServerDetails?: boolean;
  /** Valeurs des réglages tant que le joueur n'en a pas choisi une (`launchSteam`, `launcherBehavior`…). */
  defaultSettings?: Readonly<Record<string, InstanceSettingValue>>;
}
