/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Pré-changelog : notes de version générées à partir de ce qui a changé dans l'assistant (jeu, mods, configs, autres entrées),
 * au format des notes (liste Markdown, français et anglais). Fonctions pures.
 */

export interface ModVersion {
  id: string;
  version: string;
}

export interface ModDiff {
  added: ModVersion[];
  removed: ModVersion[];
  updated: { id: string; from: string; to: string }[];
}

export const diffMods = (before: readonly ModVersion[], after: readonly ModVersion[]): ModDiff => {
  const old = new Map(before.map((mod) => [mod.id, mod.version]));
  const next = new Map(after.map((mod) => [mod.id, mod.version]));
  return {
    added: after.filter((mod) => !old.has(mod.id)),
    removed: before.filter((mod) => !next.has(mod.id)),
    updated: after.filter((mod) => old.has(mod.id) && old.get(mod.id) !== mod.version).map((mod) => ({ id: mod.id, from: old.get(mod.id) ?? "", to: mod.version })),
  };
};

export const isEmptyDiff = (diff: ModDiff): boolean => diff.added.length + diff.removed.length + diff.updated.length === 0;

export interface EntryChange {
  tier: string;
  entry: string;
  kind: "added" | "removed" | "changed";
  from?: string;
  to?: string;
  /** Options modifiées (hors version). */
  fields: string[];
}

type Lang = "fr" | "en";

const WORDS = {
  fr: { game: "Jeu", mods: "Mods", configs: "Configurations", other: "Autres", added: "ajouté", removed: "retiré", updated: "mis à jour", changed: "modifié", fields: "options" },
  en: { game: "Game", mods: "Mods", configs: "Configuration", other: "Other", added: "added", removed: "removed", updated: "updated", changed: "changed", fields: "options" },
} as const;

const section = (entry: EntryChange): "game" | "configs" | "other" => (/config/i.test(entry.entry) ? "configs" : entry.tier === "game-base" ? "game" : "other");

const label = (entry: EntryChange, lang: Lang): string => {
  const w = WORDS[lang];
  const version = entry.from && entry.to && entry.from !== entry.to ? ` ${entry.from} → ${entry.to}` : entry.to && entry.kind !== "removed" ? ` ${entry.to}` : "";
  const fields = entry.fields.length > 0 ? ` (${w.fields} : ${entry.fields.join(", ")})` : "";
  return `${entry.entry}${version} — ${w[entry.kind === "changed" ? (entry.from !== entry.to && entry.to ? "updated" : "changed") : entry.kind]}${fields}`;
};

/** Notes dans la langue demandée ; chaîne vide quand rien n'a changé. */
export const buildPreChangelog = (entries: readonly EntryChange[], mods: Readonly<Record<string, ModDiff>>, lang: Lang): string => {
  const w = WORDS[lang];
  const blocks: string[] = [];
  for (const key of ["game", "configs", "other"] as const) {
    const items = entries.filter((entry) => section(entry) === key && !(entry.entry in mods));
    if (items.length > 0) blocks.push(`**${w[key]}**\n${items.map((entry) => `- ${label(entry, lang)}`).join("\n")}`);
  }
  const modLines: string[] = [];
  for (const diff of Object.values(mods)) {
    for (const mod of diff.added) modLines.push(`- ${mod.id} ${mod.version} — ${w.added}`);
    for (const mod of diff.updated) modLines.push(`- ${mod.id} ${mod.from} → ${mod.to} — ${w.updated}`);
    for (const mod of diff.removed) modLines.push(`- ${mod.id} — ${w.removed}`);
  }
  if (modLines.length > 0) blocks.push(`**${w.mods}**\n${modLines.join("\n")}`);
  return blocks.join("\n\n");
};
