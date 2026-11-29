/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Carte d'un jeu selon le thème du launcher, et couleurs de la barre de recherche.
 */

import { Box, Card } from "@mui/material";
import { styled } from "@mui/material/styles";
import type { ReactNode } from "react";
import type { LauncherTheme } from "@shared/types";

import { useTheme } from "../../context/theme.context";
import type { GameCardProps, SearchColors } from "./choose-games.types";

const ModernGameCard = styled(Card)(() => ({
  backgroundColor: "#0a0a0a",
  color: "#fff",
  textAlign: "center",
  borderRadius: 12,
  transition: "transform 0.2s, box-shadow 0.2s",
  "&:hover": {
    transform: "scale(1.05)",
    boxShadow: "0 0 20px rgba(255, 255, 255, 0.96)",
  },
}));

const FuturisticGameCard = styled(Card)(() => ({
  background: "linear-gradient(135deg, #0d0d0d 0%, #1a0033 100%)",
  color: "#00ffff",
  textAlign: "center",
  borderRadius: 16,
  border: "1px solid rgba(0, 255, 255, 0.3)",
  boxShadow: "0 0 15px rgba(0, 255, 255, 0.1)",
  fontFamily: "'Orbitron', sans-serif",
  letterSpacing: "1px",
  textShadow: "0 0 8px rgba(0, 255, 255, 0.4)",
  transition: "transform 0.3s ease, box-shadow 0.3s ease",
  "&:hover": {
    transform: "scale(1.07)",
    boxShadow: "0 0 25px rgba(0, 255, 255, 0.6)",
    borderColor: "rgba(255, 0, 255, 0.5)",
  },
  "& .title": {
    color: "#ff00ff",
    fontWeight: 600,
  },
}));

const OldGameCard = styled(Card)(() => ({
  background: "radial-gradient(circle at top, #3b2f1e 0%, #1e1710 100%)",
  color: "#f0e6d2",
  textAlign: "center",
  borderRadius: 8,
  border: "2px solid #8b5a2b",
  boxShadow: "0 0 10px rgba(139, 90, 43, 0.4)",
  fontFamily: "'Cinzel Decorative', serif",
  letterSpacing: "0.5px",
  transition: "transform 0.3s ease, box-shadow 0.3s ease",
  "&:hover": {
    transform: "scale(1.05)",
    boxShadow: "0 0 25px rgba(245, 222, 179, 0.5)",
    borderColor: "#d4af37",
  },
  "& .title": {
    color: "#d4af37",
    fontWeight: 700,
  },
}));

const ThemedCard = ({ children }: { children?: ReactNode }) => {
  const { theme } = useTheme();
  switch (theme) {
    case "futuristic":
      return <FuturisticGameCard>{children}</FuturisticGameCard>;
    case "old":
      return <OldGameCard>{children}</OldGameCard>;
    default:
      return <ModernGameCard>{children}</ModernGameCard>;
  }
};

/** Carte d'un jeu. Un canal de test (beta, alpha) a un contour pointillé coloré et une pastille. */
export const GameCard = ({ children, accent }: GameCardProps) => (
  <Box
    sx={
      accent
        ? {
            borderRadius: 3,
            outline: `2px dashed ${accent}`,
            outlineOffset: 3,
            boxShadow: `0 0 18px ${accent}55`,
          }
        : undefined
    }
  >
    <ThemedCard>{children}</ThemedCard>
  </Box>
);

// Couleurs de la barre de recherche selon le thème
export const searchColors = (theme: LauncherTheme): SearchColors => {
  switch (theme) {
    case "futuristic":
      return {
        text: "#00ffff",
        border: "rgba(0, 255, 255, 0.4)",
        focus: "#ff00ff",
        bg: "rgba(26, 0, 51, 0.6)",
      };
    case "old":
      return {
        text: "#f0e6d2",
        border: "#8b5a2b",
        focus: "#d4af37",
        bg: "rgba(30, 23, 16, 0.8)",
      };
    default:
      return {
        text: "#fff",
        border: "rgba(255, 255, 255, 0.3)",
        focus: "#fff",
        bg: "#0a0a0a",
      };
  }
};
