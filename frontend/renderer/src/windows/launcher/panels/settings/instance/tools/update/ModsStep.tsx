/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Étape « Mods » : pour chaque entrée modpack, recherche des mises à jour avec choix des versions (écrit dans le latest ou dans
 * un JSON copié), génération de la liste de l'onglet Mods ; puis l'éditeur de cette liste.
 */

import { Alert, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import ModListPanel from "./ModListPanel";
import ModpackBuilder from "./ModpackBuilder";
import ModsListBlock from "./ModsListBlock";
import type { UpdateApi } from "./use-update-session";

export default function ModsStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const entries = api.session.view?.entries.filter((entry) => entry.type === "thunderstore_modpack_url" || entry.type === "nexus_modpack_url" || entry.type === "curseforge_modpack_url") ?? [];
  return (
    <Stack spacing={2}>
      <Typography variant="body2">{t("assistant.mods.stepIntro")}</Typography>
      {entries.length === 0 && <Alert severity="info">{t("assistant.mods.noModpack")}</Alert>}
      {entries.map((entry) => (
        <Stack key={`${entry.tier}|${entry.entry}`} spacing={1} className="ua-card">
          <Typography variant="subtitle2">{entry.tier} › {entry.entry}</Typography>
          <ModListPanel entry={entry} api={api} />
        </Stack>
      ))}
      <ModpackBuilder api={api} />
      <ModsListBlock api={api} />
    </Stack>
  );
}
