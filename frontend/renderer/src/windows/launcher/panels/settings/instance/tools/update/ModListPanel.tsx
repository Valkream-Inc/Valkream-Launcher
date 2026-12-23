/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Liste de mods d'une entrée modpack : lecture, import, ajout/retrait, choix de version, comparaison API et génération
 * de la liste de l'onglet Mods. Les fichiers JSON liés sont copiés sous une nouvelle version avant publication.
 */

import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, IconButton, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EntryView } from "@shared/types";

import { fail } from "../tool-helpers";
import { fileSlug, isServerLink, scalarString } from "./entry-helpers";
import { mergeModsList } from "./linked-json";
import { diffMods } from "./prechangelog";
import { contentSlots, dependenciesOf, modId, nextEntryVersion, parseModInput, withContentSlots, withDependencyList } from "./mod-helpers";
import { curseForgeRowsFromText, curseForgeRowsFromValue, withCurseForgeFiles } from "./curseforge-mod-list";
import { nextContentLink } from "./steam-version";
import { treePath, type UpdateApi } from "./use-update-session";

interface Row {
  id: string;
  version: string;
  latest?: string;
  added?: boolean;
}

const toRows = (lines: readonly string[]): Row[] => lines.map((line) => ({ id: modId(line.trim()), version: line.trim().slice(modId(line.trim()).length + 1) }));
const toLines = (rows: readonly Row[]): string[] => rows.map((row) => (row.version ? `${row.id}-${row.version}` : row.id));

export default function ModListPanel({ entry, api }: { entry: EntryView; api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy: editing, apply, addExtra } = api;
  // `content` simple, ou table par plateforme : une liste de mods par emplacement (plateforme)
  const slotsInfo = contentSlots(entry.yaml.content);
  const [slotKey, setSlotKey] = useState(slotsInfo.slots[0]?.key ?? "all");
  const slot = slotsInfo.slots.find((item) => item.key === slotKey) ?? slotsInfo.slots[0];
  const link = typeof slot?.value === "string" ? slot.value : null;
  const inline = Array.isArray(slot?.value) ? slot.value.map(String) : null;
  const curseforge = entry.type === "curseforge_modpack_url";
  const inlineManifest = curseforge && typeof slot?.value === "object" && slot.value !== null && !Array.isArray(slot.value) && Array.isArray((slot.value as { files?: unknown }).files);
  const hasInline = inline !== null || inlineManifest;
  const [alsoKeys, setAlsoKeys] = useState<string[]>([]);
  const key = scalarString(entry.yaml.key) ?? "dependencies";
  const hexium = (scalarString(entry.yaml["api-url"]) ?? "").includes("hexium");
  const apiName = hexium ? "hexium" : "thunderstore";
  const apiLabel = curseforge ? "CurseForge" : hexium ? "Hexium" : "Thunderstore";
  // Nexus : lignes jeu-modId-fileId ; CurseForge : lignes projectId-fileId.
  const nexus = entry.type === "nexus_modpack_url";
  // Lien externe (page de modpack Thunderstore / Hexium) : lecture seule, mais on liste les mods, leurs mises à jour et on génère l'onglet Mods
  const external = !curseforge && inline === null && link !== null && /^https:\/\//i.test(link);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [template, setTemplate] = useState<string | null>(null);
  const [version, setVersion] = useState(() => nextEntryVersion(entry.version));
  const [input, setInput] = useState("");
  const [working, setWorking] = useState(false);
  const [open, setOpen] = useState(false);
  const [baseline, setBaseline] = useState<string[]>([]);
  const [origin, setOrigin] = useState<Row[]>([]);
  const [community, setCommunity] = useState(() => (session.gameId.split("-")[0] ?? "").toLowerCase());
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [hasOverrides, setHasOverrides] = useState(false);

  // Publie les changements de mods (pour le pré-changelog de l'étape Notes)
  const diffKey = `${entry.tier}|${entry.entry}|${slot?.key ?? "all"}`;
  const setModDiff = api.setModDiff;
  useEffect(() => {
    setModDiff(diffKey, rows && !external ? diffMods(origin, rows) : null);
  }, [rows, origin, diffKey, setModDiff, external]);

  const supported = (link !== null && (isServerLink(link) || curseforge)) || hasInline || external;
  const where = hasInline ? t("assistant.mods.whereInline") : link && isServerLink(link) ? t("assistant.mods.whereFile", { link }) : t("assistant.mods.whereExternal", { link: link ?? "" });

  const load = async (fresh = false) => {
    setWorking(true);
    try {
      if (hasInline) {
        const loaded = curseforge
          ? curseForgeRowsFromValue(inlineManifest ? slot?.value : inline)
          : toRows(inline ?? []);
        if (!loaded) throw new Error(t("assistant.mods.curseforgeInvalidList"));
        const rows = loaded.map((row) => ({ id: row.id, version: row.version }));
        setTemplate(inlineManifest ? JSON.stringify(slot?.value) : null);
        setHasOverrides(false);
        setRows(rows);
        setBaseline(rows.map((row) => row.id));
        setOrigin(rows);
      } else if (external) {
        // Page externe : ses dépendances forment la liste, comparées d'emblée aux dernières versions publiées
        const result = await window.electron_API.toolsModUpdates(link!, apiName, key);
        const loaded: Row[] = result.mods.map((mod) => ({ id: mod.id, version: mod.current, latest: mod.latest }));
        setTemplate(null);
        setRows(loaded);
        setBaseline(loaded.map((row) => row.id));
        setOrigin(loaded.map(({ id, version }) => ({ id, version })));
        if (result.failed.length > 0) fail(new Error(result.failed.map((item) => `${item.id} : ${item.error}`).join("\n")));
      } else if (curseforge && link !== null) {
        const staged = (session.extra[treePath(link)] as { text?: string } | undefined)?.text;
        const source = staged && !/\.zip(?:$|[?#])/i.test(link)
          ? { text: staged, hasOverrides: false }
          : await window.electron_API.toolsReadCurseForgeSource(link);
        const parsed = curseForgeRowsFromText(source.text);
        if (!parsed) throw new Error(t("assistant.mods.curseforgeInvalidList"));
        const rows = parsed.map((row) => ({ id: row.id, version: row.version }));
        setTemplate(source.text);
        setHasOverrides(source.hasOverrides);
        setRows(rows);
        setBaseline(rows.map((row) => row.id));
        setOrigin(rows);
      } else {
        // Une copie déjà préparée dans cette session prime sur la version en ligne
        const text = (fresh ? undefined : (session.extra[treePath(link!)] as { text?: string } | undefined)?.text) ?? (await window.electron_API.toolsFetchText(link!));
        setTemplate(text);
        const loaded = curseforge ? curseForgeRowsFromText(text) : toRows(dependenciesOf(text, key));
        if (!loaded) throw new Error(t("assistant.mods.curseforgeInvalidList"));
        const rows = loaded.map((row) => ({ id: row.id, version: row.version }));
        setHasOverrides(false);
        setRows(rows);
        setBaseline(rows.map((row) => row.id));
        setOrigin(rows);
      }
      setSelected({});
      setOpen(true);
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const patchRow = (index: number, change: Partial<Row>) => setRows((current) => current?.map((row, position) => (position === index ? { ...row, ...change } : row)) ?? current);

  const check = async () => {
    if (!rows) return;
    setWorking(true);
    try {
      const result = await window.electron_API.toolsModUpdates(toLines(rows).join("\n"), curseforge ? "curseforge" : nexus ? "nexus" : apiName);
      const latest = new Map(result.mods.map((mod) => [mod.id, mod.latest]));
      setRows(rows.map((row) => ({ ...row, latest: latest.get(row.id) })));
      if (result.failed.length > 0) fail(new Error(result.failed.map((item) => `${item.id} : ${item.error}`).join("\n")));
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const add = async () => {
    if (curseforge) {
      const parsed = curseForgeRowsFromText(input);
      if (!parsed?.length || !rows) return;
      const duplicate = parsed.find((item) => rows.some((row) => row.id === item.id));
      if (duplicate) {
        fail(new Error(t("assistant.mods.already", { id: duplicate.id })));
        return;
      }
      setRows([...rows, ...parsed.map((item) => ({ ...item, added: true }))]);
      setInput("");
      return;
    }

    // Nexus : une page de mod (nexusmods.com/<jeu>/mods/<id>) suffit, le fichier principal actuel est choisi via l'API
    const page = nexus ? /nexusmods\.com\/([a-z0-9_]+)\/mods\/(\d+)/i.exec(input) : null;
    const parsed = page ? { id: `${page[1].toLowerCase()}-${page[2]}`, version: undefined as string | undefined } : parseModInput(input);
    if (!parsed || !rows) return;
    if (rows.some((row) => row.id === parsed.id)) {
      fail(new Error(t("assistant.mods.already", { id: parsed.id })));
      return;
    }
    if (nexus && !parsed.version && !page) {
      fail(new Error(t("assistant.mods.nexusNeedsFile")));
      return;
    }
    setWorking(true);
    try {
      let found = parsed.version;
      if (!found && nexus) {
        const result = await window.electron_API.toolsModUpdates(`${parsed.id}-0`, "nexus");
        found = result.mods[0]?.latest;
        if (!found) throw new Error(result.failed[0]?.error ?? t("assistant.mods.notFound", { id: parsed.id }));
      } else if (!found) {
        const [verdict] = await window.electron_API.toolsClassifyMods([parsed.id]);
        found = (hexium ? verdict.hexium ?? verdict.thunderstore : verdict.thunderstore ?? verdict.hexium) ?? undefined;
        if (!found) throw new Error(t("assistant.mods.notFound", { id: parsed.id }));
      }
      setRows([...rows, { id: parsed.id, version: found, added: true }]);
      setInput("");
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const importFile = async () => {
    setWorking(true);
    try {
      const file = await window.electron_API.toolsOpenModListFile();
      if (!file) return;
      if (curseforge) {
        const parsed = curseForgeRowsFromText(file.text);
        if (!parsed) throw new Error(t("assistant.mods.curseforgeInvalidList"));
        setRows(parsed.map((row) => ({ ...row, added: true })));
        setTemplate(file.text);
        setHasOverrides(file.hasOverrides === true);
      }
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const original = inline
    ? toLines(toRows(inline))
    : inlineManifest
    ? toLines(curseForgeRowsFromValue(slot?.value) ?? [])
    : template
    ? curseforge
      ? toLines(curseForgeRowsFromText(template) ?? [])
      : dependenciesOf(template, key)
    : [];
  const dirty = !external && rows !== null && JSON.stringify(toLines(rows)) !== JSON.stringify(original);
  const outdated = rows?.filter((row) => row.latest && row.latest !== row.version) ?? [];

  // Liste de l'onglet Mods (mods.json du serveur) : les mods de cette entrée sont ajoutés / mis à jour, ceux retirés de l'entrée sont
  // enlevés, tous les autres (autres sources, mods ajoutés à la main) restent intacts.
  const modsFile = session.mods;
  const generate = async () => {
    if (!rows || !modsFile) return;
    setWorking(true);
    try {
      const generated = await window.electron_API.toolsModsList(toLines(rows).join("\n"), curseforge ? "curseforge" : nexus ? "nexus" : apiName, undefined, undefined, community.trim() || undefined);
      const current = rows.map((row) => row.id);
      const merged = mergeModsList(modsFile.text, generated.mods as unknown as Record<string, unknown>[], baseline.filter((id) => !current.includes(id)));
      if (merged === null) throw new Error(t("assistant.mods.listInvalid"));
      api.setLinkedText("mods", merged);
      setBaseline(current);
      enqueueSnackbar(t("assistant.mods.listDone", { count: generated.mods.length }), { variant: "success" });
      if (generated.failed.length > 0) fail(new Error(generated.failed.map((item) => `${item.id} : ${item.error}`).join("\n")));
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const chosen = outdated.filter((row) => selected[row.id]);
  const updateChosen = () => {
    setRows((current) => current?.map((row) => (selected[row.id] && row.latest ? { ...row, version: row.latest } : row)) ?? current);
    setSelected({});
  };

  const save = async () => {
    if (!rows) return;
    if (curseforge && hasOverrides) {
      fail(new Error(t("assistant.mods.curseforgeOverrides")));
      return;
    }
    const ref = { tier: entry.tier, entry: entry.entry };
    const lines = toLines(rows);
    const next = version.trim() || entry.version;
    const ops: Parameters<typeof apply>[0] = [{ op: "set", ...ref, key: "version", yaml: JSON.stringify(next) }];
    const targets = [slot?.key ?? "all", ...alsoKeys.filter((item) => item !== slot?.key)];
    const assign: Record<string, unknown> = {};
    if (inline) {
      for (const target of targets) assign[target] = lines;
      ops.push({ op: "set", ...ref, key: "content", yaml: withContentSlots(entry.yaml.content, assign) });
    } else if (inlineManifest) {
      const json = withCurseForgeFiles(template, rows, next, entry.entry);
      if (!json) {
        fail(new Error(t("assistant.mods.badJson")));
        return;
      }
      const manifest: unknown = JSON.parse(json);
      for (const target of targets) assign[target] = manifest;
      ops.push({ op: "set", ...ref, key: "content", yaml: withContentSlots(entry.yaml.content, assign) });
    } else {
      const json = curseforge
        ? withCurseForgeFiles(template, rows, next, entry.entry)
        : withDependencyList(template, key, lines, next, entry.entry);
      if (!json) {
        fail(new Error(t("assistant.mods.badJson")));
        return;
      }
      const target = curseforge && link !== null && !isServerLink(link)
        ? `/games/${session.gameId}/latest/${fileSlug(entry.entry)}-${fileSlug(next)}.curseforge.json`
        : nextContentLink(link!, entry.version, next, { gameId: session.gameId, entry: entry.entry, platform: slot?.key ?? "all" });
      addExtra({ path: treePath(target), text: json }, t("assistant.mods.file", { entry: entry.entry, count: lines.length }));
      for (const item of targets) assign[item] = target;
      ops.push({ op: "set", ...ref, key: "content", yaml: withContentSlots(entry.yaml.content, assign) });
    }
    if (await apply(ops)) {
      enqueueSnackbar(t("assistant.mods.done", { count: lines.length }), { variant: "success" });
      setRows(null);
      setTemplate(null);
      setAlsoKeys([]);
    }
  };

  return (
    <Box className="ua-card">
      <Stack spacing={1.25}>
        <Typography variant="subtitle2">{t("assistant.mods.title")}</Typography>
        <Typography variant="caption" sx={{ wordBreak: "break-all" }}>{where} · {nexus ? "Nexus Mods" : t("assistant.mods.api", { api: apiLabel })}</Typography>
        {external && <Alert severity="info">{t("assistant.mods.externalNote")}</Alert>}
        {curseforge && hasOverrides && <Alert severity="warning">{t("assistant.mods.curseforgeOverrides")}</Alert>}
        {slotsInfo.perPlatform && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
            <Typography variant="caption">{t("assistant.mods.platform")}</Typography>
            {slotsInfo.slots.map((item) => (
              <Button key={item.key} size="small" variant={item.key === slot?.key ? "contained" : "outlined"} onClick={() => { setSlotKey(item.key); setRows(null); setTemplate(null); setAlsoKeys([]); }}>{item.key}</Button>
            ))}
          </Stack>
        )}
        {!supported && <Alert severity="info">{t("assistant.mods.unsupported")}</Alert>}
        {supported && !rows && (
          <Box>
            <Button variant="contained" size="small" disabled={working} onClick={() => load()}>{working ? t("assistant.working") : t("assistant.mods.load")}</Button>
          </Box>
        )}
        {rows && (
          <>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
              <Chip size="small" label={t("assistant.mods.count", { count: rows.length })} />
              {outdated.length > 0 && <Chip size="small" color="warning" label={t("assistant.mods.outdated", { count: outdated.length })} />}
              {<Button size="small" disabled={working} onClick={check}>{t("assistant.mods.check")}</Button>}
              {outdated.length > 0 && <Button size="small" onClick={() => setRows(rows.map((row) => (row.latest ? { ...row, version: row.latest } : row)))}>{t("assistant.mods.updateAll")}</Button>}
              <Button size="small" disabled={working} onClick={() => load(true)}>{t("assistant.mods.reload")}</Button>
              {outdated.length > 0 && <Button size="small" onClick={() => setSelected(Object.fromEntries(outdated.map((row) => [row.id, true])))}>{t("assistant.mods.selectOutdated")}</Button>}
              {chosen.length > 0 && <Button size="small" variant="contained" onClick={updateChosen}>{t("assistant.mods.updateChosen", { count: chosen.length })}</Button>}
              <Button size="small" onClick={() => setOpen(!open)}>{open ? t("assistant.mods.hide") : t("assistant.mods.show")}</Button>
            </Stack>
            {open && (
              <Stack spacing={0.75} sx={{ maxHeight: 360, overflowY: "auto", pr: 0.5 }}>
                {rows.map((row, index) => (
                  <Stack key={row.id} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Checkbox size="small" sx={{ p: 0.5 }} checked={selected[row.id] === true} disabled={!(row.latest && row.latest !== row.version)} onChange={(event) => setSelected({ ...selected, [row.id]: event.target.checked })} />
                    <Typography variant="body2" sx={{ flex: 1, wordBreak: "break-all", color: row.added ? "success.main" : undefined }}>{row.id}</Typography>
                    <TextField key={`${row.id}:${row.version}`} size="small" defaultValue={row.version} onBlur={(event) => event.target.value.trim() !== row.version && patchRow(index, { version: event.target.value.trim() })} sx={{ width: 110 }} slotProps={{ htmlInput: { spellCheck: false } }} />
                    {row.latest && row.latest !== row.version ? <Button size="small" onClick={() => patchRow(index, { version: row.latest })}>→ {row.latest}</Button> : <Box sx={{ width: 0 }} />}
                    <IconButton size="small" aria-label={t("assistant.options.remove")} onClick={() => setRows(rows.filter((_row, position) => position !== index))} sx={{ color: "inherit" }}>✕</IconButton>
                  </Stack>
                ))}
              </Stack>
            )}
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", flexWrap: "wrap", rowGap: 1 }}>
              <TextField size="small" multiline={curseforge} minRows={curseforge ? 2 : undefined} label={t("assistant.mods.addLabel")} value={input} onChange={(event) => setInput(event.target.value)} helperText={curseforge ? t("assistant.mods.curseforgeAddHelp") : t("assistant.mods.addHelp")} sx={{ flex: 1, minWidth: 260 }} slotProps={{ htmlInput: { spellCheck: false } }} />
              {curseforge && <Button variant="outlined" size="small" sx={{ mt: 0.5 }} disabled={working} onClick={importFile}>{t("assistant.mods.importFile")}</Button>}
              <Button variant="outlined" size="small" sx={{ mt: 0.5 }} disabled={working || (curseforge ? !curseForgeRowsFromText(input)?.length : !(parseModInput(input) || (nexus && /nexusmods\.com\/[a-z0-9_]+\/mods\/\d+/i.test(input))))} onClick={add}>{t("assistant.entries.add")}</Button>
            </Stack>
            {nexus && <Typography variant="caption">{t("assistant.mods.nexusHelp")}</Typography>}
            {modsFile ? (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
                {!nexus && <TextField size="small" label={t("assistant.mods.community")} value={community} onChange={(event) => setCommunity(event.target.value)} sx={{ width: 150 }} slotProps={{ htmlInput: { spellCheck: false } }} />}
                <Button variant="outlined" size="small" disabled={working} onClick={generate}>{t("assistant.mods.refresh")}</Button>
                <Typography variant="caption" sx={{ wordBreak: "break-all" }}>{t("assistant.mods.listHelp", { link: modsFile.link ?? t("assistant.mods.inlineIndex") })}</Typography>
              </Stack>
            ) : (
              <Typography variant="caption">{t("assistant.mods.listUnavailable")}</Typography>
            )}
            {dirty && slotsInfo.perPlatform && (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="caption">{t("assistant.mods.alsoApply")}</Typography>
                {slotsInfo.slots.filter((item) => item.key !== slot?.key).map((item) => (
                  <FormControlLabel key={item.key} label={item.key} control={<Checkbox size="small" checked={alsoKeys.includes(item.key)} onChange={(event) => setAlsoKeys(event.target.checked ? [...alsoKeys, item.key] : alsoKeys.filter((other) => other !== item.key))} />} />
                ))}
              </Stack>
            )}
            {dirty && (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
                <TextField size="small" label={t("assistant.mods.newVersion")} value={version} onChange={(event) => setVersion(event.target.value)} sx={{ width: 160 }} />
                <Button variant="contained" size="small" disabled={editing || !version.trim()} onClick={save}>{t("assistant.mods.apply")}</Button>
              </Stack>
            )}
          </>
        )}
      </Stack>
    </Box>
  );
}
