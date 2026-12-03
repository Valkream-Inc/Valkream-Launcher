/**
 * @author Valkream Team
 * @license MIT-NC
 */

export type LauncherTheme = "old" | "modern" | "futuristic";
export type BackgroundType = "video" | "image" | "3d";
export type LauncherBehavior = "hide" | "close" | "nothing";

/** Réglages persistés dans la base locale (table `configClient`). */
export interface Settings {
  // general
  musicEnabled: boolean;
  /** Notifications système (serveur de retour, maintenance, téléchargements, outils…). Activées par défaut. */
  notificationsEnabled: boolean;
  /** Garder la copie DepotDownloader pour des mises à jour par différence (une seconde copie du jeu sur le disque). */
  keepDepotCache: boolean;
  /** Limite de débit des téléchargements en Ko/s (0 = illimité). */
  downloadLimitKbps: number;
  betaEnabled: boolean;
  /** Afficher les anciennes versions archivées (canal `old`, présentées à part). Activé par défaut. */
  oldEnabled: boolean;
  launcherTheme: LauncherTheme;
  backgroundType: BackgroundType;
  /** Langue de l'interface. */
  language: "fr" | "en";
  /** Clé API personnelle Nexus Mods (provider `nexus_modpack_url`). Locale : jamais envoyée au remote. */
  nexusApiKey: string;
  /** Niveau de zoom de la page des réglages (1 = 100 %). */
  settingsZoom: number;
}

export type SettingKey = keyof Settings;

/** Clés des réglages booléens (toggles). */
export type BooleanSettingKey = {
  [K in SettingKey]: Settings[K] extends boolean ? K : never;
}[SettingKey];
