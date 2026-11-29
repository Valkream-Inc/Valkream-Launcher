/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * QR code de connexion Steam redessiné en SVG ; un clic l'ouvre en grand.
 */

import CloseIcon from "@mui/icons-material/Close";
import { Box, ButtonBase, Dialog, IconButton } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { qrModules } from "../../../../../../i18n/qr-block";
import { normalizeGrid, parseQrFallback, trimGrid } from "./steam-terminal";

/** QR code de connexion redessiné en SVG (carrés pleins noirs sur fond blanc, marge symétrique de 2 modules). */
export const QrCode = ({ lines }: { lines: string[] }) => {
  const { t } = useTranslation();
  const [zoomed, setZoomed] = useState(false);
  const parsed = qrModules(lines) ?? parseQrFallback(lines);
  const normalized = normalizeGrid(parsed);
  const grid = normalized ? trimGrid(normalized) : null;
  if (!grid) return null;

  const margin = 2;
  const viewBoxWidth = grid[0].length + margin * 2;
  const viewBoxHeight = grid.length + margin * 2;

  const svg = (size: number) => (
    <svg
      viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
      width={size}
      height={Math.round((size * viewBoxHeight) / viewBoxWidth)}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Steam QR code"
      style={{ display: "block", maxWidth: "100%", height: "auto" }}
    >
      <rect x={0} y={0} width={viewBoxWidth} height={viewBoxHeight} fill="#ffffff" />
      {grid.map((row, y) =>
        row.map((dark, x) =>
          dark ? (
            <rect key={`${x}-${y}`} x={x + margin} y={y + margin} width={1} height={1} fill="#000000" />
          ) : null,
        ),
      )}
    </svg>
  );

  return (
    <Box sx={{ display: "flex", justifyContent: "center", my: 1 }}>
      {/* Clic : le QR code s'ouvre en grand (comme l'image d'un événement), plus simple à scanner */}
      <ButtonBase
        onClick={() => setZoomed(true)}
        title={t("steam.qrZoom")}
        sx={{
          p: 1.5,
          bgcolor: "#ffffff",
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          boxShadow: 1,
          display: "inline-flex",
          cursor: "zoom-in",
          "&:hover": { opacity: 0.85 },
        }}
      >
        {svg(Math.min(280, viewBoxWidth * 6))}
      </ButtonBase>
      <Dialog open={zoomed} onClose={() => setZoomed(false)} maxWidth="lg">
        <IconButton
          onClick={() => setZoomed(false)}
          sx={{
            position: "absolute",
            right: 8,
            top: 8,
            color: "black",
            background: "rgba(0,0,0,0.08)",
            "&:hover": { background: "rgba(0,0,0,0.16)" },
          }}
        >
          <CloseIcon />
        </IconButton>
        <Box sx={{ bgcolor: "#ffffff", p: 3, display: "flex", justifyContent: "center" }}>
          {svg(Math.min(window.innerHeight * 0.85, window.innerWidth * 0.85, 640))}
        </Box>
      </Dialog>
    </Box>
  );
};
