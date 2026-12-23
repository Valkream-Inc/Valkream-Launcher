/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Explicit, local opt-in for the operating-system nxm:// handler.
 */

import { Alert, Button, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ipcErrorMessage } from "../../../../../../i18n/ipc-error";

export default function NexusProtocolSetting() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.electron_API
      .getSettings("nexusProtocolEnabled")
      .then(setEnabled)
      .catch((reason) => {
        setError(ipcErrorMessage(reason));
      })
      .finally(() => setLoaded(true));
  }, []);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = !enabled;
      const result = await window.electron_API.nexusSetProtocolHandler(next);
      setEnabled(next && result);
    } catch (reason) {
      setError(ipcErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1} sx={{ width: "100%", textAlign: "left" }}>
      <Typography variant="body2">{t("settings.nexusProtocol.help")}</Typography>
      <Button variant={enabled ? "outlined" : "contained"} disabled={busy || !loaded} onClick={() => void toggle()}>
        {t(enabled ? "settings.nexusProtocol.disable" : "settings.nexusProtocol.enable")}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
      <Alert severity={enabled ? "success" : "info"} sx={{ py: 0 }}>
        {t(enabled ? "settings.nexusProtocol.enabled" : "settings.nexusProtocol.disabled")}
      </Alert>
    </Stack>
  );
}
