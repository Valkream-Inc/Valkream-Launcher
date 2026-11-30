/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Notes de version : l'index du jeu pointe vers un `changelog.json` { "X.Y.Z": notes } ; les notes d'une version sont
 * du markdown, un lien vers un .md (`https://…` ou `/chemin` du serveur de fichiers), ou `{ fr, en }`. Module pur.
 */

import type { LocalizedText } from "@shared/types";

/** Lien = une seule ligne, sans espace, en `http(s)://` ou `/chemin` ; tout le reste est du markdown en ligne. */
export const isChangelogLink = (text: string): boolean => /^(https?:\/\/\S+|\/(?!\/)\S*)$/i.test(text.trim());

export type ChangelogSource = { kind: "markdown"; markdown: string } | { kind: "link"; link: string } | null;

/** Texte de la langue demandée (repli sur fr puis en), puis lien ou markdown ; `null` si rien à afficher. */
export const changelogSource = (value: LocalizedText | undefined, lang: "fr" | "en"): ChangelogSource => {
  const raw = typeof value === "string" ? value : value?.[lang] ?? value?.fr ?? value?.en;
  const text = raw?.trim();
  if (!text) return null;
  return isChangelogLink(text) ? { kind: "link", link: text } : { kind: "markdown", markdown: text };
};

/** Clé de mémorisation : le popup d'après mise à jour ne s'affiche qu'une fois par version. */
export const seenKey = (id: string, channel: string): string => `valkream.changelog.${id}.${channel}`;

/** Versions `X.Y.Z` de la plus récente à la plus ancienne (comparaison numérique, pas alphabétique). */
export const versionsNewestFirst = (index: Record<string, unknown>): string[] =>
  Object.keys(index).sort((a, b) => {
    const [x, y] = [a, b].map((version) => version.split(".").map(Number));
    return (y[0] - x[0]) || (y[1] - x[1]) || (y[2] - x[2]);
  });
