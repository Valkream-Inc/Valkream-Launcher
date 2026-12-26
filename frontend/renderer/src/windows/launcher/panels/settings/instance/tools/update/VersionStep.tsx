/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Choix anticipé du niveau de version. La montée est appliquée au résumé, après les modifications d'entrées.
 */

import { Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { BumpPart } from "@shared/types";

import type { UpdateApi } from "./use-update-session";

export default function VersionStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, patch } = api;
  const choices: BumpPart[] = ["patch", "minor", "major"];

  return (
    <Stack spacing={1}>
      <Typography variant="body2">{t("assistant.version.current", { version: session.view?.version ?? "?" })}</Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={session.bumpPart}
        onChange={(_event, next: BumpPart | null) => next && patch({ bumpPart: next })}
        aria-label={t("assistant.version.part")}
      >
        {choices.map((part) => (
          <ToggleButton key={part} value={part}>{t(`tools.bump.${part}`)}</ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="caption">{t("assistant.version.applyLater")}</Typography>
    </Stack>
  );
}
