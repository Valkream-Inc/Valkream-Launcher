/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Générateur de modpacks : lit un dossier `plugins`, cherche chaque mod sur Thunderstore puis Hexium, sépare les
 * mods personnalisés (connus d'aucune API, ajoutés à la main), puis prépare le JSON de chaque modpack et l'archive
 * des mods personnalisés. Rien n'est écrit sur le serveur : tout rejoint les fichiers à enregistrer.
 */

import { Alert, Box, Button, Checkbox, Chip, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EditOp, EntryView, ModScanItem, ModScanResult, ModSource } from "@shared/types";

import { fail } from "../tool-helpers";
import { isServerLink, scalarString, simpleList } from "./entry-helpers";
import { dependenciesOf, nextEntryVersion, withDependencyList } from "./mod-helpers";
import ArchiveProgressBar from "./ArchiveProgressBar";
import { dependenciesFor, existingMap, removedFrom, rowsFromScan, withSource, type BuildRow } from "./modpack-builder";
import { suggestLink } from "./entry-helpers";
import { nextContentLink } from "./steam-version";
import ThemedSelect, { Option } from "./ThemedSelect";
import { treePath, type UpdateApi } from "./use-update-session";

const NEW = "__new__";
const SOURCES: ModSource[] = ["thunderstore", "hexium", "custom"];
const DEFAULT_NAMES: Record<ModSource, string> = { thunderstore: "mods-thunderstore", hexium: "mods-hexium", custom: "mods-custom" };
const TIER = "game-details";

const isHexium = (entry: EntryView): boolean => (scalarString(entry.yaml["api-url"]) ?? "").includes("hexium");
const isOptional = (entry: EntryView): boolean => "optional" in entry.yaml;

export default function ModpackBuilder({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy: editing, apply, addExtra } = api;
  const view = session.view!;
  const modpacks = view.entries.filter((entry) => entry.type === "thunderstore_modpack_url" && !isOptional(entry));
  const zips = view.entries.filter((entry) => entry.type === "zip_url" && entry.tier === TIER);
  const candidates = (source: ModSource): EntryView[] => (source === "custom" ? zips : modpacks.filter((entry) => isHexium(entry) === (source === "hexium")));

  const [open, setOpen] = useState(false);
  const [scan, setScan] = useState<ModScanResult | null>(null);
  const [rows, setRows] = useState<BuildRow[]>([]);
  const [existing, setExisting] = useState<Map<string, string>>(new Map());
  const [targets, setTargets] = useState<Record<ModSource, string>>(() => ({
    thunderstore: candidates("thunderstore")[0]?.entry ?? NEW,
    hexium: candidates("hexium")[0]?.entry ?? NEW,
    custom: zips.find((entry) => /custom|perso/i.test(entry.entry))?.entry ?? NEW,
  }));
  const [names, setNames] = useState<Record<ModSource, string>>(DEFAULT_NAMES);
  const [version, setVersion] = useState(() => nextEntryVersion(view.version));
  const [working, setWorking] = useState(false);
  const [zipping, setZipping] = useState(false);

  const known = new Set(session.remote?.entryNames ?? []);
  const counts = useMemo(() => Object.fromEntries(SOURCES.map((source) => [source, rows.filter((row) => row.included && row.source === source).length])) as Record<ModSource, number>, [rows]);
  const removed = useMemo(() => removedFrom(existing, rows), [existing, rows]);

  /** Contenu actuel d'un JSON de modpack : la copie préparée dans la session prime sur la version en ligne. */
  const jsonOf = async (link: string): Promise<string> => (session.extra[treePath(link)] as { text?: string } | undefined)?.text ?? window.electron_API.toolsFetchText(link);

  const loadExisting = async (): Promise<Map<string, string>> => {
    const lists: string[][] = [];
    for (const entry of modpacks) {
      const link = scalarString(entry.yaml.content);
      try {
        if (link === null) lists.push(simpleList(entry.yaml.content) ?? []);
        else if (isServerLink(link)) lists.push(dependenciesOf(await jsonOf(link), scalarString(entry.yaml.key) ?? "dependencies"));
      } catch {
        // Liste illisible : elle compte comme vide, les mods apparaîtront « nouveaux »
      }
    }
    return existingMap(lists);
  };

  const pick = async () => {
    setWorking(true);
    try {
      const result = await window.electron_API.toolsScanMods();
      if (!result) return;
      const known = await loadExisting();
      const ids = result.items.map((item: ModScanItem) => item.id ?? item.name);
      const verdicts = await window.electron_API.toolsClassifyMods(ids);
      setExisting(known);
      setScan(result);
      setRows(rowsFromScan(result.items, verdicts, known));
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const patchRow = (index: number, change: Partial<BuildRow>) => setRows((current) => current.map((row, position) => (position === index ? { ...row, ...change } : row)));
  const targetName = (source: ModSource): string => (targets[source] === NEW ? names[source].trim() : targets[source]);
  const invalidName = (source: ModSource): boolean => counts[source] > 0 && !/^[\w.-]+$/.test(targetName(source));

  const generate = async () => {
    setWorking(true);
    try {
      const ops: EditOp[] = [];
      const next = version.trim();
      for (const source of ["thunderstore", "hexium"] as const) {
        if (counts[source] === 0) continue;
        const name = targetName(source);
        const entry = view.entries.find((item) => item.tier === TIER && item.entry === name);
        const ref = { tier: TIER, entry: name };
        const list = dependenciesFor(rows, source);
        if (!entry) {
          ops.push({ op: "add", ...ref, type: "thunderstore_modpack_url" });
          ops.push({ op: "set", ...ref, key: "key", yaml: '"dependencies"' });
          if (source === "hexium") ops.push({ op: "set", ...ref, key: "api-url", yaml: '"https://hexium.gg"' });
        }
        const oldLink = entry ? scalarString(entry.yaml.content) : null;
        if (entry && oldLink === null) {
          ops.push({ op: "set", ...ref, key: "content", yaml: JSON.stringify(list) });
        } else {
          const link = oldLink ? nextContentLink(oldLink, entry!.version, next, { gameId: session.gameId, channel: session.target, entry: name, platform: "all" }) : suggestLink(session.gameId, session.target, name, "mods", next);
          const template = oldLink && isServerLink(oldLink) ? await jsonOf(oldLink) : null;
          const json = withDependencyList(template, scalarString(entry?.yaml.key) ?? "dependencies", list, next, name);
          if (!json) throw new Error(t("assistant.mods.badJson"));
          addExtra({ path: treePath(link), text: json }, t("assistant.builder.jsonFile", { entry: name, count: list.length }));
          ops.push({ op: "set", ...ref, key: "content", yaml: JSON.stringify(link) });
        }
        ops.push({ op: "set", ...ref, key: "version", yaml: JSON.stringify(next) });
      }
      if (counts.custom > 0) {
        const name = targetName("custom");
        const ref = { tier: TIER, entry: name };
        setZipping(true);
        const zip = await window.electron_API.toolsZipMods(rows.filter((row) => row.included && row.source === "custom").map((row) => row.item), "tar.gz").finally(() => setZipping(false));
        if (!zip) return;
        const link = suggestLink(session.gameId, session.target, name, "tar", next);
        addExtra({ path: treePath(link), fromFile: zip.file }, t("assistant.builder.zipFile", { entry: name, count: zip.fileCount }));
        if (!view.entries.some((item) => item.tier === TIER && item.entry === name)) ops.push({ op: "add", ...ref, type: "zip_url" });
        ops.push({ op: "set", ...ref, key: "version", yaml: JSON.stringify(next) }, { op: "set", ...ref, key: "content", yaml: JSON.stringify(link) }, { op: "set", ...ref, key: "hash", yaml: JSON.stringify(zip.sha256) });
      }
      if (ops.length > 0 && (await apply(ops))) {
        enqueueSnackbar(t("assistant.builder.done"), { variant: "success" });
        setScan(null);
        setRows([]);
      }
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Box className="ua-card">
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
          <Typography variant="subtitle2" sx={{ flex: 1 }}>{t("assistant.builder.title")}</Typography>
          <Button size="small" onClick={() => setOpen(!open)}>{open ? t("assistant.mods.hide") : t("assistant.builder.open")}</Button>
        </Stack>
        {open && (
          <>
            <Typography variant="caption">{t("assistant.builder.help")}</Typography>
            <Box>
              <Button variant="contained" size="small" disabled={working || editing} onClick={pick}>{working ? t("assistant.working") : t("assistant.builder.pick")}</Button>
            </Box>
            {scan && (
              <>
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 0.5, alignItems: "center" }}>
                  <Typography variant="caption">{t("assistant.builder.scanned", { folder: scan.folder, count: rows.length })}</Typography>
                  {SOURCES.map((source) => <Chip key={source} size="small" label={`${t(`assistant.builder.source.${source}`)} : ${counts[source]}`} />)}
                </Stack>
                {rows.some((row) => row.verdict?.error) && <Alert severity="warning">{t("assistant.builder.networkWarning")}</Alert>}
                <Stack spacing={0.5} sx={{ maxHeight: 420, overflowY: "auto", pr: 0.5 }}>
                  {rows.map((row, index) => (
                    <Stack key={row.item} direction="row" spacing={1} sx={{ alignItems: "center", opacity: row.included ? 1 : 0.5 }}>
                      <Checkbox size="small" checked={row.included} onChange={(event) => patchRow(index, { included: event.target.checked })} />
                      <Typography variant="body2" sx={{ flex: 1, minWidth: 0, wordBreak: "break-all" }}>{row.id}</Typography>
                      {row.source !== "custom" && <Typography variant="caption">{row.version || "?"}{row.latest && row.latest !== row.version ? ` → ${row.latest}` : ""}</Typography>}
                      {row.source !== "custom" && row.status !== "same" && <Chip size="small" color={row.status === "new" ? "success" : "warning"} label={t(`assistant.builder.status.${row.status}`)} />}
                      <ThemedSelect size="small" value={row.source} onChange={(event) => setRows((current) => current.map((item, position) => (position === index ? withSource(item, event.target.value as ModSource, existing) : item)))} sx={{ width: 150 }}>
                        {SOURCES.map((source) => <Option key={source} value={source}>{t(`assistant.builder.source.${source}`)}</Option>)}
                      </ThemedSelect>
                    </Stack>
                  ))}
                </Stack>
                {removed.length > 0 && <Alert severity="info">{t("assistant.builder.removed", { count: removed.length, list: removed.slice(0, 8).join(", ") + (removed.length > 8 ? "…" : "") })}</Alert>}

                <Typography variant="subtitle2">{t("assistant.builder.targets")}</Typography>
                {SOURCES.filter((source) => counts[source] > 0).map((source) => (
                  <Stack key={source} direction="row" spacing={1} sx={{ alignItems: "flex-start", flexWrap: "wrap", rowGap: 1 }}>
                    <ThemedSelect size="small" sx={{ minWidth: 260 }} label={t(`assistant.builder.target.${source}`, { count: counts[source] })} value={targets[source]} onChange={(event) => setTargets({ ...targets, [source]: event.target.value })}>
                      {candidates(source).map((entry) => <Option key={entry.entry} value={entry.entry}>{entry.entry} · v{entry.version}</Option>)}
                      <Option value={NEW}>{t("assistant.builder.newEntry")}</Option>
                    </ThemedSelect>
                    {targets[source] === NEW && <TextField size="small" label={t("assistant.entries.name")} value={names[source]} onChange={(event) => setNames({ ...names, [source]: event.target.value })} error={invalidName(source)} slotProps={{ htmlInput: { spellCheck: false } }} />}
                    {!invalidName(source) && !known.has(targetName(source)) && known.size > 0 && <Alert severity="warning" sx={{ flex: "1 1 280px" }}>{t("assistant.builder.unknownEntry", { entry: targetName(source) })}</Alert>}
                  </Stack>
                ))}
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
                  <TextField size="small" label={t("assistant.mods.newVersion")} value={version} onChange={(event) => setVersion(event.target.value)} sx={{ width: 160 }} />
                  <Button variant="contained" disabled={working || editing || !version.trim() || SOURCES.some(invalidName) || rows.every((row) => !row.included)} onClick={generate}>{t("assistant.builder.generate")}</Button>
                </Stack>
                <ArchiveProgressBar active={zipping} />
              </>
            )}
          </>
        )}
      </Stack>
    </Box>
  );
}
