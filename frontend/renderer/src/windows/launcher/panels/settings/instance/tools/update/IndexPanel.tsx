/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Index du jeu (source « en ligne ») : ajout d'un canal, et déclinaison par canal d'une valeur écrite dans l'index
 * (notes, mods, événement…) pour avoir un contenu propre à chaque canal. Écrit dans l'index, enregistré avec le reste.
 */

import { Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { addChannel, isChannelTable, splitByChannel } from "./index-edit";
import type { LinkedKey, UpdateApi } from "./use-update-session";

const CHANNELS = ["stable", "beta", "alpha", "old"] as const;
const KEYS: readonly LinkedKey[] = ["changelog", "mods", "event", "maintenance", "contributors"];

export default function IndexPanel({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session } = api;
  const index = session.index;
  const [channel, setChannel] = useState("");
  if (!index) return null;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(index.text) as Record<string, unknown>;
  } catch {
    return null;
  }
  const declared = Object.keys((parsed.channels as Record<string, unknown> | undefined) ?? {});
  const free = CHANNELS.filter((item) => !declared.includes(item));
  // Valeurs écrites dans l'index (pas des liens) qui ne sont pas déjà déclinées par canal
  const splittable = KEYS.filter((key) => parsed[key] !== undefined && typeof parsed[key] !== "string" && !isChannelTable(parsed[key]));

  return (
    <Stack spacing={1} className="ua-card">
      <Typography variant="subtitle2">{t("assistant.index.title")}</Typography>
      <Typography variant="caption">{t("assistant.index.help", { channels: declared.join(", ") })}</Typography>
      {free.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
          <TextField select size="small" sx={{ minWidth: 140 }} label={t("assistant.index.newChannel")} value={channel} onChange={(event) => setChannel(event.target.value)}>
            {free.map((item) => (
              <MenuItem key={item} value={item}>{item}</MenuItem>
            ))}
          </TextField>
          <Button
            size="small"
            variant="outlined"
            disabled={!channel}
            onClick={() => {
              const next = addChannel(index.text, channel, `/games/${session.gameId}/latest.${channel}.yml`);
              if (next !== null) api.setIndexText(next);
              setChannel("");
            }}
          >
            {t("assistant.index.addChannel")}
          </Button>
        </Stack>
      )}
      {splittable.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
          {splittable.map((key) => (
            <Button
              key={key}
              size="small"
              variant="outlined"
              onClick={() => {
                const next = splitByChannel(index.text, key, session.channel);
                if (next !== null) api.setIndexText(next);
              }}
            >
              {t("assistant.index.split", { key, channel: session.channel })}
            </Button>
          ))}
        </Stack>
      )}
      {splittable.length > 0 && <Typography variant="caption">{t("assistant.index.splitHelp")}</Typography>}
    </Stack>
  );
}
