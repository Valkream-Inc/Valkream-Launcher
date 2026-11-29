/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Avancement du téléchargement DepotDownloader dans le popup : étape, consigne de scan, QR code, journal (mode dev)
 * et barre de progression.
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { Alert, Box, LinearProgress, Stack, Typography } from "@mui/material";
import type { DepotStepName } from "@shared/types";

import { QrCode } from "./steam-qr-code";

/** Numéro d'étape affiché (outil, connexion, téléchargement, vérification). */
const STEP_NUMBER: Record<DepotStepName, number> = {
  "tool-verify": 1,
  "tool-download": 1,
  "tool-extract": 1,
  login: 2,
  scan: 3,
  download: 4,
  finish: 5,
};
const STEP_TOTAL = 5;

/** Barre de défilement discrète, cohérente avec le thème. */
const SCROLLBAR_SX = {
  scrollbarWidth: "thin" as const,
  scrollbarColor: "rgba(128, 128, 128, 0.45) transparent",
  "&::-webkit-scrollbar": { width: 8, height: 8 },
  "&::-webkit-scrollbar-track": { background: "transparent" },
  "&::-webkit-scrollbar-thumb": {
    backgroundColor: "rgba(128, 128, 128, 0.4)",
    borderRadius: 999,
    border: "2px solid transparent",
    backgroundClip: "content-box",
  },
  "&::-webkit-scrollbar-thumb:hover": { backgroundColor: "rgba(128, 128, 128, 0.65)" },
};

interface Props {
  step: DepotStepName | null;
  percent: number | null;
  qrLines: string[];
  lines: string[];
  /** Mode dev : journal de DepotDownloader visible. */
  showLog: boolean;
}

export default function DepotProgress({ step, percent, qrLines, lines, showLog }: Props) {
  const { t } = useTranslation();
  const logRef = useRef<HTMLPreElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const scanning = step === "login" || qrLines.length > 0;

  // Le contenu utile change avec l'étape (QR code, barre) : on le ramène à l'écran
  useEffect(() => {
    const id = window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 80);
    return () => window.clearTimeout(id);
  }, [step, qrLines.length > 0]);

  // Console : toujours à la dernière ligne
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  return (
    <Stack spacing={1.5} sx={{ mt: 2 }}>
      <Alert severity="info" variant="outlined" sx={{ color: "inherit" }}>
        {step ? `${t("steam.stepCount", { current: STEP_NUMBER[step], total: STEP_TOTAL })} — ${t(`steam.step.${step}`)}` : t("steam.step.tool-verify")}
      </Alert>
      {scanning && (
        <>
          <Alert severity="warning" variant="outlined" sx={{ color: "inherit" }}>
            {t("steam.scan")}
          </Alert>
          <QrCode lines={qrLines} />
        </>
      )}
      {showLog && (
        <>
          <Typography variant="caption" sx={{ opacity: 0.7 }}>
            {t("steam.logTitle")}
          </Typography>
          <Box
            ref={logRef}
            component="pre"
            sx={{
              m: 0,
              p: 1.5,
              maxHeight: 200,
              overflow: "auto",
              borderRadius: 1.5,
              border: "1px solid rgba(128,128,128,0.4)",
              fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
              fontSize: 11,
              lineHeight: 1.4,
              bgcolor: "rgba(0,0,0,0.25)",
              color: "inherit",
              ...SCROLLBAR_SX,
            }}
          >
            {lines.join("\n")}
          </Box>
        </>
      )}
      {/* Barre : uniquement pendant le vrai téléchargement (pas pendant l'analyse ni la connexion) */}
      {step === "download" && (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <LinearProgress
            sx={{ flexGrow: 1, height: 8, borderRadius: 999 }}
            variant={percent === null ? "indeterminate" : "determinate"}
            value={percent ?? 0}
          />
          <Typography variant="body2" sx={{ minWidth: 56, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            {percent === null ? "…" : `${percent.toFixed(percent >= 100 ? 0 : 2)} %`}
          </Typography>
        </Stack>
      )}
      <div ref={endRef} />
    </Stack>
  );
}
