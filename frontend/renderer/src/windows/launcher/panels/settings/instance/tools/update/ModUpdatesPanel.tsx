/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Mise à jour automatique des mods d'une entrée `thunderstore_modpack_url` : cherche la dernière version de chaque
 * mod (Thunderstore ou Hexium), laisse choisir ceux à monter, puis réécrit la liste (inline dans l'entrée, ou dans
 * le JSON du modpack, publié sous un nom portant la nouvelle version).
 */

import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { EntryView, ModUpdatesResult } from "@shared/types";

import { fail } from "../tool-helpers";
import { isServerLink, scalarString, simpleList } from "./entry-helpers";
import { nextEntryVersion, updateDependencies, withUpdatedDependencies } from "./mod-helpers";
import { nextContentLink } from "./steam-version";
import { treePath, type UpdateApi } from "./use-update-session";

export default function ModUpdatesPanel({ entry, api }: { entry: EntryView; api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy: editing, apply, addExtra } = api;
  const link = scalarString(entry.yaml.content);
  const inline = link === null ? simpleList(entry.yaml.content) : null;
  const key = scalarString(entry.yaml.key) ?? "dependencies";
  const apiChoice = (scalarString(entry.yaml["api-url"]) ?? "").includes("hexium") ? "hexium" : "thunderstore";
  const [result, setResult] = useState<ModUpdatesResult | null>(null);
  const [source, setSource] = useState("");
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(() => nextEntryVersion(entry.version));
  const [running, setRunning] = useState(false);

  if (link === null && inline === null) return null;
  if (link !== null && !isServerLink(link)) return null;

  const outdated = result?.mods.filter((mod) => mod.outdated) ?? [];
  const chosen = outdated.filter((mod) => !skipped.has(mod.id));

  const check = async () => {
    setRunning(true);
    setResult(null);
    try {
      // Le JSON déjà modifié dans cette session prime sur la version en ligne
      const text = inline ? inline.join("\n") : ((session.extra[treePath(link!)] as { text?: string } | undefined)?.text ?? (await window.electron_API.toolsFetchText(link!)));
      setSource(text);
      setResult(await window.electron_API.toolsModUpdates(text, apiChoice, link ? key : undefined));
      setSkipped(new Set());
    } catch (error) {
      fail(error);
    } finally {
      setRunning(false);
    }
  };

  const applyUpdates = async () => {
    const latest = new Map(chosen.map((mod) => [mod.id, mod.latest]));
    const ref = { tier: entry.tier, entry: entry.entry };
    const ops = [{ op: "set" as const, ...ref, key: "version", yaml: JSON.stringify(version.trim() || entry.version) }];
    if (inline) {
      ops.push({ op: "set" as const, ...ref, key: "content", yaml: JSON.stringify(updateDependencies(inline, latest)) });
    } else {
      const json = withUpdatedDependencies(source, key, latest, version.trim());
      if (!json) {
        fail(new Error(t("assistant.mods.badJson")));
        return;
      }
      const target = nextContentLink(link!, entry.version, version.trim(), { gameId: session.gameId, entry: entry.entry, platform: "all" });
      addExtra({ path: treePath(target), text: json }, t("assistant.mods.file", { entry: entry.entry, count: chosen.length }));
      ops.push({ op: "set" as const, ...ref, key: "content", yaml: JSON.stringify(target) });
    }
    if (await apply(ops)) {
      enqueueSnackbar(t("assistant.mods.done", { count: chosen.length }), { variant: "success" });
      setResult(null);
    }
  };

  return (
    <Box className="ua-card">
      <Stack spacing={1.25}>
        <Typography variant="subtitle2">{t("assistant.mods.title")}</Typography>
        <Typography variant="caption">{t("assistant.mods.help", { api: apiChoice })}</Typography>
        <Box>
          <Button variant="contained" size="small" disabled={running || editing} onClick={check}>{running ? t("tools.computing") : t("assistant.mods.check")}</Button>
        </Box>
        {result && outdated.length === 0 && <Alert severity="success">{t("assistant.mods.none", { count: result.mods.length })}</Alert>}
        {outdated.map((mod) => (
          <FormControlLabel
            key={mod.id}
            control={<Checkbox size="small" checked={!skipped.has(mod.id)} onChange={(event) => setSkipped((current) => { const next = new Set(current); if (event.target.checked) next.delete(mod.id); else next.add(mod.id); return next; })} />}
            label={<Typography variant="body2" sx={{ wordBreak: "break-all" }}>{mod.id} : {mod.current} → <b>{mod.latest}</b></Typography>}
          />
        ))}
        {result?.failed.map((item) => (
          <Typography key={item.id} variant="caption" color="error.main">{item.id} : {item.error}</Typography>
        ))}
        {chosen.length > 0 && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
            <TextField size="small" label={t("assistant.mods.newVersion")} value={version} onChange={(event) => setVersion(event.target.value)} sx={{ width: 150 }} />
            <Button variant="contained" size="small" disabled={editing || !version.trim()} onClick={applyUpdates}>{t("assistant.mods.apply", { count: chosen.length })}</Button>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
