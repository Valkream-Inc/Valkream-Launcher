/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Assistant de mise à jour (onglet Tools) : types échangés entre le renderer et le main.
 */

export type BumpPart = "major" | "minor" | "patch";

export type EditOp =
  /** `yaml` = nouvelle valeur écrite en YAML ; absent = l'option est retirée. */
  | { op: "set"; tier: string; entry: string; key: string; yaml?: string }
  | { op: "add"; tier: string; entry: string; type: string; yaml?: string }
  | { op: "remove"; tier: string; entry: string }
  | { op: "comment"; tier: string; entry: string; commented: boolean }
  /** Version racine + `buildDate` ; les entrées modifiées (et elles seules) montent d'un cran si leur version est en x.y.z ou un entier. */
  | { op: "bump"; part: BumpPart; now: string };

export interface EntryView {
  tier: string;
  entry: string;
  type: string;
  version: string;
  hash?: string;
  /** Modifiée, ajoutée par rapport au fichier d'origine. */
  state: "same" | "changed" | "added";
  /** Valeur de chaque option présente, écrite en YAML (prête à être éditée). */
  yaml: Record<string, string>;
  /** Erreurs du validateur du launcher (les mêmes que celles qui bloqueraient l'installation). */
  issues: string[];
  /** Options absentes du catalogue (faute de frappe, ou option récente pas encore connue de l'assistant). */
  unknown: string[];
}

/** Forme d'édition d'une option : une chaîne, une liste de lignes, ou du YAML libre. */
export type EntryOptionKind = "text" | "lines" | "yaml";

/** Une option connue d'une entrée du latest.yml (catalogue unique : formulaire, ajout, détection des inconnues). */
export interface EntryOptionSpec {
  key: string;
  kind: EntryOptionKind;
  /** Types d'entrée où l'option a un sens (`*` = tous). */
  types: string[];
  /** Peut être déclinée par plateforme (`win32`, `linux`, `darwin`, `default`). */
  perPlatform: boolean;
  /** Types pour lesquels l'option est obligatoire. */
  requiredFor: string[];
  /** Valeur de départ écrite en YAML quand l'option est ajoutée. */
  example: string;
}

export interface CommentedEntry {
  tier: string;
  entry: string;
  type?: string;
}

export interface LatestChange {
  tier: string;
  entry: string;
  kind: "added" | "removed" | "changed";
  /** Options modifiées (hors `version`). */
  fields: string[];
}

export type LatestWarning =
  | { code: "noChanges" }
  | { code: "versionNotBumped" }
  | { code: "entryVersionNotBumped"; entry: string }
  | { code: "hashStale"; entry: string }
  | { code: "hashMissing"; entry: string }
  | { code: "entryInvalid"; entry: string; message: string }
  | { code: "unknownOption"; entry: string; option: string }
  | { code: "commentedEntries"; count: number };

export interface LatestView {
  version: string;
  buildDate?: string;
  entries: EntryView[];
  commented: CommentedEntry[];
  changes: LatestChange[];
  warnings: LatestWarning[];
}

/** Demande d'édition : le texte courant et l'original (pour le résumé), puis les opérations à appliquer. */
export interface LatestEditRequest {
  original: string;
  text: string;
  ops: EditOp[];
}

export interface LatestEditResult {
  text: string;
  view: LatestView;
}

/** Un fichier de l'arborescence du serveur (`games/<id>/…`), lu en ligne. */
/** Versions publiées d'un jeu (dossier du serveur analysé). */
export interface PublishedVersionsReport {
  directory: string;
  versions: { version: string; file: string; date: number; current: boolean; exclusive: string[]; size: number }[];
  orphans: { files: string[]; size: number };
}

export interface RemoteTextFile {
  /** Lien tel que déclaré dans l'index (`/games/<id>/config/event.json`), absent si la valeur est écrite dans l'index. */
  link?: string;
  text: string;
}

export interface RemoteGameFiles {
  id: string;
  /** Lien de l'index lui-même. */
  indexLink: string;
  /** Lien du `latest` de chaque canal déclaré. */
  channels: Record<string, string>;
  /** Entrées que le launcher sait installer (clés de `entryPaths` de la config du jeu). */
  entryNames: string[];
  /** Fichiers du canal demandé (absents si non déclarés). */
  latest?: RemoteTextFile;
  event?: RemoteTextFile;
  maintenance?: RemoteTextFile;
  changelog?: RemoteTextFile;
  contributors?: RemoteTextFile;
  /** Liste de l'onglet Mods (`mods` de l'index). */
  mods?: RemoteTextFile;
  /** Texte de l'index lui-même (les valeurs « en ligne » y sont écrites). */
  index?: RemoteTextFile;
  /** Fichiers indiqués dans l'index mais illisibles : `nom : raison`. */
  errors: string[];
}

/** Fichier à écrire dans l'arborescence choisie (`path` relatif, séparateur `/`, sans `..`). */
export type OutputFile =
  | { path: string; text: string }
  | { path: string; fromFile: string }
  | { path: string; fromFolder: string; ignore?: string[] };

/** Avancement de la création d'une archive (un évènement par fichier terminé). */
export interface ArchiveProgress {
  done: number;
  total: number;
  bytes: number;
  totalBytes: number;
  file: string;
}

/** Format des archives créées par l'assistant : `tar.gz` (par défaut, en flux) ou `zip`. */
export type ArchiveFormat = "tar.gz" | "zip";

export interface ZipSummary {
  folder: string;
  /** Archive temporaire, à copier avec `fromFile`. */
  file: string;
  fileCount: number;
  size: number;
  sha256: string;
}

/* ------------------------------------------------------------------ */
/* Génération des modpacks (Thunderstore / Hexium / mods personnalisés) */
/* ------------------------------------------------------------------ */

export type ModSource = "thunderstore" | "hexium" | "custom";

/** Élément d'un dossier `plugins` : un mod (`Auteur-Nom`) ou un dossier / fichier isolé. */
export interface ModScanItem {
  name: string;
  kind: "dir" | "file";
  /** `Auteur-Nom` quand le nom du dossier suit la convention Thunderstore. */
  id?: string;
  /** Version lue dans `manifest.json`. */
  version?: string;
  files: number;
}

export interface ModScanResult {
  /** Dossier lu (nom seulement : le renderer ne manipule jamais de chemin). */
  folder: string;
  items: ModScanItem[];
}

/** Résultat de la recherche d'un mod sur les API : où il existe et sa dernière version. */
export interface ModVerdict {
  id: string;
  source: ModSource;
  thunderstore: string | null;
  hexium: string | null;
  /** Erreur réseau (≠ « introuvable ») : le classement « personnalisé » est alors incertain. */
  error?: string;
}
