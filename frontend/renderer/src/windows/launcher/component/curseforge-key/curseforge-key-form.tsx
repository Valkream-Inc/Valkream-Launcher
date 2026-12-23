/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Saisie locale de la clé API CurseForge, réutilisée dans les réglages et à l'installation.
 */

import { Alert, Button, Link, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ipcErrorMessage } from "../../../../i18n/ipc-error";

const API_PAGE = "https://console.curseforge.com/";

interface Props {
  onSaved?: (key: string) => void;
}

export default function CurseForgeKeyForm({ onSaved }: Props) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState("");
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<"saved" | "cleared" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.electron_API
      .getSettings("curseforgeApiKey")
      .then((key) => {
        setSaved(key ?? "");
        setValue(key ?? "");
      })
      .catch((reason) => setError(ipcErrorMessage(reason)));
  }, []);

  const save = async () => {
    const key = value.trim();
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await window.electron_API.setSettings("curseforgeApiKey", key);
      setSaved(key);
      setValue(key);
      setStatus(key ? "saved" : "cleared");
      onSaved?.(key);
    } catch (reason) {
      setError(ipcErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1.5} sx={{ textAlign: "left", width: "100%" }}>
      <Typography variant="body2">{t("settings.curseforgeKey.why")}</Typography>
      <Typography variant="body2">
        {t("settings.curseforgeKey.getKey")}{" "}
        <Link
          component="button"
          type="button"
          onClick={() => void window.electron_API.openLink(API_PAGE)}
        >
          {API_PAGE}
        </Link>
      </Typography>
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
      {error && <Alert severity="error">{error}</Alert>}
      <Typography variant="caption">{t("settings.curseforgeKey.privacy")}</Typography>
    </Stack>
  );
}
