/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Barre d'avancement de la création d'une archive (évènements `tools:archive-progress` du processus principal).
 * N'affiche rien tant que `active` est faux ; se vide à chaque nouvelle archive.
 */

import { Box, LinearProgress, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ArchiveProgress } from "@shared/types";

const mb = (bytes: number): string => (bytes / 1048576).toFixed(1);

export default function ArchiveProgressBar({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const [progress, setProgress] = useState<ArchiveProgress | null>(null);

  useEffect(() => {
    if (!active) {
      setProgress(null);
      return;
    }
    window.electron_API.onToolsArchiveProgress(setProgress);
    return () => window.electron_API.removeToolsArchiveProgressListeners();
  }, [active]);

  if (!active) return null;
  const percent = progress && progress.totalBytes > 0 ? (progress.bytes / progress.totalBytes) * 100 : progress ? (progress.done / Math.max(1, progress.total)) * 100 : undefined;
  return (
    <Box sx={{ width: "100%" }} role="status" aria-live="polite">
      <LinearProgress variant={percent === undefined ? "indeterminate" : "determinate"} value={percent} />
      <Typography variant="caption" sx={{ wordBreak: "break-all" }}>
        {progress ? t("assistant.archive.progress", { done: progress.done, total: progress.total, bytes: mb(progress.bytes), totalBytes: mb(progress.totalBytes), file: progress.file }) : t("assistant.archive.starting")}
      </Typography>
    </Box>
  );
}
