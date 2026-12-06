/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * README d'une version, généré à partir du latest, des notes et de la liste de l'onglet Mods : version, canal, nouveautés
 * et mods (nom, lien, description). Fonctions pures.
 */

export interface ReadmeMod {
  name: string;
  link?: string;
  description?: string;
}

export interface ReadmeInput {
  game: string;
  version: string;
  channel: string;
  /** Date de publication (ISO) : écrite en UTC. */
  date: string;
  notes: string;
  mods: readonly ReadmeMod[];
}

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Liste de mods lue dans un `mods.json` (tableau d'objets) ; ignore les éléments sans nom. Texte invalide → liste vide. */
export const readmeModsOf = (text: string): ReadmeMod[] => {
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item): ReadmeMod[] => {
      if (item === null || typeof item !== "object") return [];
      const data = item as Record<string, unknown>;
      const name = typeof data.name === "string" ? data.name.trim() : "";
      if (!name) return [];
      const description = typeof data.description === "string" ? data.description : typeof (data.description as { fr?: unknown } | undefined)?.fr === "string" ? (data.description as { fr: string }).fr : undefined;
      return [{ name, link: typeof data.link === "string" ? data.link : undefined, description }];
    });
  } catch {
    return [];
  }
};

export const buildReadme = (input: ReadmeInput): string => {
  const lines = [`# ${input.game}`, "", `**Version ${input.version}** · canal \`${input.channel}\` · ${input.date.slice(0, 10)} (UTC)`, ""];
  if (input.notes.trim()) lines.push("## Nouveautés", "", input.notes.trim(), "");
  if (input.mods.length > 0) {
    lines.push(`## Mods (${input.mods.length})`, "");
    for (const mod of input.mods) {
      const title = mod.link ? `[${mod.name}](${mod.link})` : mod.name;
      lines.push(`- ${title}${mod.description ? ` — ${oneLine(mod.description)}` : ""}`);
    }
    lines.push("");
  }
  return lines.join("\n");
};
