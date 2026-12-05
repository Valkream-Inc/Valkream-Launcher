/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Une entrée du latest dans l'assistant : type, listes (`to_ignore`, à supprimer, à conserver), contenu, hash / archive
 * à partir d'un dossier, et édition libre en YAML (contenu par plateforme / langue / canal…).
 */

import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Checkbox, Chip, FormControlLabel, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { EntryView } from "@shared/types";

import { fail } from "../tool-helpers";
import { EDITABLE_KEYS, ENTRY_TYPES, isServerLink, LIST_KEYS, listToYaml, scalarString, simpleList, suggestLink } from "./entry-helpers";
import SteamVersionPanel from "./SteamVersionPanel";
import { treePath, type UpdateApi } from "./use-update-session";

const mono = { htmlInput: { spellCheck: false, style: { fontFamily: "monospace", fontSize: 12 } } } as const;

export default function EntryCard({ entry, api, onOpenSmallTool }: { entry: EntryView; api: UpdateApi; onOpenSmallTool: (tool: string) => void }) {
  const { t } = useTranslation();
  const { session, busy, apply, addExtra } = api;
  const ref = { tier: entry.tier, entry: entry.entry };
  const [key, setKey] = useState<(typeof EDITABLE_KEYS)[number]>("content");
  const [draft, setDraft] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [withFiles, setWithFiles] = useState(false);
  const [info, setInfo] = useState("");

  const ignoreLines = simpleList(entry.yaml.to_ignore) ?? [];
  const set = (name: string, yaml?: string) => apply([{ op: "set", ...ref, key: name, yaml }]);
  const yamlValue = draft ?? entry.yaml[key] ?? "";

  const chosenLink = (kind: "zip" | "manifest"): string => {
    const current = scalarString(entry.yaml.content);
    return link || (current && isServerLink(current) ? current : suggestLink(session.gameId, entry.entry, kind, entry.version));
  };

  const useZip = async () => {
    const target = chosenLink("zip");
    if (!isServerLink(target)) return fail(new Error(t("assistant.entries.badLink")));
    try {
      const zip = await window.electron_API.toolsBuildZip(ignoreLines);
      if (!zip) return;
      addExtra({ path: treePath(target), fromFile: zip.file }, t("assistant.entries.zipFile", { entry: entry.entry, count: zip.fileCount }));
      if (await apply([{ op: "set", ...ref, key: "content", yaml: JSON.stringify(target) }, { op: "set", ...ref, key: "hash", yaml: zip.sha256 }]))
        setInfo(t("assistant.entries.zipDone", { count: zip.fileCount, size: (zip.size / 1048576).toFixed(1), hash: zip.sha256.slice(0, 12) }));
    } catch (error) {
      fail(error);
    }
  };

  const useManifest = async () => {
    const target = chosenLink("manifest");
    if (!isServerLink(target)) return fail(new Error(t("assistant.entries.badLink")));
    try {
      const summary = await window.electron_API.toolsHashFolder(ignoreLines);
      if (!summary) return;
      addExtra({ path: treePath(target), text: JSON.stringify(summary.manifest, null, 2) }, t("assistant.entries.manifestFile", { entry: entry.entry, count: summary.fileCount }));
      const ops = [
        { op: "set" as const, ...ref, key: "content", yaml: JSON.stringify(target) },
        { op: "set" as const, ...ref, key: "hash", yaml: summary.hash },
      ];
      // Jeux commerciaux (Steam) : seul le manifeste est publié, jamais les fichiers
      if (withFiles && entry.type === "hash_url") {
        const folderLink = suggestLink(session.gameId, entry.entry, "files");
        addExtra({ path: treePath(folderLink), fromFolder: summary.folder, ignore: ignoreLines }, t("assistant.entries.filesFolder", { entry: entry.entry }));
        ops.push({ op: "set" as const, ...ref, key: "hash-folder", yaml: JSON.stringify(folderLink) });
      }
      if (await apply(ops)) setInfo(t("assistant.entries.manifestDone", { count: summary.fileCount, hash: summary.hash.slice(0, 12) }));
    } catch (error) {
      fail(error);
    }
  };

  return (
    <Accordion disableGutters defaultExpanded={entry.state !== "same"} variant="outlined">
      <AccordionSummary>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
          <Typography sx={{ fontWeight: 700 }}>{entry.tier} › {entry.entry}</Typography>
          <Chip size="small" label={entry.type || "?"} />
          <Chip size="small" variant="outlined" label={`v${entry.version || "?"}`} />
          {entry.state !== "same" && <Chip size="small" color={entry.state === "added" ? "success" : "warning"} label={t(`assistant.entries.state.${entry.state}`)} />}
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            <TextField select size="small" sx={{ minWidth: 230 }} label={t("assistant.entries.type")} value={ENTRY_TYPES.includes(entry.type as never) ? entry.type : ""} onChange={(event) => set("type", JSON.stringify(event.target.value))} disabled={busy}>
              {ENTRY_TYPES.map((type) => (
                <MenuItem key={type} value={type}>{type}</MenuItem>
              ))}
            </TextField>
            <TextField key={`version:${entry.version}`} size="small" label={t("assistant.entries.version")} defaultValue={entry.version} onBlur={(event) => event.target.value.trim() && event.target.value !== entry.version && void set("version", JSON.stringify(event.target.value.trim()))} disabled={busy} sx={{ width: 150 }} />
          </Stack>

          {LIST_KEYS.map((name) => {
            const lines = simpleList(entry.yaml[name]);
            return (
              <TextField
                key={`${name}:${entry.yaml[name] ?? ""}`}
                size="small"
                multiline
                minRows={1}
                maxRows={6}
                label={t(`assistant.entries.list.${name}`)}
                helperText={lines === null ? t("assistant.entries.listComplex") : t("assistant.entries.listHelp")}
                disabled={lines === null || busy}
                defaultValue={(lines ?? []).join("\n")}
                onBlur={(event) => {
                  const next = listToYaml(event.target.value.split(/\r?\n/));
                  if (next !== (lines && lines.length ? listToYaml(lines) : undefined)) void set(name, next);
                }}
                slotProps={mono}
              />
            );
          })}

          {(entry.type === "steam_library" || entry.type === "depot_steam") && (
            <>
              <SteamVersionPanel entry={entry} api={api} />
              <Button variant="text" size="small" sx={{ alignSelf: "flex-start" }} onClick={() => onOpenSmallTool("depot")}>{t("assistant.entries.steamTool")}</Button>
            </>
          )}

          {(entry.type === "zip_url" || entry.type === "hash_url") && (
            <Box sx={{ p: 1.5, borderRadius: 1, border: "1px dashed", borderColor: "divider" }}>
              <Stack spacing={1}>
                <Typography variant="subtitle2">{t(`assistant.entries.build.${entry.type}`)}</Typography>
                <TextField size="small" label={t("assistant.entries.targetLink")} value={link} placeholder={suggestLink(session.gameId, entry.entry, entry.type === "zip_url" ? "zip" : "manifest", entry.version)} onChange={(event) => setLink(event.target.value)} slotProps={mono} />
                {entry.type === "hash_url" && <FormControlLabel control={<Checkbox checked={withFiles} onChange={(event) => setWithFiles(event.target.checked)} />} label={t("assistant.entries.withFiles")} />}
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
                  {entry.type === "zip_url" ? (
                    <Button variant="contained" size="small" disabled={busy} onClick={useZip}>{t("assistant.entries.makeZip")}</Button>
                  ) : (
                    <Button variant="contained" size="small" disabled={busy} onClick={useManifest}>{t("assistant.entries.makeManifest")}</Button>
                  )}
                </Stack>
                {info && <Typography variant="caption" color="success.main">{info}</Typography>}
              </Stack>
            </Box>
          )}

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>{t("assistant.entries.advanced")}</Typography>
            <Stack spacing={1}>
              <TextField select size="small" sx={{ maxWidth: 260 }} label={t("assistant.entries.option")} value={key} onChange={(event) => { setKey(event.target.value as typeof key); setDraft(null); }}>
                {EDITABLE_KEYS.map((name) => (
                  <MenuItem key={name} value={name}>{name}{entry.yaml[name] !== undefined ? " •" : ""}</MenuItem>
                ))}
              </TextField>
              <TextField multiline minRows={3} maxRows={12} value={yamlValue} onChange={(event) => setDraft(event.target.value)} helperText={t("assistant.entries.yamlHelp")} slotProps={mono} />
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="outlined" disabled={busy || draft === null} onClick={async () => { if (await set(key, yamlValue.trim() ? yamlValue : undefined)) setDraft(null); }}>{t("assistant.entries.applyYaml")}</Button>
                <Button size="small" color="warning" disabled={busy || entry.yaml[key] === undefined} onClick={async () => { if (await set(key)) setDraft(null); }}>{t("assistant.entries.removeOption")}</Button>
              </Stack>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1}>
            <Button size="small" disabled={busy} onClick={() => apply([{ op: "comment", ...ref, commented: true }])}>{t("assistant.entries.disable")}</Button>
            <Button size="small" color="error" disabled={busy} onClick={() => { if (window.confirm(t("assistant.entries.confirmRemove", { entry: entry.entry }))) void apply([{ op: "remove", ...ref }]).then(() => enqueueSnackbar(t("assistant.entries.removed", { entry: entry.entry }), { variant: "info" })); }}>{t("assistant.entries.remove")}</Button>
          </Stack>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
