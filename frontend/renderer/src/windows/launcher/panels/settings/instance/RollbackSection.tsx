/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Retour à la version précédente d'une entrée après une mise à jour qui pose problème (rollback local) :
 * liste les mises à jour annulables, puis les entrées remises en arrière (« Mettre à jour quand même »).
 * Admin : installer une entrée dans la version d'une ancienne version archivée (même mécanisme : l'entrée est ensuite épinglée).
 */

import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Channel, InstanceId, OldVersionInfo, RollbackState } from "@shared/types";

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
  const [oldVersion, setOldVersion] = useState("");
  const [oldEntries, setOldEntries] = useState<OldVersionInfo[] | null>(null);
  const [oldConfirm, setOldConfirm] = useState<OldVersionInfo | null>(null);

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

  const searchOld = () =>
    runAction(async () => {
      try {
        setOldEntries(await window.electron_API.getOldVersion(id, channel, oldVersion.trim()));
      } catch (error) {
        setOldEntries(null);
        enqueueSnackbar(error instanceof Error ? error.message : t("rollback.failed"), { variant: "error" });
      }
    }, "old-version-search");

  const installOld = (info: OldVersionInfo) =>
    runAction(async () => {
      try {
        await window.electron_API.installOldVersion(id, channel, oldVersion.trim(), info.entry);
        enqueueSnackbar(t("rollback.old.done", { entry: info.entry, version: info.version }), { variant: "success" });
      } catch (error) {
        enqueueSnackbar(error instanceof Error ? error.message : t("rollback.failed"), { variant: "error" });
      } finally {
        await load();
        await onChanged();
        void refreshChannel();
      }
    }, "old-version-install");

  const hasRollback = state !== null && (state.available.length > 0 || state.pinned.length > 0);

  return (
    <>
      <SettingsBox warn={false} layout="column" text={t("rollback.old.text")}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", width: "100%" }}>
          <TextField size="small" label={t("rollback.old.version")} value={oldVersion} onChange={(event) => { setOldVersion(event.target.value); setOldEntries(null); }} slotProps={{ htmlInput: { spellCheck: false } }} />
          <Button variant="outlined" disabled={busy || !oldVersion.trim()} onClick={() => void searchOld()}>{t("rollback.old.search")}</Button>
        </Stack>
        {oldEntries?.map((info) => (
          <Stack key={info.entry} direction="row" spacing={1} sx={{ alignItems: "center", width: "100%" }}>
            <Typography variant="body2" sx={{ flex: 1 }}>{t("rollback.old.row", { entry: info.entry, version: info.version, installed: info.installedVersion ?? "—", current: info.currentVersion ?? "—" })}</Typography>
            <Button size="small" variant="outlined" color="warning" disabled={busy || info.installedVersion === info.version} onClick={() => setOldConfirm(info)}>{t("rollback.old.install")}</Button>
          </Stack>
        ))}
      </SettingsBox>
      <Dialog open={oldConfirm !== null} onClose={() => setOldConfirm(null)}>
        <DialogTitle>{t("rollback.old.confirmTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t("rollback.old.confirmText", { entry: oldConfirm?.entry ?? "", version: oldConfirm?.version ?? "", current: oldConfirm?.currentVersion ?? "—" })}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOldConfirm(null)}>{t("rollback.cancel")}</Button>
          <Button color="warning" variant="contained" onClick={() => { const info = oldConfirm; setOldConfirm(null); if (info) void installOld(info); }}>{t("rollback.old.install")}</Button>
        </DialogActions>
      </Dialog>
      {hasRollback && state && (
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
          <DialogContentText>{t("rollback.confirmText", { entry: confirm ?? "" })}</DialogContentText>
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
      )}
    </>
  );
}
