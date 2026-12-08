/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Assistant de mise à jour (onglet Tools) : édition d'un `latest.yml` en gardant commentaires et mise en forme
 * (API « Document » de `yaml`), résumé des changements, alertes et activation / désactivation (commentaire) d'entrées.
 * Module pur : le texte entre, le texte sort ; l'interface ne manipule jamais le YAML elle-même.
 */

import yaml from "yaml";

import type { BumpPart, GamePlatform, CommentedEntry, EditOp, EntryView, LatestChange, LatestView, LatestWarning } from "@shared/types";

import { isObject } from "../../lib/format/guards.js";
import { unknownOptions } from "../remote/entry-options.js";
import { checkEntry } from "../remote/validate-entry.js";
import { resolveVariants, STRUCTURAL_KEYS } from "../remote/variants.js";

export const TIERS = ["game-base", "game-details"] as const;

/** Options d'une entrée proposées dans l'assistant (les autres restent modifiables en YAML libre). */
export const ENTRY_KEYS = [
  "version",
  "type",
  "hash",
  "content",
  "key",
  "hash-folder",
  "zip",
  "folder_in_zip",
  "api-url",
  "api-urls",
  "buildid",
  "steam-beta",
  "depot",
  "dependencies",
  "gameFolderToRemove",
  "gameFolderToPreserve",
  "to_ignore",
  "optional",
] as const;

const HASH_TYPES = ["zip_url", "hash_url"];
const CONTENT_FIELDS = ["content", "zip", "hash-folder", "folder_in_zip", "key"];

const eolOf = (text: string): string => (text.includes("\r\n") ? "\r\n" : "\n");

const parse = (text: string): Record<string, unknown> => {
  const doc = yaml.parseDocument(text);
  if (doc.errors.length > 0) throw new Error(doc.errors[0].message);
  const value = doc.toJS() as unknown;
  return isObject(value) ? (value as Record<string, unknown>) : {};
};

/** Entrées actives, dans l'ordre du fichier. */
const entriesOf = (data: Record<string, unknown>): { tier: string; entry: string; value: Record<string, unknown> }[] =>
  TIERS.flatMap((tier) => {
    const block = data[tier];
    if (!isObject(block)) return [];
    return Object.entries(block as Record<string, unknown>).flatMap(([entry, value]) =>
      isObject(value) ? [{ tier, entry, value: value as Record<string, unknown> }] : [],
    );
  });

const stringify = (value: unknown): string => yaml.stringify(value, { lineWidth: 0 }).trimEnd();

/* ------------------------------------------------------------------ */
/* Entrées commentées (désactivées)                                    */
/* ------------------------------------------------------------------ */

interface Block {
  tier: string;
  entry: string;
  start: number;
  /** Dernière ligne comprise. */
  end: number;
  /** Indentation de l'en-tête (en comptant l'espace placé après `#`). */
  indent: number;
}

const COMMENT_HEADER = /^( *)# ?( *)([^\s:#][^:]*):\s*$/;

/** Blocs en commentaire qui ressemblent à une entrée (en-tête suivi d'un `type:` ou `content:` commenté). */
const commentedBlocks = (lines: string[]): Block[] => {
  const blocks: Block[] = [];
  let tier = "";
  for (let i = 0; i < lines.length; i++) {
    const top = /^([\w-]+):/.exec(lines[i]);
    if (top) tier = top[1];
    if (!TIERS.includes(tier as never)) continue;
    const header = COMMENT_HEADER.exec(lines[i]);
    if (!header) continue;
    const indent = header[1].length + header[2].length;
    if (indent < 1 || indent > 4) continue;
    let end = i;
    let looksLikeEntry = false;
    for (let j = i + 1; j < lines.length && /^\s*#/.test(lines[j]); j++) {
      const sibling = COMMENT_HEADER.exec(lines[j]);
      if (sibling && sibling[1].length + sibling[2].length <= indent) break;
      if (/^\s*#\s*(type|content):/.test(lines[j])) looksLikeEntry = true;
      end = j;
    }
    if (!looksLikeEntry) continue;
    blocks.push({ tier, entry: header[3].trim(), start: i, end, indent });
    i = end;
  }
  return blocks;
};

/** Plage d'une entrée active (en-tête → dernière ligne avant la suivante). */
const activeRange = (lines: string[], tier: string, entry: string): { start: number; end: number; indent: number } | null => {
  let current = "";
  let start = -1;
  let indent = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const top = /^([\w-]+):/.exec(line);
    if (top) {
      if (start >= 0) return { start, end: lastContent(lines, start, i), indent };
      current = top[1];
      continue;
    }
    const name = /^( {1,4})([^\s:#][^:]*):/.exec(line);
    if (name && current === tier) {
      if (start >= 0 && name[1].length <= indent) return { start, end: lastContent(lines, start, i), indent };
      if (start < 0 && name[2].trim() === entry) {
        start = i;
        indent = name[1].length;
      }
    }
  }
  return start >= 0 ? { start, end: lastContent(lines, start, lines.length), indent } : null;
};

/** Dernière ligne non vide entre `from` et `before` (les lignes vides finales restent à l'extérieur du bloc). */
const lastContent = (lines: string[], from: number, before: number): number => {
  let end = before - 1;
  while (end > from && lines[end].trim() === "") end--;
  return end;
};

/** Indentation des entrées actives d'un palier (2 par défaut). */
const tierIndent = (lines: string[], tier: string): number => {
  let current = "";
  for (const line of lines) {
    const top = /^([\w-]+):/.exec(line);
    if (top) current = top[1];
    else if (current === tier) {
      const name = /^( {1,4})[^\s:#][^:]*:/.exec(line);
      if (name) return name[1].length;
    }
  }
  return 2;
};

/** Active ou désactive une entrée en la passant en commentaire (ou l'inverse) ; `null` si elle est introuvable. */
const toggleComment = (text: string, tier: string, entry: string, commented: boolean): string | null => {
  const eol = eolOf(text);
  const lines = text.split(/\r?\n/);
  if (commented) {
    const range = activeRange(lines, tier, entry);
    if (!range) return null;
    for (let i = range.start; i <= range.end; i++) lines[i] = `#${lines[i]}`;
    return lines.join(eol);
  }
  const block = commentedBlocks(lines).find((item) => item.tier === tier && item.entry === entry);
  if (!block) return null;
  const target = tierIndent(lines, tier);
  const shift = target - block.indent;
  for (let i = block.start; i <= block.end; i++) {
    // `  # nom:` → `  nom:` ; `#  nom:` → `  nom:` (un seul `#`, et l'espace qui le suit s'il y a une marge devant)
    let line = lines[i].replace(/^( *)# ?/, (_match, margin: string) => margin);
    if (/^\s*$/.test(line)) {
      lines[i] = "";
      continue;
    }
    // Recale l'ensemble du bloc sur l'indentation des autres entrées du palier
    line = shift >= 0 ? " ".repeat(shift) + line : line.slice(Math.min(-shift, line.length - line.trimStart().length));
    lines[i] = line;
  }
  return lines.join(eol);
};

/* ------------------------------------------------------------------ */
/* Versions                                                            */
/* ------------------------------------------------------------------ */

/** `1.2.3` → `1.2.4` (ou minor / major) ; entier → +1 ; autre forme : `null`. */
export const bumpAny = (version: string, part: BumpPart): string | null => {
  const semver = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (semver) {
    const [major, minor, patch] = semver.slice(1).map(Number);
    if (part === "major") return `${major + 1}.0.0`;
    if (part === "minor") return `${major}.${minor + 1}.0`;
    return `${major}.${minor}.${patch + 1}`;
  }
  return /^\d+$/.test(version.trim()) ? String(Number(version) + 1) : null;
};

/* ------------------------------------------------------------------ */
/* Diff, alertes, vue                                                  */
/* ------------------------------------------------------------------ */

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const diffEntries = (before: Record<string, unknown>, after: Record<string, unknown>): LatestChange[] => {
  const old = new Map(entriesOf(before).map((item) => [`${item.tier}|${item.entry}`, item]));
  const current = new Map(entriesOf(after).map((item) => [`${item.tier}|${item.entry}`, item]));
  const changes: LatestChange[] = [];
  for (const [key, item] of current) {
    const previous = old.get(key);
    if (!previous) {
      changes.push({ tier: item.tier, entry: item.entry, kind: "added", fields: Object.keys(item.value).filter((field) => field !== "version") });
      continue;
    }
    const fields = [...new Set([...Object.keys(previous.value), ...Object.keys(item.value)])].filter(
      (field) => field !== "version" && !same(previous.value[field], item.value[field]),
    );
    if (fields.length > 0) changes.push({ tier: item.tier, entry: item.entry, kind: "changed", fields });
  }
  for (const [key, item] of old) {
    if (!current.has(key)) changes.push({ tier: item.tier, entry: item.entry, kind: "removed", fields: [] });
  }
  return changes;
};

const PLATFORMS: readonly GamePlatform[] = ["win32", "linux", "darwin"];

/**
 * Problèmes d'une entrée, validés comme le launcher : pour CHAQUE plateforme, valeurs par plateforme résolues
 * (`hash: { win32: …, linux: … }`, `depot: { win32: { id, manifest } }`) ; une plateforme sans `content` n'installe pas
 * l'entrée, elle n'est donc pas validée. `path` vient de la config main : factice ici pour ne valider que ce que l'admin écrit.
 */
export const entryIssues = (value: Record<string, unknown>): string[] => {
  const targeted = PLATFORMS.filter((platform) => value.content === undefined || resolveVariants(value.content, { platform }) !== undefined);
  const contexts = targeted.length > 0 ? targeted.map((platform) => ({ platform })) : [{}];
  const issues = new Set<string>();
  for (const context of contexts) {
    const resolved = resolveVariants(value, context, STRUCTURAL_KEYS) as Record<string, unknown>;
    for (const message of checkEntry({ path: "entry", ...resolved }, "")) issues.add(message.replace(/^\.?/, ""));
  }
  return [...issues];
};

/** Résumé d'un fichier modifié par rapport à l'original : entrées, changements, alertes. */
export const inspectLatest = (original: string, text: string): LatestView => {
  const before = (() => {
    try {
      return parse(original);
    } catch {
      return {};
    }
  })();
  const after = parse(text);
  const changes = diffEntries(before, after);
  const changedKeys = new Map(changes.map((change) => [`${change.tier}|${change.entry}`, change]));
  const oldEntries = new Map(entriesOf(before).map((item) => [`${item.tier}|${item.entry}`, item.value]));

  const entries: EntryView[] = entriesOf(after).map(({ tier, entry, value }) => {
    const change = changedKeys.get(`${tier}|${entry}`);
    const flat: Record<string, string> = {};
    for (const [key, item] of Object.entries(value)) flat[key] = stringify(item);
    return {
      tier,
      entry,
      type: String(value.type ?? ""),
      version: String(value.version ?? ""),
      hash: typeof value.hash === "string" ? value.hash : undefined,
      state: change?.kind === "added" ? "added" : change ? "changed" : "same",
      yaml: flat,
      // `path` vient de la config main : factice ici pour ne valider que ce que l'admin écrit
      issues: entryIssues(value),
      unknown: unknownOptions(value),
    };
  });

  const warnings: LatestWarning[] = [];
  const version = String(after.version ?? "");
  if (changes.length === 0) warnings.push({ code: "noChanges" });
  else if (version === String(before.version ?? "")) warnings.push({ code: "versionNotBumped" });
  for (const change of changes) {
    if (change.kind === "removed") continue;
    const name = `${change.tier}.${change.entry}`;
    const now = entries.find((item) => item.tier === change.tier && item.entry === change.entry);
    const previous = oldEntries.get(`${change.tier}|${change.entry}`);
    if (change.kind === "changed" && now && String(previous?.version ?? "") === now.version) warnings.push({ code: "entryVersionNotBumped", entry: name });
    if (now && HASH_TYPES.includes(now.type) && change.kind === "changed") {
      const contentChanged = change.fields.some((field) => CONTENT_FIELDS.includes(field));
      if (contentChanged && !change.fields.includes("hash")) warnings.push({ code: "hashStale", entry: name });
    }
  }
  for (const item of entries) {
    // Seules les entrées touchées sont signalées : un hash absent depuis toujours n'est pas une nouveauté
    if (HASH_TYPES.includes(item.type) && !item.hash && item.state !== "same")
      warnings.push({ code: "hashMissing", entry: `${item.tier}.${item.entry}` });
  }
  for (const item of entries) {
    const name = `${item.tier}.${item.entry}`;
    for (const message of item.issues) warnings.push({ code: "entryInvalid", entry: name, message });
    for (const option of item.unknown) warnings.push({ code: "unknownOption", entry: name, option });
  }
  const commented = listCommented(text);
  if (commented.length > 0) warnings.push({ code: "commentedEntries", count: commented.length });

  return {
    version,
    buildDate: after.buildDate === undefined ? undefined : String(after.buildDate instanceof Date ? after.buildDate.toISOString() : after.buildDate),
    entries,
    commented,
    changes,
    warnings,
  };
};

/** Entrées désactivées (en commentaire) du fichier. */
export const listCommented = (text: string): CommentedEntry[] => {
  const lines = text.split(/\r?\n/);
  return commentedBlocks(lines).map((block) => {
    const type = lines
      .slice(block.start, block.end + 1)
      .map((line) => /^\s*#\s*type:\s*(\S+)/.exec(line)?.[1])
      .find(Boolean);
    return { tier: block.tier, entry: block.entry, type };
  });
};

/* ------------------------------------------------------------------ */
/* Opérations                                                          */
/* ------------------------------------------------------------------ */

const valueOf = (source: string | undefined): yaml.Document | undefined => {
  if (source === undefined) return undefined;
  const doc = yaml.parseDocument(source);
  if (doc.errors.length > 0) throw new Error(`YAML invalide : ${doc.errors[0].message}`);
  return doc;
};

/** Applique les opérations dans l'ordre. `original` sert à ne monter que les entrées réellement modifiées. */
export const applyOps = (original: string, text: string, ops: readonly EditOp[]): string => {
  let current = text;
  for (const op of ops) {
    if (op.op === "comment") {
      const next = toggleComment(current, op.tier, op.entry, op.commented);
      if (next === null) throw new Error(`Entrée introuvable : ${op.tier}.${op.entry}`);
      current = next;
      continue;
    }
    const doc = yaml.parseDocument(current);
    if (doc.errors.length > 0) throw new Error(doc.errors[0].message);
    if (op.op === "bump") {
      const root = String(doc.get("version") ?? "");
      const next = bumpAny(root, op.part);
      if (!next) throw new Error(`Version racine illisible : ${root || "absente"}`);
      doc.set("version", next);
      doc.set("buildDate", op.now);
      const before = parse(original);
      const previous = new Map(entriesOf(before).map((item) => [`${item.tier}|${item.entry}`, String(item.value.version ?? "")]));
      for (const change of diffEntries(before, parse(doc.toString())).filter((item) => item.kind === "changed")) {
        const path = [change.tier, change.entry, "version"];
        const now = String(doc.getIn(path) ?? "");
        // Déjà montée à la main : on n'y touche pas
        if (previous.get(`${change.tier}|${change.entry}`) !== now) continue;
        const bumped = bumpAny(now, op.part);
        if (bumped) doc.setIn(path, bumped);
      }
    } else if (op.op === "set") {
      if (!doc.hasIn([op.tier, op.entry])) throw new Error(`Entrée introuvable : ${op.tier}.${op.entry}`);
      const value = valueOf(op.yaml);
      if (value === undefined) doc.deleteIn([op.tier, op.entry, op.key]);
      else doc.setIn([op.tier, op.entry, op.key], value.contents);
    } else if (op.op === "add") {
      if (doc.hasIn([op.tier, op.entry])) throw new Error(`Entrée déjà présente : ${op.tier}.${op.entry}`);
      const content = valueOf(op.yaml);
      doc.setIn([op.tier, op.entry, "version"], "1");
      doc.setIn([op.tier, op.entry, "type"], op.type);
      if (content) doc.setIn([op.tier, op.entry, "content"], content.contents);
    } else if (op.op === "remove") {
      if (!doc.hasIn([op.tier, op.entry])) throw new Error(`Entrée introuvable : ${op.tier}.${op.entry}`);
      doc.deleteIn([op.tier, op.entry]);
    }
    current = doc.toString({ lineWidth: 0 });
  }
  const eol = eolOf(text);
  return eol === "\n" ? current : current.replace(/\r?\n/g, eol);
};
