/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : liste de mods Thunderstore pour mods.config.json.
 */

import { Avatar, Box, Button, FormControlLabel, MenuItem, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useState } from "react";
import type { ModsApi, ModsListResult } from "@shared/types";
import { useTranslation } from "react-i18next";
import i18n from "../../../../../../i18n";
import PagedList from "../../component/paged-list/paged-list";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { copy, fail, save, Step, ToolProgress, useToolProgress } from "./tool-helpers";

type ModsSourceMode = "list" | "url" | "file";

export default function ModsListTool() {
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
