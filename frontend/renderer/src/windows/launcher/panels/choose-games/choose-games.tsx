/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material";
import type { DeprecatedInstall } from "@shared/types";
import { describeError, notify, shortNotice } from "@/src/utils/notify";
import UninstallDialog from "../../component/uninstall-dialog/uninstall-dialog";
import Popup from "../../component/popup/popup";
import { enqueueSnackbar } from "notistack";

import instancesRenderConfig from "../../../../instances/instances.config";
import {
  isSelectable,
  effectiveTestChannels,
  pickerChannels,
} from "../../../../instances/instances.helpers";
import { useGames } from "../../context/games.context";
import { usePanels } from "../../context/panels.context";
import { useTheme } from "../../context/theme.context";
import type {
  FuzzyMatchResult,
  GameEntry,
} from "./choose-games.types";
import { useTranslation } from "react-i18next";
import iconWithName from "../../../../assets/icon/Valkream-icon-with-name.png";

import { fuzzyMatch, normalize } from "./fuzzy-search";
import { GameCard, searchColors } from "./game-card";
import GameGrid from "./game-grid";

const CHANNEL_ORDER = ["stable", "beta", "alpha", "old"];

export default function ChooseGames() {
  const { t } = useTranslation();
  const { changeActualInstance, refreshChannel } = useGames();
  const [games, setGames] = useState<GameEntry[]>([]);
  const [installedGames, setInstalledGames] = useState<GameEntry[]>([]);
  const [steamLaunchTarget, setSteamLaunchTarget] = useState<GameEntry | null>(null);
  const [loading, setLoading] = useState(true);
  // Au moins un jeu n'est décrit que par le cache : le serveur ne répond pas, ce sont les dernières infos connues
  const [offline, setOffline] = useState(false);

  // Instances activées par le remote ET décrites côté render : une entrée par canal proposé
  // (stable, puis beta / alpha si le joueur les a activés), pour ne jamais recharger le jeu stable.
  // Relu toutes les 10 s et au retour sur la fenêtre : hors ligne au démarrage, la liste apparaît dès le retour du réseau
  useEffect(() => {
    const load = async () => {
      void window.electron_API.getInstalledInstances()
        .then((installed) => {
          setInstalledGames(
            installed.flatMap(({ id, channel }) => {
              const render = instancesRenderConfig.find((item) => item.id === id);
              return render
                ? [{ id, channel, name: render.name, icon: render.images.name, installed: true }]
                : [];
            }),
          );
        })
        .catch(console.error);
      try {
        const [summaries, testChannelsEnabled, oldEnabled] = await Promise.all([
          window.electron_API.getInstances(),
          window.electron_API.getSettings("betaEnabled"),
          window.electron_API.getSettings("oldEnabled"),
        ]);
        const renderIds = instancesRenderConfig.map((item) => item.id);
        const selectable = summaries.filter((summary) => isSelectable(summary, renderIds));
        setOffline(summaries.some((summary) =>
          summary.indexSource === "cache" || summary.availability === "unreachable",
        ));
        // Aucun jeu en stable : on propose les beta d'office (sinon page vide)
        const tests = effectiveTestChannels(
          selectable.map((summary) => summary.channels),
          testChannelsEnabled,
        );
        setGames(
          selectable
            .flatMap((summary) => {
              const render = instancesRenderConfig.find((item) => item.id === summary.id);
              return pickerChannels(summary.channels, tests, oldEnabled).map((channel) => ({
                id: summary.id,
                channel,
                name: render?.name ?? summary.id,
                icon: render?.images.name ?? "",
                launchOnly: summary.launchOnly,
              }));
            }),
        );
      } catch (error) {
        console.error(error);
        setOffline(true);
      } finally {
        setLoading(false);
      }
    };
    void load();
    const timer = setInterval(load, 10_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, []);

  // Installations que le serveur ne propose plus (id retiré, désactivé, canal supprimé) : à désinstaller
  const [deprecated, setDeprecated] = useState<DeprecatedInstall[]>([]);
  const [toRemove, setToRemove] = useState<DeprecatedInstall | null>(null);
  const loadDeprecated = useCallback(() => {
    window.electron_API.getDeprecatedInstalls().then(setDeprecated).catch(console.error);
  }, []);

  useEffect(() => {
    loadDeprecated();
  }, [loadDeprecated]);

  // Un jeu obsolète (désactivé, canal supprimé) se lance tel qu'il est installé
  const [launching, setLaunching] = useState(false);
  const launchGame = useCallback(
    async (id: string, channel: GameEntry["channel"]) => {
      if (launching) return;
      setLaunching(true);
      try {
        await window.electron_API.launchInstance(id, channel);
      } catch (error) {
        console.error(error);
        const detail = describeError(error);
        enqueueSnackbar(`${t("button.launchError")} ${detail}`.trim(), { variant: "error" });
        notify(t("notify.launchTitle"), shortNotice(detail || t("button.launchError")));
      } finally {
        setLaunching(false);
      }
    },
    [launching, t],
  );
  const launchDeprecated = useCallback(
    (item: DeprecatedInstall) => launchGame(item.id, item.channel),
    [launchGame],
  );

  const { changePanel } = usePanels();
  const { theme } = useTheme();
  const [search, setSearch] = useState("");

  const handleClick = (game: GameEntry) => {
    if (game.launchOnly) {
      setSteamLaunchTarget(game);
      return;
    }
    changeActualInstance(game.id, game.channel);
    changePanel("home");
  };

  const confirmSteamLaunch = () => {
    if (!steamLaunchTarget || launching) return;
    const { id, channel } = steamLaunchTarget;
    setSteamLaunchTarget(null);
    void launchGame(id, channel);
  };

  const backgroundColor = () => {
    switch (theme) {
      case "modern":
        return "#000";
      case "futuristic":
        return "#0a0014";
      case "old":
        return "#2b1d0e";
      default:
        return "#000";
    }
  };

  const filteredGames = useMemo(() => {
    const query = normalize(search);
    if (!query) return games;
    return games
      .map((game) => {
        // « valheim beta » retrouve l'entrée beta : le canal fait partie du nom cherché
        const byName = fuzzyMatch(query, normalize(`${game.name}${game.channel === "stable" ? "" : game.channel}`));
        const byId = fuzzyMatch(query, normalize(game.id));
        // On garde le meilleur des deux (distance la plus faible, puis position)
        const match = [byName, byId]
          .filter((m): m is FuzzyMatchResult => m !== null)
          .sort(
            (a, b) => a.distance - b.distance || a.position - b.position,
          )[0];
        return { game, match };
      })
      .filter(({ match }) => match)
      .sort(
        (a, b) =>
          // Tri par distance (pertinence), puis position, puis ordre alphabétique
          a.match.distance - b.match.distance ||
          a.match.position - b.match.position ||
          a.game.name.localeCompare(b.game.name) ||
          CHANNEL_ORDER.indexOf(a.game.channel) - CHANNEL_ORDER.indexOf(b.game.channel),
      )
      .map(({ game }) => game);
  }, [search, games]);

  const visibleGames = useMemo(() => {
    const known = new Set(games.map((game) => `${game.id}@${game.channel}`));
    const deprecatedKeys = new Set(deprecated.map((item) => `${item.id}@${item.channel}`));
    const local = installedGames.filter(
      (game) =>
        !known.has(`${game.id}@${game.channel}`) &&
        !deprecatedKeys.has(`${game.id}@${game.channel}`),
    );
    if (!search.trim()) return [...filteredGames, ...local];
    const query = normalize(search);
    return [
      ...filteredGames,
      ...local.filter((game) =>
        fuzzyMatch(query, normalize(`${game.name}${game.channel === "stable" ? "" : game.channel}`)) ||
        fuzzyMatch(query, normalize(game.id),
        ),
      ),
    ];
  }, [deprecated, filteredGames, games, installedGames, search]);

  // Les anciennes versions archivées (canal `old`) sont présentées à part, sous les jeux actuels
  const currentGames = useMemo(() => visibleGames.filter((game) => game.channel !== "old"), [visibleGames]);
  const archivedGames = useMemo(() => visibleGames.filter((game) => game.channel === "old"), [visibleGames]);

  const colors = searchColors(theme);

  return (
    <>
      <Box
        sx={{
          backgroundColor: backgroundColor(),
          height: "100dvh",
          width: "100%",
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            flexShrink: 0,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <img
            style={{
              margin: "1cm",
              height: "20vh",
              minHeight: "3cm",
              maxHeight: "10cm",
              borderRadius: "8px",
              boxShadow: "0 4px 8px rgba(0, 0, 0, 0.3)",
            }}
            src={iconWithName}
            alt="Valkream"
          />
        </Box>

        {/* 🔍 Barre de recherche */}
        <Box
          sx={{
            flexShrink: 0,
            display: "flex",
            justifyContent: "center",
            mb: 3,
            px: 2,
          }}
        >
          <TextField
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("games.search")}
            autoFocus
            fullWidth
            size="small"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <span role="img" aria-label={t("games.searchLabel")}>
                      🔍
                    </span>
                  </InputAdornment>
                ),
              },
              htmlInput: { "aria-label": t("games.search") },
            }}
            sx={{
              maxWidth: 420,
              "& .MuiOutlinedInput-root": {
                color: colors.text,
                backgroundColor: colors.bg,
                borderRadius: 3,
                "& fieldset": { borderColor: colors.border },
                "&:hover fieldset": { borderColor: colors.focus },
                "&.Mui-focused fieldset": { borderColor: colors.focus },
              },
              "& input::placeholder": { color: colors.text, opacity: 0.6 },
            }}
          />
        </Box>

        {/* Zone scrollable : seuls les jeux défilent */}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            overflowX: "hidden",
            px: 2,
            pt: 5,
            pb: 9,
          }}
        >
          {loading && (
            <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 1, mb: 3 }}>
              <CircularProgress size={20} />
              <Typography sx={{ color: colors.text }}>{t("common.loading")}</Typography>
            </Box>
          )}
          {offline && (
            <Alert severity="warning" variant="outlined" sx={{ maxWidth: 520, mx: "auto", mb: 3, color: colors.text }}>
              {t("games.offline")}
            </Alert>
          )}

          <GameGrid games={currentGames} onSelect={handleClick} />

          {archivedGames.length > 0 && (
            <Box sx={{ mt: 5 }}>
              <Typography sx={{ textAlign: "center", color: colors.text, opacity: 0.8, mb: 2 }}>
                {t("oldVersions.title")}
              </Typography>
              <GameGrid games={archivedGames} onSelect={handleClick} />
            </Box>
          )}

          {deprecated.length > 0 && (
            <Box sx={{ mt: 5 }}>
              <Typography sx={{ textAlign: "center", color: colors.text, opacity: 0.8, mb: 2 }}>
                {t("games.deprecated.title")}
              </Typography>
              <Grid container spacing={3} sx={{ display: "flex", justifyContent: "center", alignItems: "flex-start" }}>
                {deprecated.map((item) => {
                  const render = instancesRenderConfig.find((game) => game.id === item.id);
                  const name = render?.name ?? item.id;
                  return (
                    <Grid key={`${item.id}@${item.channel}`}>
                      <GameCard accent="#9e9e9e">
                        <Box sx={{ p: 3, width: 220, display: "flex", flexDirection: "column", alignItems: "center", gap: 1.5, opacity: 0.85 }}>
                          <Typography sx={{ fontFamily: "inherit", fontWeight: 600, fontSize: "1rem", textAlign: "center" }}>
                            {name}
                            {item.channel !== "stable" ? ` (${t(`channel.${item.channel}`)})` : ""}
                          </Typography>
                          <Chip size="small" label={t("games.deprecated.label")} sx={{ bgcolor: "#9e9e9e", color: "#000", fontWeight: 700, letterSpacing: 1 }} />
                          <Typography variant="caption" sx={{ textAlign: "center" }}>
                            {t(`games.deprecated.reason.${item.reason}`)}
                          </Typography>
                          {item.reason !== "removed" && (
                            <Button size="small" variant="contained" disabled={launching} onClick={() => void launchDeprecated(item)}>
                              {t("games.deprecated.play")}
                            </Button>
                          )}
                          <Button size="small" color="error" variant="outlined" onClick={() => setToRemove(item)}>
                            {t("games.deprecated.uninstall")}
                          </Button>
                        </Box>
                      </GameCard>
                    </Grid>
                  );
                })}
              </Grid>
            </Box>
          )}

          {visibleGames.length === 0 && deprecated.length === 0 && !loading && (
            <Typography
              sx={{
                textAlign: "center",
                mt: 4,
                color: colors.text,
                opacity: 0.7,
              }}
            >
              {t("games.none", { search })}
            </Typography>
          )}
        </Box>
      </Box>
      <UninstallDialog
        target={toRemove ? { id: toRemove.id, channel: toRemove.channel, name: toRemove.id, kind: "deprecated" } : null}
        onClose={() => setToRemove(null)}
        onDone={() => {
          loadDeprecated(); // liste relue depuis le disque
          void refreshChannel(); // statut et infos de l'accueil relus tout de suite
        }}
      />
      <Popup
        open={steamLaunchTarget !== null}
        onClose={() => {
          if (!launching) setSteamLaunchTarget(null);
        }}
        type="info"
        title={t("games.steamLaunch.title", { game: steamLaunchTarget?.name ?? "" })}
        message={t("games.steamLaunch.message")}
        dismissible={!launching}
        buttons={[
          {
            text: t("games.steamLaunch.yes"),
            action: confirmSteamLaunch,
            variant: "main",
            disabled: launching,
          },
          {
            text: t("games.steamLaunch.no"),
            action: () => setSteamLaunchTarget(null),
            variant: "secondary",
            disabled: launching,
          },
        ]}
      />
    </>
  );
}
