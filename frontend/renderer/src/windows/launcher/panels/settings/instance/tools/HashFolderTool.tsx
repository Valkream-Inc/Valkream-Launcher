/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : hash d'un dossier (hash du latest.yml + hash.json).
 */

import { Box, Button, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import type { ToolsHashSummary } from "@shared/types";
import { useTranslation } from "react-i18next";
import { formatBytes } from "../../../../../../i18n/format-bytes";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { copy, fail, lines, save, Step, ToolProgress, useToolProgress } from "./tool-helpers";


export default function HashFolderTool() {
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
