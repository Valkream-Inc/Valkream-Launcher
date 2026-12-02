/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : incrémenter un latest.yml (version, date de build, entrées) avant publication.
 */

import { Box, Button, FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { archiveName, type BumpPart, type BumpResult, bumpLatest } from "../../../../../../instances/bump-latest";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { fail, save, Step } from "./tool-helpers";

export default function BumpLatestTool() {
  const { t } = useTranslation();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [part, setPart] = useState<BumpPart>("patch");
  const [withEntries, setWithEntries] = useState(false);
  const [result, setResult] = useState<BumpResult | null>(null);

  const compute = (source: { name: string; text: string } | null, nextPart: BumpPart, entries: boolean) => {
    setResult(source ? bumpLatest(source.text, nextPart, new Date(), entries) : null);
    if (source && !bumpLatest(source.text, nextPart, new Date(), entries)) enqueueSnackbar(t("tools.bumpInvalid"), { variant: "error" });
  };

  const pick = async () => {
    try {
      const picked = await window.electron_API.toolsOpenTextFile();
      if (!picked) return;
      setFile(picked);
      compute(picked, part, withEntries);
    } catch (error) {
      fail(error);
    }
  };

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.bumpTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.bumpHelp")}</Typography>
          <Step index={1} label={t("tools.stepSource")} />
          <Button variant="outlined" onClick={pick} sx={{ alignSelf: "flex-start" }}>
            {file?.name ?? t("tools.bumpPick")}
          </Button>
          <Step index={2} label={t("tools.bumpPart")} />
          <ToggleButtonGroup
            exclusive
            size="small"
            value={part}
            onChange={(_event, next: BumpPart | null) => {
              if (!next) return;
              setPart(next);
              compute(file, next, withEntries);
            }}
          >
            {(["patch", "minor", "major"] as const).map((item) => (
              <ToggleButton key={item} value={item}>
                {t(`tools.bump.${item}`)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <FormControlLabel
            control={
              <Switch
                checked={withEntries}
                onChange={(event) => {
                  setWithEntries(event.target.checked);
                  compute(file, part, event.target.checked);
                }}
              />
            }
            label={t("tools.bumpEntries")}
          />
          {result && file && (
            <>
              <Step index={3} label={t("tools.stepResult")} />
              <Typography variant="body2" sx={{ userSelect: "text" }}>
                <b>{result.from}</b> → <b>{result.to}</b>
                {result.entries.length > 0 && ` · ${result.entries.join(", ")}`}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button variant="contained" onClick={() => save(file.name, result.text)}>
                  {t("tools.bumpSave")}
                </Button>
                <Button variant="outlined" onClick={() => save(archiveName(file.name, result.from), file.text)}>
                  {t("tools.bumpArchive", { name: archiveName(file.name, result.from) })}
                </Button>
              </Box>
              <Typography variant="caption">{t("tools.bumpArchiveHelp")}</Typography>
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}
