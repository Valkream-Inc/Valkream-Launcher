/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Étape 1 de l'assistant : choix du jeu. Seul son index est chargé ici ; le canal et le latest viennent à l'étape Source.
 */

import { Button, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { InstanceSummary } from "@shared/types";

import { fail } from "../tool-helpers";
import VersionsPanel from "./VersionsPanel";
import ThemedSelect, { Option } from "./ThemedSelect";
import type { UpdateApi } from "./use-update-session";

export default function GameStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy } = api;
  const [games, setGames] = useState<InstanceSummary[]>([]);
  const [gameId, setGameId] = useState(session.gameId);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    window.electron_API
      .getInstances()
      .then((list) => {
        setGames(list);
        setGameId((current) => current || list[0]?.id || "");
      })
      .catch(fail);
  }, []);

  const loadIndex = async () => {
    setLoading(true);
    try {
      const remote = await window.electron_API.toolsRemoteGame(gameId, "stable");
      if (!remote.index) throw new Error(remote.errors.join("\n") || t("assistant.game.noIndex", { game: gameId }));
      api.selectGame(gameId, remote);
    } catch (error) {
      fail(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2">{t("assistant.game.help")}</Typography>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1, alignItems: "center" }}>
        <ThemedSelect size="small" sx={{ minWidth: 260 }} label={t("assistant.source.game")} value={gameId} onChange={(event) => setGameId(event.target.value)}>
          {games.map((game) => (
            <Option key={game.id} value={game.id}>
              {game.id}
            </Option>
          ))}
        </ThemedSelect>
        <Button variant="contained" disabled={!gameId || busy || loading} onClick={loadIndex}>
          {t("assistant.game.load")}
        </Button>
      </Stack>
      {session.index && session.gameId === gameId && <Typography variant="body2" color="success.main">{t("assistant.game.loaded", { game: session.gameId })}</Typography>}
      {session.index && session.gameId === gameId && <VersionsPanel api={api} />}
    </Stack>
  );
}
