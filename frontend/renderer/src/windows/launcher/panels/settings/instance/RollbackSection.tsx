/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Retour à la version précédente d'une entrée après une mise à jour qui pose problème (rollback local) :
 * liste les mises à jour annulables, puis les entrées remises en arrière (« Mettre à jour quand même »).
 */

import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Channel, InstanceId, RollbackState } from "@shared/types";

import { useAction } from "../../../context/action.context";
import { useGames } from "../../../context/games.context";
import SettingsBox from "../component/settings-box/settings-box";

interface Props {
  id: InstanceId;
  channel: Channel;
  /** Relit le rapport de l'instance après un changement. */
  onChanged: () => void | Promise<void>;
}

export default function RollbackSection({ id, channel, onChanged }: Props) {
  const { t } = useTranslation();
  const { busy, runAction } = useAction();
  const { refreshChannel } = useGames();
  const [state, setState] = useState<RollbackState | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await window.electron_API.getRollbackState(id, channel));
    } catch (error) {
      console.error(error);
      setState(null);
    }
  }, [id, channel]);

  // Rechargé aussi à la fin d'une opération (une mise à jour vient peut-être de créer une sauvegarde)
  useEffect(() => {
    if (!busy) void load();
  }, [load, busy]);

  const apply = (entry: string, action: "rollback" | "unpin") =>
    runAction(async () => {
      try {
        if (action === "rollback") await window.electron_API.rollbackEntry(id, channel, entry);
        else await window.electron_API.unpinEntry(id, channel, entry);
        enqueueSnackbar(t(action === "rollback" ? "rollback.done" : "rollback.unpinned", { entry }), { variant: "success" });
      } catch (error) {
        console.error(error);
        enqueueSnackbar(error instanceof Error ? error.message : t("rollback.failed"), { variant: "error" });
      } finally {
        await load();
        await onChanged();
        void refreshChannel();
      }
    }, `rollback-${action}`);

  if (!state || (state.available.length === 0 && state.pinned.length === 0)) return null;

  return (
    <>
      {state.available.map((info) => (
        <SettingsBox key={`a-${info.entry}`} warn={false} text={t("rollback.text", { entry: info.entry, from: info.fromVersion, to: info.toVersion })}>
          <Button variant="outlined" color="warning" disabled={busy} onClick={() => setConfirm(info.entry)}>
            {t("rollback.button", { version: info.fromVersion })}
          </Button>
        </SettingsBox>
      ))}
      {state.pinned.map((pin) => (
        <SettingsBox key={`p-${pin.entry}`} warn={false} text={t("rollback.pinned", { entry: pin.entry, version: pin.installedVersion, skipped: pin.version })}>
          <Button variant="outlined" disabled={busy} onClick={() => void apply(pin.entry, "unpin")}>
            {t("rollback.unpin")}
          </Button>
        </SettingsBox>
      ))}
      <Dialog open={confirm !== null} onClose={() => setConfirm(null)}>
        <DialogTitle>{t("rollback.confirmTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText component="div">
            <Stack gap={1}>
              <Typography>{t("rollback.confirmText", { entry: confirm ?? "" })}</Typography>
            </Stack>
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>{t("rollback.cancel")}</Button>
          <Button
            color="warning"
            variant="contained"
            onClick={() => {
              const entry = confirm;
              setConfirm(null);
              if (entry) void apply(entry, "rollback");
            }}
          >
            {t("rollback.confirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
