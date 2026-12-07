/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Étape 2 de l'assistant : toutes les options de l'index du jeu (`index.config.json`) : plateformes, espace disque,
 * serveur de jeu, canaux et liens (notes, événement, maintenance, contributeurs, mods), éventuellement par canal.
 * Les valeurs écrites dans l'index lui-même (en ligne, par plateforme…) s'éditent aux étapes suivantes.
 */

import { Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { addChannel, isChannelTable, readIndex, setIn, splitByChannel } from "./index-edit";
import type { UpdateApi } from "./use-update-session";

const CHANNELS = ["stable", "beta", "alpha", "old"] as const;
const PLATFORMS = ["win32", "linux", "darwin"] as const;
const LINK_KEYS = ["changelog", "event", "maintenance", "contributors", "mods"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export default function IndexStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session } = api;
  const text = session.index?.text ?? "";
  const [newChannel, setNewChannel] = useState("");
  const [splitChannel, setSplitChannel] = useState<Record<string, string>>({});
  if (!session.index) return <Typography variant="body2">{t("assistant.index.noIndex")}</Typography>;

  const read = (...path: string[]) => readIndex(text, path);
  const write = (path: string[], value: unknown) => {
    const next = setIn(text, path, value);
    if (next !== null) api.setIndexText(next);
  };
  const declared = Object.keys(isRecord(read("channels")) ? (read("channels") as Record<string, unknown>) : {});
  const free = CHANNELS.filter((item) => !declared.includes(item));
  const server = read("server");
  const space = read("requiredSpaceMb");
  const numberField = (path: string[], label: string, value: unknown) => (
    <TextField
      size="small"
      type="number"
      sx={{ width: 170 }}
      label={label}
      value={typeof value === "number" ? value : ""}
      onChange={(event) => write(path, event.target.value === "" ? undefined : Number(event.target.value))}
    />
  );

  return (
    <Stack spacing={2}>
      <Typography variant="body2">{t("assistant.index.help", { link: session.index.link ?? "" })}</Typography>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.index.platforms")}</Typography>
        <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap" }}>
          {PLATFORMS.map((platform) => (
            <FormControlLabel key={platform} label={platform} control={<Checkbox size="small" checked={read("enabled", platform) !== false} onChange={(event) => write(["enabled", platform], event.target.checked)} />} />
          ))}
        </Stack>
      </Stack>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.index.space")}</Typography>
        {space === undefined || typeof space === "number" ? (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            {numberField(["requiredSpaceMb"], t("assistant.index.spaceLabel"), space)}
            <Typography variant="caption">{t("assistant.index.spaceHelp")}</Typography>
          </Stack>
        ) : (
          <Typography variant="caption">{t("assistant.index.complex", { value: JSON.stringify(space) })}</Typography>
        )}
      </Stack>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.index.server")}</Typography>
        {server === undefined || (isRecord(server) && Object.keys(server).every((key) => ["host", "port", "timeout"].includes(key))) ? (
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            <TextField size="small" label="host" value={typeof read("server", "host") === "string" ? (read("server", "host") as string) : ""} onChange={(event) => write(["server", "host"], event.target.value || undefined)} slotProps={{ htmlInput: { spellCheck: false } }} />
            {numberField(["server", "port"], "port", read("server", "port"))}
            {numberField(["server", "timeout"], "timeout (ms)", read("server", "timeout"))}
          </Stack>
        ) : (
          <Typography variant="caption">{t("assistant.index.complex", { value: JSON.stringify(server) })}</Typography>
        )}
        <Typography variant="caption">{t("assistant.index.serverHelp")}</Typography>
      </Stack>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.index.channels")}</Typography>
        {declared.map((channel) => {
          const link = read("channels", channel);
          return (
            <Stack key={channel} direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="body2" sx={{ width: 60 }}>{channel}</Typography>
              <TextField size="small" fullWidth value={typeof link === "string" ? link : JSON.stringify(link)} disabled={typeof link !== "string"} onChange={(event) => write(["channels", channel], event.target.value)} slotProps={{ htmlInput: { spellCheck: false } }} />
              <Button size="small" color="warning" disabled={declared.length <= 1} onClick={() => write(["channels", channel], undefined)}>{t("assistant.index.remove")}</Button>
            </Stack>
          );
        })}
        {free.length > 0 && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <TextField select size="small" sx={{ minWidth: 140 }} label={t("assistant.index.newChannel")} value={newChannel} onChange={(event) => setNewChannel(event.target.value)}>
              {free.map((item) => (
                <MenuItem key={item} value={item}>{item}</MenuItem>
              ))}
            </TextField>
            <Button size="small" variant="outlined" disabled={!newChannel} onClick={() => {
              const next = addChannel(text, newChannel, `/games/${session.gameId}/${newChannel}/latest.${newChannel}.yml`);
              if (next !== null) api.setIndexText(next);
              setNewChannel("");
            }}>
              {t("assistant.index.addChannel")}
            </Button>
          </Stack>
        )}
        <Typography variant="caption">{t("assistant.index.channelsHelp")}</Typography>
      </Stack>

      <Stack spacing={1}>
        <Typography variant="subtitle2">{t("assistant.index.links")}</Typography>
        {LINK_KEYS.map((key) => {
          const value = read(key);
          const label = t(`assistant.index.key.${key}`);
          const fallback = `/games/${session.gameId}/config/${key}.json`;
          if (value === undefined) {
            return (
              <Stack key={key} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Typography variant="body2" sx={{ width: 150 }}>{label}</Typography>
                <Typography variant="caption" sx={{ flex: 1 }}>{t("assistant.index.absent")}</Typography>
                <Button size="small" variant="outlined" onClick={() => write([key], fallback)}>{t("assistant.index.addLink")}</Button>
              </Stack>
            );
          }
          if (typeof value === "string") {
            const pick = splitChannel[key] ?? declared[0] ?? "stable";
            return (
              <Stack key={key} direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
                <Typography variant="body2" sx={{ width: 150 }}>{label}</Typography>
                <TextField size="small" sx={{ flex: 1, minWidth: 260 }} value={value} onChange={(event) => write([key], event.target.value)} slotProps={{ htmlInput: { spellCheck: false } }} />
                <TextField select size="small" sx={{ width: 100 }} value={pick} onChange={(event) => setSplitChannel({ ...splitChannel, [key]: event.target.value })}>
                  {CHANNELS.map((item) => (
                    <MenuItem key={item} value={item}>{item}</MenuItem>
                  ))}
                </TextField>
                <Button size="small" variant="outlined" onClick={() => {
                  const next = splitByChannel(text, key, pick);
                  if (next !== null) api.setIndexText(next);
                }}>{t("assistant.index.split")}</Button>
                <Button size="small" color="warning" onClick={() => write([key], undefined)}>{t("assistant.index.remove")}</Button>
              </Stack>
            );
          }
          if (isChannelTable(value)) {
            const missing = CHANNELS.filter((item) => !(item in value));
            return (
              <Stack key={key} spacing={0.5}>
                <Typography variant="body2">{label}</Typography>
                {Object.entries(value).map(([channel, link]) => (
                  <Stack key={channel} direction="row" spacing={1} sx={{ alignItems: "center", pl: 2 }}>
                    <Typography variant="body2" sx={{ width: 70 }}>{channel}</Typography>
                    <TextField size="small" fullWidth value={typeof link === "string" ? link : t("assistant.index.inline")} disabled={typeof link !== "string"} onChange={(event) => write([key, channel], event.target.value)} slotProps={{ htmlInput: { spellCheck: false } }} />
                    <Button size="small" color="warning" onClick={() => write([key, channel], undefined)}>{t("assistant.index.remove")}</Button>
                  </Stack>
                ))}
                <Stack direction="row" spacing={1} sx={{ pl: 2, flexWrap: "wrap" }}>
                  {missing.map((item) => (
                    <Button key={item} size="small" variant="outlined" onClick={() => write([key, item], `/games/${session.gameId}/config/${key}.${item}.json`)}>+ {item}</Button>
                  ))}
                </Stack>
              </Stack>
            );
          }
          return (
            <Stack key={key} direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="body2" sx={{ width: 150 }}>{label}</Typography>
              <Typography variant="caption">{t("assistant.index.inlineHelp")}</Typography>
            </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}
