/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Étape 1 de l'assistant : jeu, canal et origine du latest (en ligne, fichier ou texte collé).
 */

import { Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Channel, InstanceSummary } from "@shared/types";

import { fail } from "../tool-helpers";
import IndexPanel from "./IndexPanel";
import ThemedSelect, { Option } from "./ThemedSelect";
import type { UpdateApi } from "./use-update-session";

export const ALL_CHANNELS: Channel[] = ["stable", "beta", "alpha", "old"];

type Origin = "online" | "file" | "paste";

export default function SourceStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy, load } = api;
  const [games, setGames] = useState<InstanceSummary[]>([]);
  const [gameId, setGameId] = useState("");
  const [channel, setChannel] = useState<Channel>("stable");
  const [origin, setOrigin] = useState<Origin>("online");
  const [pasted, setPasted] = useState("");

  useEffect(() => {
    window.electron_API
      .getInstances()
      .then((list) => {
        setGames(list);
        setGameId((current) => current || list[0]?.id || "");
      })
      .catch(fail);
  }, []);

  const loaded = session.view !== null;

  const fromOnline = async () => {
    try {
      const remote = await window.electron_API.toolsRemoteGame(gameId, channel);
      if (!remote.latest) return fail(new Error(t("assistant.source.noLatest", { channel })));
      for (const error of remote.errors) fail(new Error(error));
      await load(remote.latest.text, remote, gameId, channel);
    } catch (error) {
      fail(error);
    }
  };

  /** Fichier ou texte collé : les fichiers du jeu (événement, maintenance…) restent lus en ligne. */
  const fromText = async (text: string) => {
    try {
      const remote = await window.electron_API.toolsRemoteGame(gameId, channel).catch(() => null);
      await load(text, remote, gameId, channel);
    } catch (error) {
      fail(error);
    }
  };

  const fromFile = async () => {
    try {
      const file = await window.electron_API.toolsOpenTextFile();
      if (file) await fromText(file.text);
    } catch (error) {
      fail(error);
    }
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <ThemedSelect size="small" sx={{ minWidth: 240 }} label={t("assistant.source.game")} value={gameId} onChange={(event) => setGameId(event.target.value)}>
          {games.map((game) => (
            <Option key={game.id} value={game.id}>
              {game.id}
            </Option>
          ))}
        </ThemedSelect>
        <ThemedSelect size="small" sx={{ minWidth: 140 }} label={t("assistant.source.channel")} value={channel} onChange={(event) => setChannel(event.target.value as Channel)}>
          {ALL_CHANNELS.map((item) => (
            <Option key={item} value={item}>
              {item}
            </Option>
          ))}
        </ThemedSelect>
      </Stack>

      <ToggleButtonGroup exclusive size="small" value={origin} onChange={(_event, next: Origin | null) => next && setOrigin(next)} aria-label={t("assistant.source.origin")}>
        <ToggleButton value="online">{t("assistant.source.online")}</ToggleButton>
        <ToggleButton value="file">{t("assistant.source.file")}</ToggleButton>
        <ToggleButton value="paste">{t("assistant.source.paste")}</ToggleButton>
      </ToggleButtonGroup>

      {origin === "online" && (
        <Button variant="contained" disabled={!gameId || busy} onClick={fromOnline} sx={{ alignSelf: "flex-start" }}>
          {t("assistant.source.loadOnline", { channel })}
        </Button>
      )}
      {origin === "file" && (
        <Button variant="contained" disabled={!gameId || busy} onClick={fromFile} sx={{ alignSelf: "flex-start" }}>
          {t("assistant.source.pickFile")}
        </Button>
      )}
      {origin === "paste" && (
        <>
          <TextField multiline minRows={5} maxRows={14} value={pasted} onChange={(event) => setPasted(event.target.value)} placeholder="version: 1.0.0&#10;game-base: …" slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: "monospace", fontSize: 12 } } }} />
          <Button variant="contained" disabled={!gameId || !pasted.trim() || busy} onClick={() => fromText(pasted)} sx={{ alignSelf: "flex-start" }}>
            {t("assistant.source.usePasted")}
          </Button>
        </>
      )}

      {loaded && <IndexPanel api={api} />}
      {loaded && (
        <Typography variant="body2" color="success.main">
          {t("assistant.source.loaded", { game: session.gameId, channel: session.channel, version: session.view?.version ?? "?" })}
        </Typography>
      )}
    </Stack>
  );
}
