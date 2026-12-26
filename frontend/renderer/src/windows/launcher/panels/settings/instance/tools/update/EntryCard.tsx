/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Une entrée du latest dans l'assistant : type, listes (`to_ignore`, à supprimer, à conserver), contenu, hash / archive
 * à partir d'un dossier, et édition libre en YAML (contenu par plateforme / langue / canal…).
 */

import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Checkbox, Chip, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EntryView } from "@shared/types";

import { fail } from "../tool-helpers";
import ThemedSelect, { Option } from "./ThemedSelect";
import ArchiveProgressBar from "./ArchiveProgressBar";
import { ENTRY_TYPES, isServerLink, scalarString, simpleList, suggestLink } from "./entry-helpers";
import { contentSlots, withPlatformSlot } from "./mod-helpers";
import OptionsSection, { useOptionCatalog } from "./OptionsSection";
import SteamVersionPanel from "./SteamVersionPanel";
import { treePath, type UpdateApi } from "./use-update-session";

const mono = { htmlInput: { spellCheck: false, style: { fontFamily: "monospace", fontSize: 12 } } } as const;

export default function EntryCard({ entry, api }: { entry: EntryView; api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy, apply, addExtra } = api;
  const ref = { tier: entry.tier, entry: entry.entry };
  const specs = useOptionCatalog();
  const [link, setLink] = useState("");
  const [withFiles, setWithFiles] = useState(entry.yaml["hash-folder"] !== undefined);
  const [info, setInfo] = useState("");
  const [archiving, setArchiving] = useState(false);
  // hash_url : l'option `zip` (archive de tous les fichiers) est créée en même temps que le manifeste quand elle est demandée
  const [withZip, setWithZip] = useState(entry.yaml.zip !== undefined);
  const [format, setFormat] = useState<"tar.gz" | "zip">("tar.gz");

  // Emplacement visé : `all` (contenu unique) ou une plateforme (table par plateforme de `content` / `hash`)
  const slotsInfo = contentSlots(entry.yaml.content);
  const PLATFORMS = ["win32", "linux", "darwin"];
  const choices = slotsInfo.perPlatform ? [...new Set([...slotsInfo.slots.map((item) => item.key), ...PLATFORMS])] : slotsInfo.slots.length === 0 ? ["all", ...PLATFORMS] : ["all"];
  const [slotKey, setSlotKey] = useState(slotsInfo.perPlatform ? (slotsInfo.slots[0]?.key ?? "win32") : "all");
  const slotValue = slotsInfo.slots.find((item) => item.key === slotKey)?.value;

  const ignoreLines = simpleList(entry.yaml.to_ignore) ?? [];
  const set = (name: string, yaml?: string) => apply([{ op: "set", ...ref, key: name, yaml }]);

  const chosenLink = (kind: "zip" | "manifest"): string => {
    const current = typeof slotValue === "string" ? slotValue : scalarString(entry.yaml.content);
    if (link) return link;
    if (current && isServerLink(current)) {
      if (kind === "zip") return format === "tar.gz" ? current.replace(/\.zip$/i, ".tar.gz") : current.replace(/\.tar\.gz$/i, ".zip");
      return current;
    }
    const base = suggestLink(session.gameId, entry.entry, kind, entry.version);
    const suggested = slotKey === "all" ? base : base.replace(/(\.[a-z.]+)$/, `-${slotKey}$1`);
    return kind === "zip" && format === "tar.gz" ? suggested.replace(/\.zip$/, ".tar.gz") : suggested;
  };

  const useZip = async () => {
    const target = chosenLink("zip");
    if (!isServerLink(target)) return fail(new Error(t("assistant.entries.badLink")));
    setArchiving(true);
    try {
      const zip = await window.electron_API.toolsBuildZip(ignoreLines, format);
      if (!zip) return;
      addExtra({ path: treePath(target), fromFile: zip.file }, t("assistant.entries.zipFile", { entry: entry.entry, count: zip.fileCount }));
      if (await apply([{ op: "set", ...ref, key: "content", yaml: withPlatformSlot(entry.yaml.content, slotKey, target) }, { op: "set", ...ref, key: "hash", yaml: withPlatformSlot(entry.yaml.hash, slotKey, zip.sha256) }]))
        setInfo(t("assistant.entries.zipDone", { count: zip.fileCount, size: (zip.size / 1048576).toFixed(1), hash: zip.sha256.slice(0, 12) }));
    } catch (error) {
      fail(error);
    } finally {
      setArchiving(false);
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
        { op: "set" as const, ...ref, key: "content", yaml: withPlatformSlot(entry.yaml.content, slotKey, target) },
        { op: "set" as const, ...ref, key: "hash", yaml: withPlatformSlot(entry.yaml.hash, slotKey, summary.hash) },
      ];
      if (withZip && entry.type === "hash_url") {
        // Archive du même dossier (option `zip`) : le launcher en extrait les fichiers manquants quand c'est plus rapide que les télécharger un à un
        const link = slotKey === "all" ? suggestLink(session.gameId, entry.entry, "zip", entry.version) : suggestLink(session.gameId, entry.entry, "zip", entry.version).replace(/(\.[a-z.]+)$/, `-${slotKey}$1`);
        const archiveLink = format === "tar.gz" ? link.replace(/\.zip$/, ".tar.gz") : link;
        setArchiving(true);
        try {
          const archive = await window.electron_API.toolsBuildZip(ignoreLines, format, summary.folder);
          if (archive) {
            addExtra({ path: treePath(archiveLink), fromFile: archive.file }, t("assistant.entries.zipFile", { entry: entry.entry, count: archive.fileCount }));
            ops.push({ op: "set" as const, ...ref, key: "zip", yaml: withPlatformSlot(entry.yaml.zip, slotKey, archiveLink) });
          }
        } finally {
          setArchiving(false);
        }
      }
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

  // Contrôlé (l'état de l'entrée change quand on la modifie) : ouverte dès qu'elle est modifiée ou ajoutée
  const [expanded, setExpanded] = useState(entry.state !== "same");
  const unchanged = entry.state === "same";
  useEffect(() => {
    if (!unchanged) setExpanded(true);
  }, [unchanged]);

  return (
    <Accordion disableGutters expanded={expanded} onChange={(_event, value) => setExpanded(value)} variant="outlined" className={`ua-entry ${entry.state === "changed" ? "ua-changed" : entry.state === "added" ? "ua-added" : ""}`}>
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
            <ThemedSelect size="small" sx={{ minWidth: 230 }} label={t("assistant.entries.type")} value={ENTRY_TYPES.includes(entry.type as never) ? entry.type : ""} onChange={(event) => set("type", JSON.stringify(event.target.value))} disabled={busy}>
              {ENTRY_TYPES.map((type) => (
                <Option key={type} value={type}>{type}</Option>
              ))}
            </ThemedSelect>
            <TextField key={`version:${entry.version}`} size="small" label={t("assistant.entries.version")} defaultValue={entry.version} onBlur={(event) => event.target.value.trim() && event.target.value !== entry.version && void set("version", JSON.stringify(event.target.value.trim()))} disabled={busy} sx={{ width: 150 }} />
          </Stack>


          {(entry.type === "steam_library" || entry.type === "depot_steam") && (
            <>
              <SteamVersionPanel entry={entry} api={api} />
            </>
          )}

          {(entry.type === "thunderstore_modpack_url" || entry.type === "nexus_modpack_url") && <Typography variant="caption">{t("assistant.mods.inStep")}</Typography>}
          {entry.type === "curseforge_modpack_url" && <Typography variant="caption">{t("assistant.mods.curseforgeNote")}</Typography>}

          {(entry.type === "zip_url" || entry.type === "hash_url") && (
            <Box className="ua-card">
              <Stack spacing={1}>
                <Typography variant="subtitle2">{t(`assistant.entries.build.${entry.type}`)}</Typography>
                <TextField size="small" label={t("assistant.entries.targetLink")} value={link} placeholder={entry.type === "zip_url" ? chosenLink("zip") : suggestLink(session.gameId, entry.entry, "manifest", entry.version)} onChange={(event) => setLink(event.target.value)} slotProps={mono} />
                {choices.length > 1 && (
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
                    <Typography variant="caption">{t("assistant.mods.platform")}</Typography>
                    {choices.map((item) => (
                      <Button key={item} size="small" variant={slotKey === item ? "contained" : "outlined"} onClick={() => { setSlotKey(item); setLink(""); setInfo(""); }}>{item}</Button>
                    ))}
                  </Stack>
                )}
                {(entry.type === "zip_url" || (entry.type === "hash_url" && withZip)) && (
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography variant="caption">{t("assistant.entries.archiveFormat")}</Typography>
                    {(["tar.gz", "zip"] as const).map((item) => (
                      <Button key={item} size="small" variant={format === item ? "contained" : "outlined"} onClick={() => setFormat(item)}>{item}</Button>
                    ))}
                  </Stack>
                )}
                {entry.type === "hash_url" && <FormControlLabel control={<Checkbox checked={withZip} onChange={(event) => setWithZip(event.target.checked)} />} label={t("assistant.entries.withZip")} />}
                {entry.type === "hash_url" && <FormControlLabel control={<Checkbox checked={withFiles} onChange={(event) => setWithFiles(event.target.checked)} />} label={t("assistant.entries.withFiles")} />}
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
                  {entry.type === "zip_url" ? (
                    <Button variant="contained" size="small" disabled={busy || archiving} onClick={useZip}>{t("assistant.entries.makeZip")}</Button>
                  ) : (
                    <Button variant="contained" size="small" disabled={busy} onClick={useManifest}>{t("assistant.entries.makeManifest")}</Button>
                  )}
                </Stack>
                <ArchiveProgressBar active={archiving} />
                {info && <Typography variant="caption" color="success.main">{info}</Typography>}
              </Stack>
            </Box>
          )}

          <OptionsSection entry={entry} api={api} specs={specs} />

          <Stack direction="row" spacing={1}>
            <Button size="small" disabled={busy} onClick={() => apply([{ op: "comment", ...ref, commented: true }])}>{t("assistant.entries.disable")}</Button>
            <Button size="small" color="error" disabled={busy} onClick={() => { if (window.confirm(t("assistant.entries.confirmRemove", { entry: entry.entry }))) void apply([{ op: "remove", ...ref }]).then(() => enqueueSnackbar(t("assistant.entries.removed", { entry: entry.entry }), { variant: "info" })); }}>{t("assistant.entries.remove")}</Button>
          </Stack>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
