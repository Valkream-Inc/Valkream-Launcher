/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Notes d'une version : markdown de l'index, ou fichier .md lu via le main.
 */

import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { LocalizedText } from "@shared/types";

import { changelogSource } from "../../../../instances/changelog";

/** Charge le markdown des notes (lien lu par le main) ; `null` s'il n'y en a pas ou si le lien est illisible. */
export function useChangelog() {
  const { i18n } = useTranslation();
  return useCallback(
    async (notes: LocalizedText | undefined): Promise<string | null> => {
      const source = changelogSource(notes, i18n.language.startsWith("en") ? "en" : "fr");
      if (!source) return null;
      if (source.kind === "markdown") return source.markdown;
      try {
        return (await window.electron_API.fetchChangelog(source.link)).trim() || null;
      } catch (error) {
        console.error(error);
        return null;
      }
    },
    [i18n.language],
  );
}
