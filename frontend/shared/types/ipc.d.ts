/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Contrat IPC : ce que le preload expose au renderer via `contextBridge`.
 * Le preload implémente ces interfaces, le renderer les consomme via `window`.
 */

import type { ActionResult } from "./common.js";
import type {
  Channel,
  LatestEditRequest,
  LatestEditResult,
  OutputFile,
  PublishedVersionsReport,
  RemoteGameFiles,
  ZipSummary,
  ArchiveFormat,
  ArchiveProgress,
  InstanceId,
  InstanceInfos,
  InstanceReport,
  RollbackState,
  OldVersionInfo,
  InstanceSettingValue,
  InstanceStatus,
  DeprecatedInstall,
  InstanceSummary,
  InstanceSyncProgress,
  UninstallProgress,
  InstanceSyncResult,
  DepotOutput,
  DepotInfo,
  ModsApi,
  ModsListResult,
  ReleaseComparison,
  ModUpdatesResult,
  DepotVersionResult,
  DepotVersionsOutput,
  DepotVersionsProgress,
  DepotVersionsRequest,
  ToolsHashFileSummary,
  ToolsHashSummary,
  ToolsLinkCheck,
  EntryOptionSpec,
  ModScanResult,
  ModVerdict,
  ToolsProgress,
} from "./instance.js";
import type { SettingKey, Settings } from "./settings.js";

export type Listener<T> = (data: T) => void;

/** `window.electron_API` (fenêtre principale). */
export interface ElectronAPI {
  // general
  close(): void;

  // main window
  minimize(): void;
  maximize(): void;
  isMaximized(): Promise<boolean>;
  onMaximize(callback: () => void): void;
  onUnmaximize(callback: () => void): void;
  removeOnMaximize(callback: () => void): void;
  removeOnUnmaximize(callback: () => void): void;

  // infos
  versionLauncher(): Promise<string>;

  // jeux : une seule API pour toutes les instances (`id` = Valheim-Valkream-v2, SevenDtoD-Valkream-v2…)
  getInstances(): Promise<InstanceSummary[]>;
  /** Serveur de jeu, événement et maintenance. */
  getInstanceInfos(id: InstanceId, channel?: Channel): Promise<InstanceInfos>;
  /** Statut d'accueil : installé ? à jour ? jouable ? */
  getInstanceStatus(id: InstanceId, channel: Channel): Promise<InstanceStatus>;
  /** Rapport détaillé (onglets Mods et Debug). `verify` contrôle aussi les fichiers sur le disque. */
  getInstanceReport(
    id: InstanceId,
    channel: Channel,
    options?: { verify?: boolean }
  ): Promise<InstanceReport>;
  /** Installe / met à jour. `repair` retélécharge aussi les fichiers modifiés ou manquants. */
  syncInstance(
    id: InstanceId,
    channel: Channel,
    options?: { repair?: boolean }
  ): Promise<InstanceSyncResult>;
  /** Solution « localiser l'installation » : choisit le dossier du jeu. Retourne le dossier, `null` si annulé. */
  pickInstanceSource(id: InstanceId, channel: Channel): Promise<string | null>;
  /** Oublie le dossier de jeu choisi (retour à la bibliothèque Steam). */
  clearInstanceSource(id: InstanceId, channel: Channel): Promise<void>;
  /** Solution « DepotDownloader » : télécharge la version exacte (connexion par QR code). Retourne le dossier. */
  depotDownloadInstance(id: InstanceId, channel: Channel): Promise<string>;
  /** Informations de l'écran affiché avant la première utilisation de DepotDownloader. */
  getDepotInfo(id: InstanceId, channel: Channel): Promise<DepotInfo>;
  cancelDepotDownload(id: InstanceId, channel: Channel): Promise<void>;
  /** Sortie de DepotDownloader (lignes, dont le QR code) et progression. */
  onDepotOutput(callback: (data: DepotOutput) => void): void;
  removeDepotOutputListeners(): void;
  // outils admin (onglet Tools) : les dossiers sont choisis par boîte de dialogue côté main
  /** Choisit un dossier puis le hashe (même algorithme que le launcher). `null` si annulé. */
  toolsHashFolder(ignore: string[]): Promise<ToolsHashSummary | null>;
  toolsHashFile(ignore: string[]): Promise<ToolsHashFileSummary | null>;
  toolsDepotVersions(request: DepotVersionsRequest): Promise<DepotVersionsOutput>;
  toolsDepotCancel(): Promise<void>;
  toolsDepotExport(results: DepotVersionResult[], snippet: string): Promise<{ output: string } | null>;
  onToolsDepotProgress(callback: (data: DepotVersionsProgress) => void): void;
  removeToolsDepotProgressListeners(): void;
  onToolsArchiveProgress(callback: (data: ArchiveProgress) => void): void;
  removeToolsArchiveProgressListeners(): void;
  /** Écrit `hash.json` + `hash/` du dernier dossier hashé dans un dossier choisi. `null` si annulé. */
  toolsExportHash(ignore: string[]): Promise<{ output: string } | null>;
  /** Vérifie une clé API Nexus Mods (compte et Premium) ; lève une erreur si elle est refusée. */
  nexusValidateKey(key: string): Promise<{ name: string; premium: boolean }>;
  /** Liste `Auteur-Nom-Version` (texte, JSON ou lien) → mods avec image, description et lien. `key` : chemin du tableau dans un JSON (ex : `dependencies`). Un lien de page Thunderstore donne le mod (+ ses dépendances si `withDependencies`, défaut oui). */
  toolsModsList(source: string, api?: ModsApi, key?: string, withDependencies?: boolean, community?: string): Promise<ModsListResult>;
  /** Choisit un fichier de liste (txt / json / md, 1 Mo max) et renvoie son texte. `null` si annulé. */
  toolsOpenTextFile(): Promise<{ name: string; text: string } | null>;
  /** Exporte les réglages du launcher (sans la clé API) dans un fichier choisi. Chemin écrit, `null` si annulé. */
  toolsSettingsExport(): Promise<string | null>;
  /** Importe des réglages depuis un export (clés connues et valides seulement). `null` si annulé. */
  toolsSettingsImport(): Promise<{ applied: number; ignored: string[] } | null>;
  /** Compare deux `latest.yml` (texte + nom de fichier) : entrées ajoutées, retirées et champs modifiés. */
  toolsCompareReleases(a: { name: string; text: string }, b: { name: string; text: string }): Promise<ReleaseComparison>;
  /** Assistant de mise à jour : applique des opérations sur un latest.yml (commentaires conservés) et résume les changements. */
  toolsLatestEdit(request: LatestEditRequest): Promise<LatestEditResult>;
  /** Fichiers en ligne d'un jeu pour un canal (latest, événement, maintenance, notes de version). */
  toolsRemoteGame(id: InstanceId, channel: Channel): Promise<RemoteGameFiles>;
  /** Texte d'un fichier du serveur (lien `/games/...` ou URL https). */
  toolsFetchText(link: string): Promise<string>;
  toolsEntryOptions(): Promise<EntryOptionSpec[]>;
  toolsScanMods(): Promise<ModScanResult | null>;
  toolsClassifyMods(ids: string[]): Promise<ModVerdict[]>;
  toolsZipMods(names: string[], format?: ArchiveFormat): Promise<ZipSummary | null>;
  /** Archive zip d'un dossier choisi (`ignore` = motifs du `to_ignore`) : taille et sha256 ; `null` si annulé. */
  toolsBuildZip(ignore: string[], format?: ArchiveFormat, folder?: string): Promise<ZipSummary | null>;
  /** Écrit les fichiers dans un dossier choisi, à leur place dans l'arborescence du serveur. */
  /** Choix du dossier du serveur puis analyse des versions publiées d'un jeu (`null` si annulé). */
  toolsVersionsScan(gameId: string): Promise<PublishedVersionsReport | null>;
  /** Supprime des versions (leur latest et ce qu'elles seules utilisent) et, si demandé, les fichiers orphelins. */
  toolsVersionsDelete(directory: string, gameId: string, versions: string[], orphans: boolean): Promise<{ deleted: number; freed: number }>;
  toolsSaveFiles(files: OutputFile[]): Promise<{ directory: string; written: string[] } | null>;
  /** Vérifie que les liens de téléchargement d'un `latest.yml` (texte + nom de fichier) répondent. */
  toolsCheckLinks(file: { name: string; text: string }): Promise<ToolsLinkCheck[]>;
  /** Vérifie les versions d'une liste `Auteur-Nom-Version` (texte, JSON ou lien) contre Thunderstore / Hexium. */
  toolsModUpdates(source: string, api?: ModsApi, key?: string): Promise<ModUpdatesResult>;
  /** Progression de l'outil en cours (hash d'un dossier, liste de mods). */
  onToolsProgress(callback: (data: ToolsProgress) => void): void;
  removeToolsProgressListeners(): void;
  /** Enregistre un texte via « Enregistrer sous ». Retourne le chemin, `null` si annulé. */
  toolsSaveText(defaultName: string, text: string): Promise<string | null>;
  /** Journal d'installation du canal (texte). */
  getInstanceLog(id: InstanceId, channel: Channel): Promise<string>;
  /** Annule la synchronisation en cours de ce canal (sans effet s'il n'y en a pas). */
  cancelInstanceSync(id: InstanceId, channel: Channel): Promise<void>;
  /** Pause / reprise des téléchargements en cours ; renvoie l'état de pause appliqué. */
  setTransfersPaused(paused: boolean): Promise<boolean>;
  /** Retours en arrière possibles pour cette installation. */
  /** Entrées d'une ancienne version archivée sur le serveur (admin). */
  getOldVersion(id: InstanceId, channel: Channel, version: string): Promise<OldVersionInfo[]>;
  /** Installe une entrée dans la version d'une ancienne version archivée, puis l'épingle (admin). */
  installOldVersion(id: InstanceId, channel: Channel, version: string, entry: string): Promise<InstanceSyncResult>;
  getRollbackState(id: InstanceId, channel: Channel): Promise<RollbackState>;
  /** Remet l'entrée à la version d'avant sa dernière mise à jour. */
  rollbackEntry(id: InstanceId, channel: Channel, entry: string): Promise<void>;
  /** « Mettre à jour quand même » : l'entrée redevient proposée en mise à jour. */
  unpinEntry(id: InstanceId, channel: Channel, entry: string): Promise<void>;
  getTransfersPaused(): Promise<boolean>;
  /** Lit les notes de version publiées par lien (`https://…` ou `/…` du serveur de fichiers). */
  fetchChangelog(link: string): Promise<string>;
  /** Aperçu de la commande exécutée au lancement (commande, arguments, dossier de travail). Debug / admin. */
  launchPreview(id: InstanceId, channel: Channel): Promise<string>;
  launchInstance(id: InstanceId, channel: Channel): Promise<void>;
  openInstanceFolder(id: InstanceId, channel: Channel): Promise<void>;
  uninstallInstance(id: InstanceId, channel: Channel): Promise<void>;
  /** Installations du disque que le launcher ne propose plus (id retiré, désactivé, canal supprimé). */
  getDeprecatedInstalls(): Promise<DeprecatedInstall[]>;
  /** Désinstalle une installation même si son id ou son canal n'existe plus. */
  uninstallDeprecated(id: string, channel: Channel): Promise<void>;
  /** Progression d'une désinstallation (installation normale ou obsolète). */
  onUninstallProgress(callback: Listener<UninstallProgress>): void;
  removeUninstallProgressListeners(): void;
  onInstanceProgress(callback: Listener<InstanceSyncProgress>): void;
  removeInstanceProgressListeners(): void;
  setInstanceSetting(
    id: InstanceId,
    channel: Channel,
    name: string,
    value: InstanceSettingValue
  ): Promise<Record<string, InstanceSettingValue>>;

  // utils
  openLink(url: string): Promise<void>;
  getSettings<K extends SettingKey>(key: K): Promise<Settings[K]>;
  setSettings<K extends SettingKey>(key: K, value: Settings[K]): Promise<boolean>;
  openDevTools(): Promise<void>;
  openAppData(): Promise<string>;
  uninstallLauncher(): Promise<ActionResult>;
  /** Dossier d'installation des jeux (réglage général). */
  /** Dossier des jeux, espace libre du volume, et `needsChoice` : premier lancement, choix à demander. */
  getGamesRoot(): Promise<GamesRootInfo>;
  /** Garde le dossier proposé (le choix n'est plus redemandé). */
  confirmGamesRoot(): Promise<void>;
  /** Déplacement du dossier des jeux en cours (fichiers copiés / total). */
  getGamesRootMove(): Promise<GamesRootMove>;
  onGamesRootProgress(callback: (progress: GamesRootMove) => void): void;
  removeGamesRootProgressListeners(): void;
  /** Choisit un nouveau dossier et y déplace les jeux (atomique). `null` si annulé. */
  changeGamesRoot(): Promise<string | null>;
  resetGamesRoot(): Promise<string>;
  chooseFolder(): Promise<string | null>;
}

/** `window.electron_API` (fenêtre de mise à jour). */
export interface ElectronUpdaterAPI {
  checkForUpdates(): void;
  onUpdateStatus(callback: Listener<string>): void;
  onLaunchMainWindow(callback: () => void): void;
  removeUpdateListeners(): void;
  closeUpdateWindow(): void;
  openMainWindow(): void;
}

export interface GamesRootInfo {
  path: string;
  isDefault: boolean;
  freeBytes: number | null;
  needsChoice: boolean;
}

export interface GamesRootMove {
  active: boolean;
  /** Octets copiés. */
  done: number;
  /** Octets à copier. */
  total: number;
}
