/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Saisie de la clé API Nexus Mods avec son tutoriel : utilisée dans les réglages et dans la popup affichée quand une
 * installation Nexus n'a pas de clé. La clé est vérifiée auprès de Nexus avant d'être enregistrée (elle reste locale).
 */

import { Alert, Box, Button, Link, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ipcErrorMessage } from "../../../../i18n/ipc-error";

const API_PAGE = "https://www.nexusmods.com/settings/api-keys";

interface Props {
  /** Appelé après l'enregistrement d'une clé valide (ou son effacement : `key` vide). */
  onSaved?: (key: string) => void;
  /** Tutoriel déplié d'emblée (popup) ou replié derrière un lien (réglages). */
  tutorial?: boolean;
}

export default function NexusKeyForm({ onSaved, tutorial = false }: Props) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [showHelp, setShowHelp] = useState(tutorial);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void window.electron_API.getSettings("nexusApiKey").then((key) => {
      setSaved(key ?? "");
      setValue(key ?? "");
    });
  }, []);

  const save = async () => {
    const key = value.trim();
    setBusy(true);
    setStatus(null);
    try {
      let text = t("settings.nexusKey.cleared");
      if (key) {
        const info = await window.electron_API.nexusValidateKey(key);
        text = t(info.premium ? "settings.nexusKey.validPremium" : "settings.nexusKey.validFree", { name: info.name });
      }
      await window.electron_API.setSettings("nexusApiKey", key);
      setSaved(key);
      setValue(key);
      setStatus({ ok: true, text });
      onSaved?.(key);
    } catch (error) {
      setStatus({ ok: false, text: ipcErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1.5} sx={{ textAlign: "left", width: "100%" }}>
      <Alert severity={saved ? "success" : "warning"} sx={{ py: 0 }}>
        {saved ? t("settings.nexusKey.stateSet") : t("settings.nexusKey.stateMissing")}
      </Alert>
      <Typography variant="body2">{t("settings.nexusKey.why")}</Typography>
      {showHelp ? (
        <Box component="ol" sx={{ m: 0, pl: 2.5 }}>
          <li><Typography variant="body2">{t("settings.nexusKey.step1")}</Typography></li>
          <li>
            <Typography variant="body2">
              {t("settings.nexusKey.step2")}{" "}
              <Link component="button" type="button" onClick={() => void window.electron_API.openLink(API_PAGE)}>{API_PAGE}</Link>
            </Typography>
          </li>
          <li><Typography variant="body2">{t("settings.nexusKey.step3")}</Typography></li>
          <li><Typography variant="body2">{t("settings.nexusKey.step4")}</Typography></li>
          <li><Typography variant="body2">{t("settings.nexusKey.step5")}</Typography></li>
        </Box>
      ) : (
        <Link component="button" type="button" variant="body2" sx={{ alignSelf: "flex-start" }} onClick={() => setShowHelp(true)}>
          {t("settings.nexusKey.howTo")}
        </Link>
      )}
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <TextField
          size="small"
          type="password"
          autoComplete="off"
          fullWidth
          label={t("settings.nexusKey.label")}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && void save()}
          slotProps={{ htmlInput: { spellCheck: false } }}
        />
        <Button variant="contained" disabled={busy || value.trim() === saved} onClick={() => void save()}>
          {t("settings.nexusKey.save")}
        </Button>
      </Stack>
      {status && <Alert severity={status.ok ? "success" : "error"}>{status.text}</Alert>}
      <Typography variant="caption">{t("settings.nexusKey.privacy")}</Typography>
    </Stack>
  );
}
