/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Nouvelle version Steam d'une entrée `steam_library` / `depot_steam` : version du jeu, buildid, manifeste par
 * plateforme (SteamDB). Chaque plateforme cochée est téléchargée (DepotDownloader, QR code), hashée puis supprimée ;
 * l'entrée reçoit `version`, `buildid`, `content`, `hash` et `depot`, les plateformes non cochées gardent leurs données.
 */

import { Box, Button, Checkbox, FormControlLabel, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DepotVersionsProgress, EntryView } from "@shared/types";

import { notify } from "@/src/utils/notify";
import { QrCode } from "../../../../home/component/buttons-bar/steam-qr-code";
import { cleanLines, isAnyQrLine } from "../../../../home/component/buttons-bar/steam-terminal";
import { fail } from "../tool-helpers";
import { buildSteamOps, depotOs, ignoreFor, nextContentLink, readSteam, type SteamUpdate } from "./steam-version";
import { treePath, type UpdateApi } from "./use-update-session";

const DEFAULT_APP_ID = "892970";

export default function SteamVersionPanel({ entry, api }: { entry: EntryView; api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy: editing, apply, addExtra } = api;
  const state = useMemo(() => readSteam(entry.yaml, entry.type), [entry.yaml, entry.type]);
  const [appId, setAppId] = useState(DEFAULT_APP_ID);
  const [version, setVersion] = useState(entry.version);
  const [buildid, setBuildid] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [depots, setDepots] = useState<Record<string, string>>({});
  const [manifests, setManifests] = useState<Record<string, string>>({});
  const [builds, setBuilds] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<DepotVersionsProgress | null>(null);
  const [current, setCurrent] = useState("");
  const [qrLines, setQrLines] = useState<string[]>([]);
  const qrRun = useRef<string[]>([]);
  const [done, setDone] = useState("");

  useEffect(() => {
    if (!running) return;
    window.electron_API.onToolsDepotProgress((data) => {
      setProgress((previous) => ({ ...previous, ...data }) as DepotVersionsProgress);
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
  }, [running, t]);

  const rows = state.rows.map((row) => ({
    ...row,
    depotId: depots[row.platform] ?? row.depotId,
    manifest: manifests[row.platform] ?? "",
    newBuildid: builds[row.platform] ?? "",
    included: picked[row.platform] ?? false,
  }));
  const selected = rows.filter((row) => row.included);
  const ready = selected.length > 0 && selected.every((row) => /^\d+$/.test(row.depotId) && /^\d{1,20}$/.test(row.manifest.trim())) && /^\d+$/.test(appId) && version.trim() !== "";

  const run = async () => {
    setRunning(true);
    setDone("");
    setFinished([]);
    const updates: SteamUpdate[] = [];
    try {
      for (const row of selected) {
        setCurrent(row.platform);
        setQrLines([]);
        qrRun.current = [];
        setProgress(null);
        const output = await window.electron_API.toolsDepotVersions({
          appId: Number(appId),
          depotId: row.depotId,
          manifest: row.manifest.trim(),
          buildid: (row.newBuildid.trim() || buildid.trim()),
          ignore: [...ignoreFor(entry.yaml.to_ignore, row.platform), ".DepotDownloader/**"],
          os: depotOs(row.platform),
          entryName: entry.entry,
          contentBase: "/games/x/hash",
        });
        const [result] = output.results;
        const content = nextContentLink(row.content, entry.version, version.trim(), { gameId: session.gameId, channel: session.target, entry: entry.entry, platform: row.platform });
        addExtra({ path: treePath(content), text: JSON.stringify(result.files, null, 2) }, t("assistant.steam.manifestFile", { entry: entry.entry, platform: row.platform, count: result.fileCount }));
        updates.push({ platform: row.platform, depotId: row.depotId, manifest: row.manifest.trim(), content, hash: result.hash, buildid: row.newBuildid.trim() || buildid.trim() || undefined });
        setFinished((previous) => [...previous, row.platform]);
      }
      if (await apply(buildSteamOps({ tier: entry.tier, entry: entry.entry }, entry.yaml, state, updates, version, buildid))) {
        setDone(t("assistant.steam.done", { count: updates.length, version: version.trim() }));
        notify(t("notify.doneTitle"), t("notify.depotHashDone", { count: updates.length }));
        enqueueSnackbar(t("assistant.steam.done", { count: updates.length, version: version.trim() }), { variant: "success" });
      }
    } catch (error) {
      fail(error);
      notify(t("notify.errorTitle"), t("notify.depotHashFailed"));
    } finally {
      setRunning(false);
    }
  };

  const block = running || editing;
  return (
    <Box className="ua-card">
      <Stack spacing={1.5}>
        <Typography variant="subtitle2">{t("assistant.steam.title")}</Typography>
        <Typography variant="caption">{t("assistant.steam.help")}</Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
          <TextField size="small" label={t("assistant.steam.gameVersion")} value={version} onChange={(event) => setVersion(event.target.value)} disabled={block} sx={{ width: 160 }} />
          <TextField size="small" label="Build ID" value={buildid} onChange={(event) => setBuildid(event.target.value)} disabled={block} sx={{ width: 160 }} placeholder={t("assistant.steam.buildidHelp")} />
          <TextField size="small" label="App ID" value={appId} onChange={(event) => setAppId(event.target.value)} disabled={block} sx={{ width: 130 }} />
        </Stack>
        {rows.map((row) => (
          <Stack key={row.platform} direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
            <FormControlLabel sx={{ minWidth: 110 }} control={<Checkbox checked={row.included} disabled={block} onChange={(event) => setPicked({ ...picked, [row.platform]: event.target.checked })} />} label={row.platform === "all" ? t("assistant.steam.single") : row.platform} />
            <TextField size="small" label="Depot ID" value={row.depotId} onChange={(event) => setDepots({ ...depots, [row.platform]: event.target.value })} disabled={block || !row.included} sx={{ width: 120 }} />
            <TextField size="small" label={t("assistant.steam.manifest")} value={row.manifest} onChange={(event) => setManifests({ ...manifests, [row.platform]: event.target.value })} disabled={block || !row.included} sx={{ flex: 1, minWidth: 200 }} helperText={row.included ? undefined : t("assistant.steam.kept")} />
            <TextField size="small" label="Build ID" value={row.newBuildid} onChange={(event) => setBuilds({ ...builds, [row.platform]: event.target.value })} disabled={block || !row.included} sx={{ width: 150 }} placeholder={row.buildid ?? buildid} helperText={row.included && row.buildid ? t("assistant.steam.currentBuild", { build: row.buildid }) : undefined} />
            <Button size="small" disabled={!/^\d+$/.test(row.depotId)} onClick={() => window.open(`https://steamdb.info/depot/${encodeURIComponent(row.depotId)}/manifests/`, "_blank")}>SteamDB</Button>
          </Stack>
        ))}
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
          <Button variant="contained" size="small" disabled={!ready || block} onClick={run}>{running ? t("tools.computing") : t("assistant.steam.run")}</Button>
          {running && <Button size="small" onClick={() => window.electron_API.toolsDepotCancel()}>{t("common.cancel")}</Button>}
        </Stack>
        {running && (
          <Box role="status" aria-live="polite">
            <LinearProgress variant={progress?.percent === undefined ? "indeterminate" : "determinate"} value={progress?.percent} sx={{ height: 8, borderRadius: 4 }} />
            <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
              {current} ({finished.length + 1}/{selected.length}) · {t(progress?.phase === "hash" ? "tools.depotPhaseHash" : "tools.depotPhaseDownload")}
              {progress?.percent !== undefined ? ` · ${Math.round(progress.percent)} %` : ""}
              {finished.length > 0 ? ` · ✓ ${finished.join(", ")}` : ""}
            </Typography>
            {qrLines.length > 0 && <QrCode lines={qrLines} />}
          </Box>
        )}
        {done && <Typography variant="caption" color="success.main">{done}</Typography>}
      </Stack>
    </Box>
  );
}
