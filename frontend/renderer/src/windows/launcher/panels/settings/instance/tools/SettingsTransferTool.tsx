/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : export / import des réglages du launcher (support, changement de PC). La clé API n'est pas exportée.
 */

import { Box, Button, Stack, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { fail } from "./tool-helpers";

export default function SettingsTransferTool() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const exportSettings = () =>
    run(async () => {
      const file = await window.electron_API.toolsSettingsExport();
      if (file) enqueueSnackbar(t("tools.settingsExported", { file }), { variant: "success" });
    });

  const importSettings = () =>
    run(async () => {
      const result = await window.electron_API.toolsSettingsImport();
      if (!result) return;
      enqueueSnackbar(t("tools.settingsImported", { count: result.applied, ignored: result.ignored.length }), { variant: "success" });
      // Les réglages (thème, langue, fond…) sont relus au rechargement de la fenêtre
      setTimeout(() => window.location.reload(), 800);
    });

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.settingsTransferTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.settingsTransferHelp")}</Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" disabled={busy} onClick={exportSettings}>
              {t("tools.settingsExport")}
            </Button>
            <Button variant="outlined" disabled={busy} onClick={importSettings}>
              {t("tools.settingsImport")}
            </Button>
          </Box>
        </Stack>
      </SettingsBox>
    </>
  );
}
