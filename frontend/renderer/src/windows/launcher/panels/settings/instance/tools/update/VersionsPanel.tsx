/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Versions publiées d'un jeu : liste des anciennes versions (`<canal>/history/latest.<version>.yml`), place que libère
 * chacune (ce qu'elle est seule à utiliser) et suppression en un clic. La version en ligne ne peut pas être supprimée.
 */

import { Alert, Button, Checkbox, Chip, FormControlLabel, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PublishedVersionsReport } from "@shared/types";

import { fail } from "../tool-helpers";
import type { UpdateApi } from "./use-update-session";

const mb = (bytes: number): string => (bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(2)} Go` : `${(bytes / 1048576).toFixed(1)} Mo`);

export default function VersionsPanel({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const gameId = api.session.gameId;
  const [report, setReport] = useState<PublishedVersionsReport | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [orphans, setOrphans] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  const scan = async () => {
    setWorking(true);
    try {
      const result = await window.electron_API.toolsVersionsScan(gameId);
      if (result) {
        setReport(result);
        setSelected([]);
        setOrphans(false);
        setConfirming(false);
        setMessage("");
      }
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const freed = (report?.versions ?? []).filter((item) => selected.includes(item.file)).reduce((sum, item) => sum + item.size, 0) + (orphans ? (report?.orphans.size ?? 0) : 0);

  const remove = async () => {
    if (!report) return;
    setWorking(true);
    try {
      const result = await window.electron_API.toolsVersionsDelete(report.directory, gameId, selected, orphans);
      setMessage(t("assistant.versions.deleted", { count: result.deleted, size: mb(result.freed) }));
      await scan().catch(() => undefined);
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
      setConfirming(false);
    }
  };

  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      <Typography variant="subtitle2">{t("assistant.versions.title")}</Typography>
      <Typography variant="caption">{t("assistant.versions.help")}</Typography>
      <Stack direction="row" spacing={1}>
        <Button size="small" variant="outlined" disabled={working} onClick={scan}>{report ? t("assistant.versions.rescan") : t("assistant.versions.scan")}</Button>
      </Stack>
      {message && <Alert severity="success">{message}</Alert>}
      {report && (
        <Stack spacing={0.5}>
          {report.versions.length === 0 && <Typography variant="body2">{t("assistant.versions.none")}</Typography>}
          {report.versions.map((item) => (
            <Stack key={item.file} direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <FormControlLabel
                sx={{ minWidth: 240, m: 0 }}
                control={<Checkbox size="small" disabled={item.current} checked={selected.includes(item.file)} onChange={(event) => { setConfirming(false); setSelected(event.target.checked ? [...selected, item.file] : selected.filter((file) => file !== item.file)); }} />}
                label={`${item.version} — ${new Date(item.date).toLocaleDateString()}`}
              />
              {item.current ? <Chip size="small" color="success" label={t("assistant.versions.current")} /> : <Typography variant="caption">{item.size > 0 ? t("assistant.versions.frees", { size: mb(item.size) }) : t("assistant.versions.freesNothing")}</Typography>}
              <Typography variant="caption" sx={{ opacity: 0.7 }}>{item.file}</Typography>
            </Stack>
          ))}
          {report.orphans.files.length > 0 && (
            <FormControlLabel
              sx={{ m: 0 }}
              control={<Checkbox size="small" checked={orphans} onChange={(event) => { setConfirming(false); setOrphans(event.target.checked); }} />}
              label={t("assistant.versions.orphans", { count: report.orphans.files.length, size: mb(report.orphans.size) })}
            />
          )}
          {(selected.length > 0 || orphans) && (
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              {confirming ? (
                <>
                  <Button size="small" color="error" variant="contained" disabled={working} onClick={remove}>{t("assistant.versions.confirm", { size: mb(freed) })}</Button>
                  <Button size="small" onClick={() => setConfirming(false)}>{t("assistant.versions.cancel")}</Button>
                </>
              ) : (
                <Button size="small" color="warning" variant="outlined" onClick={() => setConfirming(true)}>{t("assistant.versions.delete", { count: selected.length + (orphans ? 1 : 0) })}</Button>
              )}
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  );
}
