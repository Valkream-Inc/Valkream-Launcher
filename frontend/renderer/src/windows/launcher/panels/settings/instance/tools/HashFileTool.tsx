/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : hash d'un fichier (manifeste ou archive).
 */

import { Box, Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import type { ToolsHashFileSummary } from "@shared/types";
import { useTranslation } from "react-i18next";
import { formatBytes } from "../../../../../../i18n/format-bytes";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { listEntries, setEntryHash } from "../../../../../../instances/latest-hash";
import { copy, fail, lines, save } from "./tool-helpers";

/** Hash d'un seul fichier : manifeste (hash du launcher, indépendant de l'indentation) ou archive (sha256). */
export default function HashFileTool() {
  const { t } = useTranslation();
  const [ignoreText, setIgnoreText] = useState("");
  const [result, setResult] = useState<ToolsHashFileSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<{ name: string; text: string } | null>(null);
  const [entry, setEntry] = useState("");

  const entries = target ? listEntries(target.text) : [];

  /** Choisit le latest.yml dans lequel écrire le hash calculé. */
  const pickTarget = async () => {
    try {
      const picked = await window.electron_API.toolsOpenTextFile();
      if (!picked) return;
      setTarget(picked);
      setEntry("");
    } catch (error) {
      fail(error);
    }
  };

  const writeHash = (hash: string) => {
    if (!target || !entry) return;
    const [tier, name] = entry.split("|");
    const next = setEntryHash(target.text, { tier, entry: name }, hash);
    if (!next) return enqueueSnackbar(t("tools.writeHashMissing"), { variant: "error" });
    setTarget({ name: target.name, text: next });
    save(target.name, next);
  };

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
              <Typography variant="body2">{t("tools.writeHashHelp")}</Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                <Button variant="outlined" onClick={pickTarget}>
                  {target?.name ?? t("tools.bumpPick")}
                </Button>
                {entries.length > 0 && (
                  <TextField select size="small" sx={{ minWidth: 220 }} label={t("tools.writeHashEntry")} value={entry} onChange={(event) => setEntry(event.target.value)}>
                    {entries.map((item) => (
                      <MenuItem key={`${item.tier}|${item.entry}`} value={`${item.tier}|${item.entry}`}>
                        {item.tier} › {item.entry}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
                <Button variant="contained" disabled={!entry} onClick={() => writeHash(result.hash)}>
                  {t("tools.writeHash")}
                </Button>
              </Box>
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}

