/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Étape 4 : version, résumé des changements, alertes, liens, canal de destination (passer une beta en stable)
 * et enregistrement de toute l'arborescence modifiée dans un dossier choisi.
 */

import { Alert, Button, Checkbox, Chip, FormControlLabel, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BumpPart, Channel, LatestWarning, OutputFile, ToolsLinkCheck } from "@shared/types";

import { archiveName } from "../../../../../../../instances/bump-latest";
import { fail } from "../tool-helpers";
import ArchiveProgressBar from "./ArchiveProgressBar";
import ThemedSelect, { Option } from "./ThemedSelect";
import { notesOf } from "./linked-json";
import { buildReadme, readmeModsOf } from "./readme";
import { ALL_CHANNELS } from "./SourceStep";
import { defaultLatestLink, treePath, type UpdateApi } from "./use-update-session";

type Part = BumpPart | "none";

const warningKey = (warning: LatestWarning): string => `${warning.code}:${"entry" in warning ? warning.entry : ""}:${"option" in warning ? warning.option : ""}:${"message" in warning ? warning.message : ""}`;

export default function SummaryStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy, apply, patch, targetLink, reset } = api;
  const view = session.view;
  const [part, setPart] = useState<Part>("patch");
  const [archive, setArchive] = useState(true);
  const [readme, setReadme] = useState(false);
  const [links, setLinks] = useState<ToolsLinkCheck[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);

  const originalVersion = useMemo(() => /^version:\s*["']?([^\s"'#]+)/m.exec(session.original)?.[1] ?? "?", [session.original]);
  const changedTexts = (["event", "maintenance", "changelog", "contributors", "mods"] as const).filter((key) => session[key]?.link && session[key].text !== session[key].original);
  const indexChanged = Boolean(session.index?.link) && session.index!.text !== session.index!.original;
  const notesMissing = Boolean(session.changelog) && !notesOf(session.changelog?.text ?? "", view?.version ?? "").fr.trim() && (view?.changes.length ?? 0) > 0;
  const promoting = session.target !== session.channel;
  // Un changement de contenu exige une nouvelle version : on n'enregistre pas tant que la version (ou celle d'une entrée modifiée) n'a pas monté
  const needsBump = view?.warnings.some((warning) => warning.code === "entryVersionNotBumped" || warning.code === "versionNotBumped") ?? false;
  // Fichiers écrits par cette session : absents du serveur tant qu'ils ne sont pas publiés (un 404 est normal)
  const publishing = new Set([...Object.keys(session.extra), ...changedTexts.map((key) => treePath(session[key]!.link!)), ...(indexChanged ? [treePath(session.index!.link!)] : [])]);

  if (!view) return null;

  const bump = async () => {
    if (part === "none") return;
    if (await apply([{ op: "bump", part, now: new Date().toISOString() }])) setLinks(null);
  };

  const checkLinks = async () => {
    setChecking(true);
    try {
      setLinks(await window.electron_API.toolsCheckLinks({ name: "latest.yml", text: session.text }));
    } catch (error) {
      fail(error);
    } finally {
      setChecking(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const files: OutputFile[] = [{ path: treePath(targetLink), text: session.text }];
      if (archive) {
        // Ancien fichier du canal de destination, gardé sous un nom daté (revenir en arrière = le recopier)
        const previous = promoting ? await window.electron_API.toolsFetchText(targetLink).catch(() => "") : session.original;
        const previousVersion = /^version:\s*["']?([^\s"'#]+)/m.exec(previous)?.[1];
        if (previous && previousVersion) {
          const path = treePath(targetLink);
          const slash = path.lastIndexOf("/");
          files.push({ path: `${path.slice(0, slash + 1)}history/${archiveName(path.slice(slash + 1), previousVersion)}`, text: previous });
        }
      }
      if (readme) {
        const notes = notesOf(session.changelog?.text ?? "", view?.version ?? "").fr;
        files.push({
          path: `games/${session.gameId}/README.md`,
          text: buildReadme({ game: session.gameId, version: view?.version ?? "", channel: session.target, date: new Date().toISOString(), notes, mods: readmeModsOf(session.mods?.text ?? "") }),
        });
      }
      for (const key of changedTexts) files.push({ path: treePath(session[key]!.link!), text: session[key]!.text });
      if (indexChanged) files.push({ path: treePath(session.index!.link!), text: session.index!.text });
      for (const { label: _label, ...file } of Object.values(session.extra)) files.push(file);
      const result = await window.electron_API.toolsSaveFiles(files);
      if (result) enqueueSnackbar(t("assistant.summary.saved", { count: result.written.length, directory: result.directory }), { variant: "success" });
    } catch (error) {
      fail(error);
    } finally {
      setSaving(false);
    }
  };

  const { warnings } = view;

  return (
    <Stack spacing={2}>
      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.summary.versionTitle")}</Typography>
        <Typography variant="body2">{t("assistant.summary.versionLine", { from: originalVersion, to: view.version })}</Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1, alignItems: "center" }}>
          <ToggleButtonGroup exclusive size="small" value={part} onChange={(_event, next: Part | null) => next && setPart(next)} aria-label={t("assistant.summary.part")}>
            {(["patch", "minor", "major"] as const).map((item) => (
              <ToggleButton key={item} value={item}>{t(`tools.bump.${item}`)}</ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Button variant="contained" size="small" disabled={busy || view.version !== originalVersion} onClick={bump}>{t("assistant.summary.bump")}</Button>
        </Stack>
        <Typography variant="caption">{t("assistant.summary.bumpHelp")}</Typography>
      </Stack>

      <Stack spacing={0.5}>
        <Typography variant="subtitle2">{t("assistant.summary.changes", { count: view.changes.length })}</Typography>
        {view.changes.length === 0 && <Typography variant="body2" sx={{ opacity: 0.7 }}>{t("assistant.summary.noChanges")}</Typography>}
        {view.changes.map((change) => (
          <Stack key={`${change.tier}|${change.entry}`} direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Chip size="small" color={change.kind === "added" ? "success" : change.kind === "removed" ? "error" : "warning"} label={t(`assistant.summary.kind.${change.kind}`)} />
            <Typography variant="body2">{change.tier} › {change.entry}{change.fields.length > 0 ? ` : ${change.fields.join(", ")}` : ""}</Typography>
          </Stack>
        ))}
        {indexChanged && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Chip size="small" color="warning" label={t("assistant.summary.kind.changed")} />
            <Typography variant="body2">{session.index?.link}</Typography>
          </Stack>
        )}
        {changedTexts.map((key) => (
          <Stack key={key} direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Chip size="small" color="warning" label={t("assistant.summary.kind.changed")} />
            <Typography variant="body2">{session[key]?.link}</Typography>
          </Stack>
        ))}
      </Stack>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.summary.alerts")}</Typography>
        {warnings.length === 0 && !notesMissing && <Alert severity="success">{t("assistant.summary.allGood")}</Alert>}
        {warnings.map((warning) => (
          <Alert key={warningKey(warning)} severity={warning.code === "noChanges" || warning.code === "commentedEntries" ? "info" : warning.code === "entryInvalid" ? "error" : "warning"}>
            {t(`assistant.warnings.${warning.code}`, { entry: "entry" in warning ? warning.entry : "", count: "count" in warning ? warning.count : 0, message: "message" in warning ? warning.message : "", option: "option" in warning ? warning.option : "" })}
          </Alert>
        ))}
        {notesMissing && <Alert severity="warning">{t("assistant.warnings.notesMissing", { version: view.version })}</Alert>}
      </Stack>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.summary.destination")}</Typography>
        <ThemedSelect size="small" sx={{ maxWidth: 220 }} label={t("assistant.summary.targetChannel")} value={session.target} onChange={(event) => { patch({ target: event.target.value as Channel }); setLinks(null); }}>
          {ALL_CHANNELS.map((item) => (
            <Option key={item} value={item}>{item}{item === session.channel ? ` (${t("assistant.summary.sameChannel")})` : ""}</Option>
          ))}
        </ThemedSelect>
        {promoting && <Alert severity="info">{t("assistant.summary.promote", { from: session.channel, to: session.target })}</Alert>}
        {!session.remote?.channels[session.target] && <Alert severity="warning">{t("assistant.summary.channelUndeclared", { channel: session.target, link: defaultLatestLink(session.gameId, session.target) })}</Alert>}
        <FormControlLabel control={<Checkbox checked={readme} onChange={(event) => setReadme(event.target.checked)} />} label={t("assistant.summary.readme")} />
        <FormControlLabel control={<Checkbox checked={archive} onChange={(event) => setArchive(event.target.checked)} />} label={t("assistant.summary.archive")} />
      </Stack>

      <Stack spacing={0.5}>
        <Typography variant="subtitle2">{t("assistant.summary.files")}</Typography>
        <Typography variant="body2" sx={{ fontFamily: "monospace" }}>{treePath(targetLink)}</Typography>
        {changedTexts.map((key) => <Typography key={key} variant="body2" sx={{ fontFamily: "monospace" }}>{treePath(session[key]!.link!)}</Typography>)}
        {Object.values(session.extra).map((file) => (
          <Stack key={file.path} direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography variant="body2" sx={{ fontFamily: "monospace", flex: 1, wordBreak: "break-all" }}>{file.path} <span style={{ opacity: 0.6 }}>— {file.label}</span></Typography>
            <Button size="small" onClick={() => api.removeExtra(file.path)}>{t("assistant.summary.drop")}</Button>
          </Stack>
        ))}
      </Stack>

      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
          <Button variant="outlined" disabled={checking || busy} onClick={checkLinks}>{checking ? t("tools.publishChecking") : t("assistant.summary.checkLinks")}</Button>
          <Button variant="contained" disabled={saving || busy || needsBump} onClick={save}>{t("assistant.summary.save")}</Button>
          <Button color="inherit" onClick={reset}>{t("assistant.summary.restart")}</Button>
        </Stack>
        <ArchiveProgressBar active={saving} />
        {needsBump && (
          <Alert severity="error" action={<Button color="inherit" size="small" disabled={busy || part === "none"} onClick={bump}>{t("assistant.summary.bumpNow")}</Button>}>
            {t("assistant.summary.mustBump")}
          </Alert>
        )}
        <Typography variant="caption">{t("assistant.summary.saveHelp")}</Typography>
        {links && (() => {
          const broken = links.filter((item) => !item.ok && !publishing.has(treePath(item.link)));
          const toPublish = links.length - links.filter((item) => item.ok).length - broken.length;
          return (
            <Alert severity={broken.length > 0 ? "error" : "success"} sx={{ whiteSpace: "pre-line", wordBreak: "break-all" }}>
              {broken.length > 0
                ? [t("tools.publishLinksBroken", { count: broken.length, total: links.length }), ...broken.map((item) => `${item.entry} · ${item.url} — ${item.error}`)].join("\n")
                : t("tools.publishLinksOk", { count: links.length - toPublish })}
              {toPublish > 0 ? `\n${t("assistant.summary.linksToPublish", { count: toPublish })}` : ""}
            </Alert>
          );
        })()}
      </Stack>
    </Stack>
  );
}
