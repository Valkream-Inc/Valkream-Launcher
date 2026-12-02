/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : une version Steam à la fois. DepotDownloader télécharge le manifeste demandé (connexion par QR code),
 * il est hashé puis supprimé ; sortie : entrée `depot_steam` du latest.yml + `hash-<manifeste>.json`.
 */

import { Box, Button, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { DepotVersionResult, DepotVersionsProgress } from "@shared/types";

import { notify } from "@/src/utils/notify";
import { QrCode } from "../../../home/component/buttons-bar/steam-qr-code";
import { cleanLines, isAnyQrLine } from "../../../home/component/buttons-bar/steam-terminal";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { copy, fail, lines } from "./tool-helpers";

/** Valheim : les identifiants par défaut (depot Windows). */
const DEFAULT_APP_ID = "892970";
const DEFAULT_DEPOT_ID = "892972";

export default function DepotVersionsTool() {
  const { t } = useTranslation();
  const [appId, setAppId] = useState(DEFAULT_APP_ID);
  const [depotId, setDepotId] = useState(DEFAULT_DEPOT_ID);
  const [manifest, setManifest] = useState("");
  const [buildid, setBuildid] = useState("");
  const [label, setLabel] = useState("");
  const [entryName, setEntryName] = useState("valheim");
  const [contentBase, setContentBase] = useState("");
  // DepotDownloader dépose son dossier de travail dans le jeu : à ignorer par défaut (hash et latest.yml)
  const [ignoreText, setIgnoreText] = useState(".DepotDownloader/**");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<DepotVersionsProgress | null>(null);
  const [qrLines, setQrLines] = useState<string[]>([]);
  const qrRun = useRef<string[]>([]);
  const [results, setResults] = useState<DepotVersionResult[]>([]);
  const [snippet, setSnippet] = useState("");

  useEffect(() => {
    if (!busy) return;
    window.electron_API.onToolsDepotProgress((data) => {
      setProgress((previous) => ({ ...previous, ...data }) as DepotVersionsProgress);
      // Le QR code attend un scan : prévenir si le launcher est derrière une autre fenêtre
      if (data.step === "login") notify(t("notify.actionTitle"), t("notify.qrAction"));
      if (data.step !== undefined && data.step !== "login") {
        qrRun.current = [];
        setQrLines([]);
      }
      if (data.line === undefined) return;
      for (const line of cleanLines(data.line)) {
        if (isAnyQrLine(line)) {
          qrRun.current = [...qrRun.current, line];
          setQrLines(qrRun.current);
        } else {
          qrRun.current = [];
        }
      }
    });
    return () => window.electron_API.removeToolsDepotProgressListeners();
  }, [busy]);

  const run = async () => {
    setBusy(true);
    setResults([]);
    setSnippet("");
    setQrLines([]);
    qrRun.current = [];
    setProgress(null);
    try {
      const output = await window.electron_API.toolsDepotVersions({
        appId: Number(appId),
        depotId: depotId.trim(),
        manifest: manifest.trim(),
        buildid: buildid.trim(),
        label: label.trim(),
        ignore: lines(ignoreText),
        entryName: entryName.trim(),
        contentBase: contentBase.trim(),
      });
      setResults(output.results);
      setSnippet(output.snippet);
      notify(t("notify.doneTitle"), t("notify.depotHashDone", { count: output.results.length }));
    } catch (error) {
      fail(error);
      notify(t("notify.errorTitle"), t("notify.depotHashFailed"));
    } finally {
      setBusy(false);
    }
  };

  const exportAll = async () => {
    try {
      const done = await window.electron_API.toolsDepotExport(results, snippet);
      if (done) enqueueSnackbar(t("tools.exported", { output: done.output }), { variant: "success" });
    } catch (error) {
      fail(error);
    }
  };

  const percent = progress?.percent;
  const field = (label: string, value: string, set: (value: string) => void, extra: object = {}) => (
    <TextField size="small" label={label} value={value} onChange={(event) => set(event.target.value)} disabled={busy} {...extra} />
  );

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.depotTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.depotHelp")}</Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            {field("App ID", appId, setAppId)}
            {field("Depot ID", depotId, setDepotId)}
            {field("Manifest ID", manifest, setManifest, { sx: { flex: 1, minWidth: 220 }, required: true })}
          </Box>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            {field(t("tools.depotBuildid"), buildid, setBuildid)}
            {field(t("tools.depotLabel"), label, setLabel)}
            {field(t("tools.depotEntry"), entryName, setEntryName)}
          </Box>
          {field(t("tools.depotContentBase"), contentBase, setContentBase, { fullWidth: true, placeholder: "/games/Valheim-Valkream-v3/hash" })}
          {field(t("tools.ignoreLabel"), ignoreText, setIgnoreText, { fullWidth: true, multiline: true, minRows: 2 })}
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" disabled={busy || !manifest.trim() || !depotId.trim()} onClick={run}>
              {busy ? t("tools.computing") : t("tools.depotRun")}
            </Button>
            {busy && <Button onClick={() => window.electron_API.toolsDepotCancel()}>{t("common.cancel")}</Button>}
            <Button
              disabled={!depotId.trim()}
              onClick={() => window.open(`https://steamdb.info/depot/${encodeURIComponent(depotId.trim())}/manifests/`, "_blank")}
            >
              {t("tools.depotSteamDb")}
            </Button>
          </Box>
          {busy && (
            <Box sx={{ width: "100%" }} role="status" aria-live="polite">
              <LinearProgress variant={percent === undefined ? "indeterminate" : "determinate"} value={percent} sx={{ height: 8, borderRadius: 4 }} />
              <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
                {t(progress?.phase === "hash" ? "tools.depotPhaseHash" : "tools.depotPhaseDownload")}
              </Typography>
              {qrLines.length > 0 && <QrCode lines={qrLines} />}
            </Box>
          )}
          {snippet && (
            <>
              <Typography variant="body2">
                {t("tools.depotDone", { count: results.length })}
              </Typography>
              <TextField
                fullWidth
                size="small"
                multiline
                minRows={6}
                maxRows={18}
                value={snippet}
                slotProps={{ input: { readOnly: true, sx: { fontFamily: "monospace", fontSize: 12 } } }}
              />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button onClick={() => copy(snippet, "latest.yml")}>{t("tools.depotCopy")}</Button>
                <Button onClick={exportAll}>{t("tools.depotExport")}</Button>
              </Box>
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}
