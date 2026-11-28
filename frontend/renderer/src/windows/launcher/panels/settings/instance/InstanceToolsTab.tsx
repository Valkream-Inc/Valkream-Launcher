/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Tools (admin) : outils de préparation du remote, présentés en étapes simples
 * (1. source, 2. lancer avec une barre de progression, 3. résultat).
 * - Hash d'un dossier : `hash` du latest.yml + `hash.json`, export prêt pour le backend ;
 * - Liste de mods : depuis un manifest Thunderstore (`Auteur-Nom-Version`) donné en liste collée,
 *   en lien ou en fichier, avec images, descriptions et liens, prête pour `mods.config.json`.
 */

import {
  Avatar,
  Box,
  Button,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useEffect, useRef, useState } from "react";

import type {
  ModsApi,
  ModsListResult,
  DepotVersionResult,
  DepotVersionsProgress,
  ToolsHashFileSummary,
  ToolsHashSummary,
  ToolsProgress,
} from "@shared/types";

import { useTranslation } from "react-i18next";
import i18n from "../../../../../i18n";
import { formatBytes } from "../../../../../i18n/format-bytes";
import { isQrLine } from "../../../../../i18n/qr-block";
import {
  isQrLineFallback,
  QrCode,
  sanitizeTerminalLine,
} from "../../home/component/buttons-bar/steam-source-dialog";
import PagedList from "../component/paged-list/paged-list";
import SettingsBox from "../component/settings-box/settings-box";
import SettingsTitle from "../component/settings-title/settings-title";

const fail = (error: unknown) =>
  enqueueSnackbar(error instanceof Error ? error.message : String(error), {
    variant: "error",
  });

const copy = async (text: string, label: string) => {
  try {
    await navigator.clipboard.writeText(text);
    enqueueSnackbar(i18n.t("tools.copied", { label }), { variant: "success" });
  } catch (error) {
    fail(error);
  }
};

const save = async (name: string, text: string) => {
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

const lines = (text: string) =>
  text
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);

/** Progression de l'outil `tool` (événements `tools:progress` du main) ; `null` hors exécution. */
const useToolProgress = (tool: ToolsProgress["tool"], running: boolean) => {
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
function ToolProgress({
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
const Step = ({ index, label }: { index: number; label: string }) => (
  <Typography variant="subtitle2" sx={{ fontWeight: 700, opacity: 0.85 }}>
    {index}. {label}
  </Typography>
);

function HashFolderTool() {
  const { t } = useTranslation();
  const [ignoreText, setIgnoreText] = useState("");
  const [result, setResult] = useState<ToolsHashSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const progress = useToolProgress("hash", busy);

  const pick = () =>
    run(async () => {
      const next = await window.electron_API.toolsHashFolder(lines(ignoreText));
      if (next) setResult(next);
    });

  const exportFiles = () =>
    run(async () => {
      const done = await window.electron_API.toolsExportHash(lines(ignoreText));
      if (done)
        enqueueSnackbar(t("tools.exported", { output: done.output }), {
          variant: "success",
        });
    });

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.hashTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Step index={1} label={t("tools.stepOptions")} />
          <TextField
            fullWidth
            size="small"
            multiline
            minRows={2}
            label={t("tools.ignoreLabel")}
            value={ignoreText}
            onChange={(event) => setIgnoreText(event.target.value)}
          />
          <Step index={2} label={t("tools.stepRun")} />
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" disabled={busy} onClick={pick}>
              {busy ? t("tools.computing") : t("tools.pick")}
            </Button>
            {result && (
              <Button disabled={busy} onClick={exportFiles}>
                {t("tools.exportFiles")}
              </Button>
            )}
          </Box>
          <ToolProgress running={busy} progress={progress} />
          {result && <Step index={3} label={t("tools.stepResult")} />}
          {result && (
            <>
              <Typography
                variant="body2"
                sx={{ wordBreak: "break-all", userSelect: "text" }}
              >
                {result.folder}
                <br />
                {t("tools.files", {
                  count: result.fileCount,
                  size: formatBytes(result.totalBytes),
                })}
              </Typography>
              <Typography
                variant="caption"
                sx={{ wordBreak: "break-all", userSelect: "text" }}
              >
                {t("tools.hashLine", { hash: result.hash })}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button onClick={() => copy(result.hash, t("tools.hashName"))}>
                  {t("tools.copyHash")}
                </Button>
                <Button
                  onClick={() =>
                    copy(JSON.stringify(result.manifest, null, 2), "hash.json")
                  }
                >
                  {t("tools.copyManifest")}
                </Button>
                <Button
                  onClick={() =>
                    save("hash.json", JSON.stringify(result.manifest, null, 2))
                  }
                >
                  {t("tools.saveManifest")}
                </Button>
              </Box>
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}

/** Versions Steam : télécharge chaque manifeste d'un depot (DepotDownloader), le hashe, génère le latest.yml. */
function DepotVersionsTool() {
  const { t } = useTranslation();
  const [appId, setAppId] = useState("892970");
  const [depotId, setDepotId] = useState("892972");
  const [platform, setPlatform] = useState<"windows" | "linux" | "macos">("windows");
  const [versionsText, setVersionsText] = useState("");
  const [ignoreText, setIgnoreText] = useState("");
  const [entryName, setEntryName] = useState("valheim");
  const [contentBase, setContentBase] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<DepotVersionsProgress | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [qrLines, setQrLines] = useState<string[]>([]);
  const qrRun = useRef<string[]>([]);
  const [results, setResults] = useState<DepotVersionResult[]>([]);
  const [snippet, setSnippet] = useState("");

  useEffect(() => {
    if (!busy) return;
    window.electron_API.onToolsDepotProgress((data) => {
      setProgress((previous) => ({ ...previous, ...data }) as DepotVersionsProgress);
      if (data.line === undefined) return;
      for (const raw of sanitizeTerminalLine(data.line).split("\n")) {
        const line = raw.trimEnd();
        if (isQrLine(line) || isQrLineFallback(line)) {
          qrRun.current = [...qrRun.current, line];
          setQrLines(qrRun.current);
        } else if (line.trim()) {
          qrRun.current = [];
          setLog((previous) => [...previous, line].slice(-40));
        }
      }
    });
    return () => window.electron_API.removeToolsDepotProgressListeners();
  }, [busy]);

  const run = async () => {
    setBusy(true);
    setResults([]);
    setSnippet("");
    setLog([]);
    setQrLines([]);
    qrRun.current = [];
    setProgress(null);
    try {
      const output = await window.electron_API.toolsDepotVersions({
        appId: Number(appId),
        depotId: depotId.trim(),
        os: platform,
        versions: versionsText,
        ignore: lines(ignoreText),
        entryName: entryName.trim(),
        contentBase: contentBase.trim(),
      });
      setResults(output.results);
      setSnippet(output.snippet);
    } catch (error) {
      fail(error);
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
  return (
    <>
      <SettingsTitle warn={false}>{t("tools.depotTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.depotHelp")}</Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <TextField size="small" label="App ID" value={appId} onChange={(event) => setAppId(event.target.value)} />
            <TextField size="small" label="Depot ID" value={depotId} onChange={(event) => setDepotId(event.target.value)} />
            <TextField
              select
              size="small"
              label={t("tools.depotOs")}
              value={platform}
              onChange={(event) => setPlatform(event.target.value as typeof platform)}
              sx={{ minWidth: 130 }}
            >
              <MenuItem value="windows">Windows</MenuItem>
              <MenuItem value="linux">Linux</MenuItem>
              <MenuItem value="macos">macOS</MenuItem>
            </TextField>
          </Box>
          <TextField
            fullWidth
            size="small"
            multiline
            minRows={4}
            label={t("tools.depotVersions")}
            placeholder={"5099988776655443322 17000000 0.221.12\n4088877665544332211 16500000 0.220.5"}
            helperText={t("tools.depotVersionsHelp")}
            value={versionsText}
            onChange={(event) => setVersionsText(event.target.value)}
          />
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <TextField size="small" label={t("tools.depotEntry")} value={entryName} onChange={(event) => setEntryName(event.target.value)} />
            <TextField
              size="small"
              sx={{ flex: 1, minWidth: 240 }}
              label={t("tools.depotContentBase")}
              placeholder="/games/Valheim-Valkream-v3/hash"
              value={contentBase}
              onChange={(event) => setContentBase(event.target.value)}
            />
          </Box>
          <TextField
            fullWidth
            size="small"
            multiline
            minRows={2}
            label={t("tools.ignoreLabel")}
            value={ignoreText}
            onChange={(event) => setIgnoreText(event.target.value)}
          />
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" disabled={busy || !versionsText.trim()} onClick={run}>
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
              <LinearProgress
                variant={percent === undefined ? "indeterminate" : "determinate"}
                value={percent}
                sx={{ height: 8, borderRadius: 4 }}
              />
              {progress?.manifest && (
                <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
                  {t("tools.depotProgress", {
                    index: (progress.index ?? 0) + 1,
                    total: progress.total ?? 1,
                    manifest: progress.manifest,
                    phase: t(progress.phase === "hash" ? "tools.depotPhaseHash" : "tools.depotPhaseDownload"),
                  })}
                </Typography>
              )}
              {qrLines.length > 0 && <QrCode lines={qrLines} />}
              {log.length > 0 && (
                <Typography component="pre" variant="caption" sx={{ m: 0, mt: 1, maxHeight: 120, overflow: "auto", whiteSpace: "pre-wrap", userSelect: "text" }}>
                  {log.slice(-8).join("\n")}
                </Typography>
              )}
            </Box>
          )}
          {snippet && (
            <>
              <Typography variant="body2">
                {t("tools.depotDone", { count: results.length })}
              </Typography>
              <TextField fullWidth size="small" multiline minRows={6} maxRows={18} value={snippet} slotProps={{ input: { readOnly: true, sx: { fontFamily: "monospace", fontSize: 12 } } }} />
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

/** Hash d'un seul fichier : manifeste (hash du launcher, indépendant de l'indentation) ou archive (sha256). */
function HashFileTool() {
  const { t } = useTranslation();
  const [ignoreText, setIgnoreText] = useState("");
  const [result, setResult] = useState<ToolsHashFileSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    setBusy(true);
    try {
      const next = await window.electron_API.toolsHashFile(lines(ignoreText));
      if (next) setResult(next);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.hashFileTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.hashFileHelp")}</Typography>
          <TextField
            fullWidth
            size="small"
            multiline
            minRows={2}
            label={t("tools.ignoreLabel")}
            value={ignoreText}
            onChange={(event) => setIgnoreText(event.target.value)}
          />
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" disabled={busy} onClick={pick}>
              {busy ? t("tools.computing") : t("tools.pickFileToHash")}
            </Button>
          </Box>
          {result && (
            <>
              <Typography variant="body2" sx={{ wordBreak: "break-all", userSelect: "text" }}>
                {result.file}
                <br />
                {result.kind === "manifest"
                  ? t("tools.kindManifest", { count: result.fileCount ?? 0 })
                  : t("tools.kindFile", { size: formatBytes(result.size) })}
              </Typography>
              <Typography variant="caption" sx={{ wordBreak: "break-all", userSelect: "text" }}>
                {t("tools.hashLine", { hash: result.hash })}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button onClick={() => copy(result.hash, t("tools.hashName"))}>{t("tools.copyHash")}</Button>
              </Box>
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}

type ModsSourceMode = "list" | "url" | "file";

function ModsListTool() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ModsSourceMode>("list");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  /** Chemin du tableau dans un JSON (liens et fichiers : `dependencies`, `packs.0.mods`…). */
  const [key, setKey] = useState("");
  const [withDependencies, setWithDependencies] = useState(true);
  /** Jeu (communauté Thunderstore / Hexium) : sert aux liens de page des mods (`/c/<jeu>/p/…`). */
  const [community, setCommunity] = useState("");
  /** API des mods : détection automatique, ou Thunderstore / Hexium / Nexus Mods (clé API des réglages). */
  const [api, setApi] = useState<ModsApi>("auto");
  /** Lien de page Thunderstore / Hexium : le mod (et ses dépendances) sont lus via l'API, pas de clé à donner. */
  const isPackagePage =
    mode === "url" &&
    (/^https:\/\/(www\.)?(thunderstore\.io|hexium\.gg)\/(c\/[\w-]+\/)?(p|package)\//.test(url.trim()) ||
      /^https:\/\/(www\.)?nexusmods\.com\/[\w]+\/mods\/\d+/.test(url.trim()));
  const [result, setResult] = useState<ModsListResult | null>(null);
  const [busy, setBusy] = useState(false);
  const progress = useToolProgress("mods", busy);

  const source = mode === "list" ? text : mode === "url" ? url.trim() : (file?.text ?? "");
  const valid =
    mode === "url" ? /^https?:\/\/\S+$/.test(source) : source.trim() !== "";

  const pickFile = async () => {
    try {
      const picked = await window.electron_API.toolsOpenTextFile();
      if (picked) setFile(picked);
    } catch (error) {
      fail(error);
    }
  };

  const generate = async () => {
    setBusy(true);
    try {
      setResult(await window.electron_API.toolsModsList(source, api, mode === "list" ? undefined : key.trim() || undefined, withDependencies, community.trim() || undefined));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const json = result ? JSON.stringify(result.mods, null, 2) : "";

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.modsTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Step index={1} label={t("tools.stepSource")} />
          <ToggleButtonGroup
            exclusive
            size="small"
            value={mode}
            onChange={(_event, next: ModsSourceMode | null) => next && setMode(next)}
            aria-label={t("tools.stepSource")}
          >
            <ToggleButton value="list">{t("tools.mode.list")}</ToggleButton>
            <ToggleButton value="url">{t("tools.mode.url")}</ToggleButton>
            <ToggleButton value="file">{t("tools.mode.file")}</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            fullWidth
            select
            size="small"
            label={t("tools.api.label")}
            helperText={api === "nexus" ? t("tools.api.nexusHelp") : t("tools.api.help")}
            value={api}
            onChange={(event) => setApi(event.target.value as ModsApi)}
          >
            {(["auto", "thunderstore", "hexium", "nexus"] as const).map((item) => (
              <MenuItem key={item} value={item}>
                {t(`tools.api.${item}`)}
              </MenuItem>
            ))}
          </TextField>
          {mode === "list" && (
            <TextField
            fullWidth
              size="small"
              multiline
              minRows={4}
              label={api === "nexus" ? t("tools.depsLabelNexus") : t("tools.depsLabel")}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          )}
          {mode === "url" && (
            <TextField
            fullWidth
              size="small"
              label={t("tools.urlLabel")}
              placeholder="https://…"
              value={url}
              error={url.trim() !== "" && !valid}
              helperText={url.trim() !== "" && !valid ? t("tools.urlInvalid") : undefined}
              onChange={(event) => setUrl(event.target.value)}
            />
          )}
          {mode === "file" && (
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
              <Button onClick={pickFile}>{t("tools.pickFile")}</Button>
              <Typography variant="body2">
                {file ? t("tools.fileLoaded", { name: file.name }) : t("tools.noFile")}
              </Typography>
            </Box>
          )}
          {api !== "nexus" && (
            <TextField
              fullWidth
              size="small"
              label={t("tools.communityLabel")}
              placeholder="valheim"
              helperText={t("tools.communityHelp")}
              value={community}
              onChange={(event) => setCommunity(event.target.value)}
            />
          )}
          {isPackagePage && (
            <FormControlLabel
              control={<Switch checked={withDependencies} onChange={(event) => setWithDependencies(event.target.checked)} />}
              label={t("tools.withDependencies")}
            />
          )}
          {mode !== "list" && !isPackagePage && (
            <TextField
            fullWidth
              size="small"
              label={t("tools.keyLabel")}
              placeholder="dependencies"
              helperText={t("tools.keyHelp")}
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          )}
          <Step index={2} label={t("tools.stepRun")} />
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" disabled={busy || !valid} onClick={generate}>
              {busy ? t("tools.fetching") : t("tools.generate")}
            </Button>
            {result && (
              <>
                <Button onClick={() => copy(json, "mods.config.json")}>
                  {t("tools.copyJson")}
                </Button>
                <Button onClick={() => save("mods.config.json", json)}>
                  {t("tools.save")}
                </Button>
              </>
            )}
          </Box>
          <ToolProgress running={busy} progress={progress} />
          {result?.failed.map((item) => (
            <Typography key={item.id} color="warning.main" variant="caption">
              {t("tools.unavailable", { id: item.id, error: item.error })}
            </Typography>
          ))}
        </Stack>
      </SettingsBox>

      {result && (
        <>
          <SettingsTitle warn={false}>
            {t("tools.preview", { count: result.mods.length })}
          </SettingsTitle>
          <PagedList items={result.mods} pageSize={10} renderItem={(mod) => {
            const description =
              typeof mod.description === "string"
                ? mod.description
                : (mod.description?.[i18n.language as "fr" | "en"] ??
                  mod.description?.en ??
                  mod.description?.fr);

            return (
              <SettingsBox key={mod.id ?? mod.name} warn={false}>
                <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
                  <Avatar variant="rounded" src={mod.icon} alt={mod.name} slotProps={{ img: { loading: "lazy", decoding: "async" } }}>
                    {mod.name.charAt(0)}
                  </Avatar>
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>{mod.name}</Typography>
                    {description && (
                      <Typography variant="body2">{description}</Typography>
                    )}
                  </Box>
                </Box>
              </SettingsBox>
            );
          }} />
        </>
      )}
    </>
  );
}

export default function InstanceToolsTab() {
  return (
    <>
      <HashFolderTool />
      <HashFileTool />
      <DepotVersionsTool />
      <ModsListTool />
    </>
  );
}
