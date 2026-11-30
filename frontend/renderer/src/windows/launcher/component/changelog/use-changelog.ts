/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Notes de version d'une installation : texte du `latest.yml` ou fichier .md lu via le main.
 */

import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { InstanceReport } from "@shared/types";

import { changelogSource } from "../../../../instances/changelog";

/** Charge le markdown des notes (lien lu par le main) ; `null` s'il n'y en a pas ou si le lien est illisible. */
export function useChangelog() {
  const { i18n } = useTranslation();
  return useCallback(
    async (report: Pick<InstanceReport, "changelog">): Promise<string | null> => {
      const source = changelogSource(report.changelog, i18n.language.startsWith("en") ? "en" : "fr");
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
