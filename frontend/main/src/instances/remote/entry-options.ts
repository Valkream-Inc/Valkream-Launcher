/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Catalogue des options d'une entrée du latest.yml : source unique de l'assistant admin (formulaire, ajout d'une
 * option, détection des options inconnues). Pour ajouter un paramètre : le valider dans `validate-entry.ts`, l'ajouter
 * ici, puis sa description dans l'i18n (`assistant.options.<clé>`). Un test vérifie que le validateur et le catalogue
 * restent d'accord.
 */

import type { EntryOptionSpec } from "@shared/types";

const ALL = ["*"];
const STEAM = ["steam_library", "depot_steam"];
const HASHED = ["hash_url", ...STEAM];
const MODPACK = ["thunderstore_modpack_url", "nexus_modpack_url", "curseforge_modpack_url"];
const API_MODPACK = ["thunderstore_modpack_url", "nexus_modpack_url"];

const spec = (key: string, kind: EntryOptionSpec["kind"], types: string[], extra: Partial<EntryOptionSpec> = {}): EntryOptionSpec => ({
  key,
  kind,
  types,
  perPlatform: false,
  requiredFor: [],
  example: kind === "lines" ? "[]" : kind === "text" ? '""' : "{}",
  ...extra,
});

export const ENTRY_OPTIONS: EntryOptionSpec[] = [
  spec("version", "text", ALL, { requiredFor: ["*"] }),
  spec("type", "text", ALL, { requiredFor: ["*"] }),
  spec("content", "text", ALL, { perPlatform: true, requiredFor: ["zip_url", "hash_url", "thunderstore_modpack_url", "nexus_modpack_url", "curseforge_modpack_url", "steam_library", "depot_steam"] }),
  spec("hash", "text", ["zip_url", ...HASHED], { perPlatform: true }),
  spec("hash-folder", "text", HASHED, { perPlatform: true, requiredFor: ["hash_url"] }),
  spec("zip", "text", ["hash_url"], { perPlatform: true }),
  spec("folder_in_zip", "yaml", ["zip_url", "hash_url"], { perPlatform: true, example: "[client, server]" }),
  spec("key", "text", [...HASHED, ...MODPACK], { perPlatform: true }),
  spec("buildid", "text", STEAM, { perPlatform: true }),
  spec("steam-beta", "text", STEAM, { perPlatform: true }),
  spec("depot", "yaml", STEAM, { perPlatform: true, requiredFor: ["depot_steam"], example: '{ id: 892972, manifest: "0" }' }),
  spec("api-url", "text", API_MODPACK, { perPlatform: true }),
  spec("api-urls", "yaml", ["thunderstore_modpack_url"], { perPlatform: true, example: "{ Auteur-Nom: https://hexium.gg }" }),
  spec("dependencies", "yaml", ["thunderstore_modpack_url"], { perPlatform: true, example: "{ skip: [denikson-BepInExPack_Valheim] }" }),
  spec("gameFolderToRemove", "lines", ALL, { perPlatform: true }),
  spec("gameFolderToPreserve", "lines", ALL, { perPlatform: true }),
  spec("to_ignore", "lines", ALL, { perPlatform: true }),
  spec("optional", "yaml", ALL, { perPlatform: true, example: "{ setting: nomDuReglage }" }),
];

export const KNOWN_OPTION_KEYS: ReadonlySet<string> = new Set(ENTRY_OPTIONS.map((item) => item.key));

/** Options de l'entrée qui ne sont pas au catalogue. */
export const unknownOptions = (entry: Record<string, unknown>): string[] => Object.keys(entry).filter((key) => !KNOWN_OPTION_KEYS.has(key));
