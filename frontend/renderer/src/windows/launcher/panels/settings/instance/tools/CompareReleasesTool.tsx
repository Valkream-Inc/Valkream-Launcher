/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : comparaison de deux latest.yml (alpha / beta / stable, avant / après publication).
 */

import { Box, Button, Stack, Typography } from "@mui/material";
import { useState } from "react";
import type { ReleaseComparison } from "@shared/types";
import { useTranslation } from "react-i18next";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { fail } from "./tool-helpers";

type PickedFile = { name: string; text: string };

export default function CompareReleasesTool() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<[PickedFile | null, PickedFile | null]>([null, null]);
  const [result, setResult] = useState<ReleaseComparison | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (index: 0 | 1) => {
    setBusy(true);
    try {
      const picked = await window.electron_API.toolsOpenTextFile();
      if (!picked) return;
      const next: [PickedFile | null, PickedFile | null] = [...files];
      next[index] = picked;
      setFiles(next);
      setResult(next[0] && next[1] ? await window.electron_API.toolsCompareReleases(next[0], next[1]) : null);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const identical = result && result.added.length + result.removed.length + result.changed.length === 0;

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.compareTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.compareHelp")}</Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            {([0, 1] as const).map((index) => (
              <Button key={index} variant="outlined" disabled={busy} onClick={() => pick(index)}>
                {files[index]?.name ?? t(index === 0 ? "tools.compareFileA" : "tools.compareFileB")}
              </Button>
            ))}
          </Box>
          {result && (
            <Stack spacing={0.5} sx={{ userSelect: "text" }}>
              <Typography variant="body2">
                <b>{result.versionA}</b> → <b>{result.versionB}</b>
              </Typography>
              {identical && <Typography variant="body2">{t("tools.compareIdentical")}</Typography>}
              {result.added.map((key) => (
                <Typography key={`+${key}`} variant="body2" sx={{ color: "success.main" }}>
                  + {key}
                </Typography>
              ))}
              {result.removed.map((key) => (
                <Typography key={`-${key}`} variant="body2" sx={{ color: "error.main" }}>
                  − {key}
                </Typography>
              ))}
              {result.changed.map((change) => (
                <Typography key={change.field} variant="body2" sx={{ wordBreak: "break-all" }}>
                  ~ {change.field} : {change.from} → {change.to}
                </Typography>
              ))}
            </Stack>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}
