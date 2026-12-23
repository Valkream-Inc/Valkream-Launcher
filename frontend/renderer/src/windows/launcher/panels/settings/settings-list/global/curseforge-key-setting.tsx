/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Local CurseForge API key used only for CurseForge modpack installation.
 */

import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import SettingsBox from "../../component/settings-box/settings-box";

export default function CurseForgeKeySetting() {
  const { t } = useTranslation();
  const [saved, setSaved] = useState("");
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<"saved" | "cleared" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void window.electron_API.getSettings("curseforgeApiKey").then((key) => {
      setSaved(key ?? "");
      setValue(key ?? "");
    });
  }, []);

  const save = async () => {
    const key = value.trim();
    setBusy(true);
    try {
      await window.electron_API.setSettings("curseforgeApiKey", key);
      setSaved(key);
      setValue(key);
      setStatus(key ? "saved" : "cleared");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsBox warn={false} layout="column">
      <Stack spacing={1.5} sx={{ textAlign: "left", width: "100%" }}>
        <Typography variant="body2">{t("settings.curseforgeKey.why")}</Typography>
        <Alert severity={saved ? "success" : "warning"} sx={{ py: 0 }}>
          {saved ? t("settings.curseforgeKey.stateSet") : t("settings.curseforgeKey.stateMissing")}
        </Alert>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <TextField
            size="small"
            type="password"
            autoComplete="off"
            fullWidth
            label={t("settings.curseforgeKey.label")}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setStatus(null);
            }}
            onKeyDown={(event) => event.key === "Enter" && void save()}
            slotProps={{ htmlInput: { spellCheck: false } }}
          />
          <Button
            variant="contained"
            disabled={busy || value.trim() === saved}
            onClick={() => void save()}
          >
            {t("settings.curseforgeKey.save")}
          </Button>
        </Stack>
        {status && (
          <Alert severity="success">
            {t(status === "saved" ? "settings.curseforgeKey.saved" : "settings.curseforgeKey.cleared")}
          </Alert>
        )}
        <Typography variant="caption">{t("settings.curseforgeKey.privacy")}</Typography>
      </Stack>
    </SettingsBox>
  );
}
