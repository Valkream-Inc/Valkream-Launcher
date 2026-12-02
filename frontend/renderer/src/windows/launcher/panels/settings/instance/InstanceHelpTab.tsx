/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Aide (joueur) : dépannage des problèmes courants. Un bloc par sujet, aux couleurs des réglages
 * (même fond, mêmes arrondis), avec une recherche pour filtrer.
 */

import BuildIcon from "@mui/icons-material/Build";
import FolderOffIcon from "@mui/icons-material/FolderOff";
import PlayDisabledIcon from "@mui/icons-material/PlayDisabled";
import SearchIcon from "@mui/icons-material/Search";
import SpeedIcon from "@mui/icons-material/Speed";
import SportsEsportsIcon from "@mui/icons-material/SportsEsports";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import { Box, InputAdornment, TextField, Typography } from "@mui/material";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import SettingsBox from "../component/settings-box/settings-box";
import SettingsTitle from "../component/settings-title/settings-title";

/** Sujets d'aide : clés `help.<id>.title` / `help.<id>.body` dans les traductions. */
export const HELP_TOPICS = ["noLaunch", "steam", "folder", "firewall", "slow", "repair"] as const;

const ICONS: Record<(typeof HELP_TOPICS)[number], ReactNode> = {
  noLaunch: <PlayDisabledIcon />,
  steam: <SportsEsportsIcon />,
  folder: <FolderOffIcon />,
  firewall: <WifiOffIcon />,
  slow: <SpeedIcon />,
  repair: <BuildIcon />,
};

/** « 1. … » en liste numérotée, le reste en paragraphes. */
function HelpBody({ text }: { text: string }) {
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  const steps = lines.filter((line) => /^\d+\.\s/.test(line));
  const others = lines.filter((line) => !/^\d+\.\s/.test(line));
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
      {others.map((line) => (
        <Typography key={line} variant="body2">
          {line}
        </Typography>
      ))}
      {steps.length > 0 && (
        <Box component="ol" sx={{ m: 0, pl: 2.5, display: "flex", flexDirection: "column", gap: 0.5 }}>
          {steps.map((line) => (
            <Typography key={line} component="li" variant="body2">
              {line.replace(/^\d+\.\s/, "")}
            </Typography>
          ))}
        </Box>
      )}
    </Box>
  );
}

export default function InstanceHelpTab() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  const topics = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return HELP_TOPICS.filter(
      (topic) => needle === "" || `${t(`help.${topic}.title`)} ${t(`help.${topic}.body`)}`.toLowerCase().includes(needle),
    );
  }, [query, t]);

  return (
    <>
      <SettingsTitle warn={false}>{t("help.title")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Typography variant="body2" sx={{ opacity: 0.85 }}>
          {t("help.intro")}
        </Typography>
        <TextField
          size="small"
          fullWidth
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("help.search")}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
      </SettingsBox>
      {topics.length === 0 && (
        <SettingsBox warn={false}>
          <Typography variant="body2">{t("help.empty")}</Typography>
        </SettingsBox>
      )}
      {topics.map((topic) => (
        <SettingsBox key={topic} warn={false}>
          <Box sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
            <Box sx={{ opacity: 0.85, pt: 0.25, display: "flex" }}>{ICONS[topic]}</Box>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700 }}>{t(`help.${topic}.title`)}</Typography>
              <HelpBody text={t(`help.${topic}.body`)} />
            </Box>
          </Box>
        </SettingsBox>
      ))}
    </>
  );
}
