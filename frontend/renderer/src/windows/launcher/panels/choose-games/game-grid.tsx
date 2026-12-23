/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Grille de cartes de jeux du choix du jeu (une carte par instance et par canal).
 */

import { Box, CardActionArea, Chip, Grid, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { CHANNEL_COLOR } from "../../../../instances/instances.helpers";
import type { GameEntry } from "./choose-games.types";
import { GameCard } from "./game-card";

interface Props {
  games: readonly GameEntry[];
  onSelect: (game: GameEntry) => void;
}

export default function GameGrid({ games, onSelect }: Props) {
  const { t } = useTranslation();
  return (
    <Grid container spacing={3} sx={{ display: "flex", justifyContent: "center", alignItems: "flex-start" }}>
      {games.map((game) => (
        <Grid key={`${game.id}@${game.channel}`}>
            <GameCard accent={game.channel === "stable" ? undefined : CHANNEL_COLOR[game.channel]}>
              <CardActionArea onClick={() => onSelect(game)}>
                <Box
                  sx={{
                    p: 3,
                    width: 220,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 1.5,
                  }}
                >
                  <Box sx={{ width: "100%", height: 100 }}>
                    {typeof game.icon === "string" ? (
                      <img
                        src={game.icon}
                        alt={game.name}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                        }}
                      />
                    ) : (
                      game.icon
                    )}
                  </Box>
                  <Typography
                    className="title"
                    sx={{
                      fontFamily: "inherit",
                      fontWeight: 600,
                      fontSize: "1rem",
                    }}
                  >
                    {game.name}
                  </Typography>
                  {game.installed ? (
                    <Chip
                      size="small"
                      label={t("games.installed")}
                      color="success"
                    />
                  ) : game.channel !== "stable" && (
                    <Chip
                      size="small"
                      label={t(`channel.${game.channel}`)}
                      sx={{
                        bgcolor: CHANNEL_COLOR[game.channel],
                        color: "#000",
                        fontWeight: 700,
                        letterSpacing: 1,
                      }}
                    />
                  )}
                </Box>
              </CardActionArea>
            </GameCard>
          </Grid>
      ))}
    </Grid>
  );
}
