/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : mises à jour disponibles pour une liste de mods (modpack) Thunderstore / Hexium.
 */

import { Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import type { ModUpdatesResult } from "@shared/types";
import { useTranslation } from "react-i18next";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { copy, fail, Step, ToolProgress, useToolProgress } from "./tool-helpers";

export default function ModUpdatesTool() {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [api, setApi] = useState<"thunderstore" | "hexium">("thunderstore");
  const [key, setKey] = useState("");
  const [result, setResult] = useState<ModUpdatesResult | null>(null);
  const [busy, setBusy] = useState(false);
  const progress = useToolProgress("updates", busy);

  const run = async () => {
    setBusy(true);
    try {
      setResult(await window.electron_API.toolsModUpdates(text, api, key.trim() || undefined));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const outdated = result?.mods.filter((mod) => mod.outdated) ?? [];

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.updatesTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.updatesHelp")}</Typography>
          <Step index={1} label={t("tools.stepSource")} />
          <TextField fullWidth size="small" multiline minRows={4} label={t("tools.depsLabel")} value={text} onChange={(event) => setText(event.target.value)} />
          <Stack direction="row" spacing={1}>
            <TextField select size="small" label={t("tools.api.label")} value={api} onChange={(event) => setApi(event.target.value as "thunderstore" | "hexium")} sx={{ minWidth: 180 }}>
              {(["thunderstore", "hexium"] as const).map((item) => (
                <MenuItem key={item} value={item}>
                  {t(`tools.api.${item}`)}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label={t("tools.keyLabel")} value={key} onChange={(event) => setKey(event.target.value)} sx={{ flex: 1 }} />
          </Stack>
          <Step index={2} label={t("tools.stepRun")} />
          <Button variant="contained" disabled={busy || !text.trim()} onClick={run} sx={{ alignSelf: "flex-start" }}>
            {t("tools.updatesRun")}
          </Button>
          <ToolProgress running={busy} progress={progress} />
          {result && (
            <>
              <Step index={3} label={t("tools.stepResult")} />
              <Stack spacing={0.5} sx={{ userSelect: "text" }}>
                {outdated.length === 0 && <Typography variant="body2">{t("tools.updatesNone")}</Typography>}
                {outdated.map((mod) => (
                  <Typography key={mod.id} variant="body2" sx={{ wordBreak: "break-all" }}>
                    {mod.id} : {mod.current} → <b>{mod.latest}</b>
                  </Typography>
                ))}
                {result.failed.map((item) => (
                  <Typography key={item.id} variant="body2" sx={{ color: "error.main" }}>
                    {item.id} : {item.error}
                  </Typography>
                ))}
              </Stack>
              {outdated.length > 0 && (
                <Button variant="outlined" onClick={() => copy(result.updatedList.join("\n"), t("tools.updatesList"))} sx={{ alignSelf: "flex-start" }}>
                  {t("tools.updatesCopy")}
                </Button>
              )}
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}
