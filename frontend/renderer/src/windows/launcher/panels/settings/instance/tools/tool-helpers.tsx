/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides communes des outils admin : messages, copie, enregistrement, progression.
 */

import { Box, LinearProgress, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useEffect, useState } from "react";
import type { ToolsProgress } from "@shared/types";
import { useTranslation } from "react-i18next";
import i18n from "../../../../../../i18n";

export const fail = (error: unknown) =>
  enqueueSnackbar(error instanceof Error ? error.message : String(error), {
    variant: "error",
  });

export const copy = async (text: string, label: string) => {
  try {
    await navigator.clipboard.writeText(text);
    enqueueSnackbar(i18n.t("tools.copied", { label }), { variant: "success" });
  } catch (error) {
    fail(error);
  }
};

export const save = async (name: string, text: string) => {
  try {
    const target = await window.electron_API.toolsSaveText(name, text);
    if (target)
      enqueueSnackbar(i18n.t("tools.saved", { target }), {
        variant: "success",
      });
  } catch (error) {
    fail(error);
  }
};

export const lines = (text: string) =>
  text
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);

/** Progression de l'outil `tool` (événements `tools:progress` du main) ; `null` hors exécution. */
export const useToolProgress = (tool: ToolsProgress["tool"], running: boolean) => {
  const [progress, setProgress] = useState<ToolsProgress | null>(null);
  useEffect(() => {
    if (!running) {
      setProgress(null);
      return;
    }
    window.electron_API.onToolsProgress((data) => {
      if (data.tool === tool) setProgress(data);
    });
    return () => window.electron_API.removeToolsProgressListeners();
  }, [tool, running]);
  return progress;
};

/** Barre de progression : déterminée quand le total est connu, sinon animée. */
export function ToolProgress({
  running,
  progress,
}: {
  running: boolean;
  progress: ToolsProgress | null;
}) {
  const { t } = useTranslation();
  if (!running) return null;
  const known = progress !== null && progress.total > 0;
  return (
    <Box sx={{ width: "100%" }} role="status" aria-live="polite">
      <LinearProgress
        variant={known ? "determinate" : "indeterminate"}
        value={known ? (progress.done / progress.total) * 100 : undefined}
        sx={{ height: 8, borderRadius: 4 }}
      />
      <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
        {known
          ? t("tools.progress", { done: progress.done, total: progress.total })
          : t("tools.working")}
      </Typography>
    </Box>
  );
}

/** Intitulé d'étape (« 1. Source », « 2. Lancer »…) pour guider l'outil. */
export const Step = ({ index, label }: { index: number; label: string }) => (
  <Typography variant="subtitle2" sx={{ fontWeight: 700, opacity: 0.85 }}>
    {index}. {label}
  </Typography>
);
