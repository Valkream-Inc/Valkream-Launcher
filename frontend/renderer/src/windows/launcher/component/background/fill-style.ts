/**
 * @author Valkream Team
 * @license MIT-NC
 */

import type { CSSProperties } from "react";

/**
 * Taille et position en ligne : valables dès le premier rendu. Sans cela la balise <video> / <img> garde sa taille par
 * défaut (300×150, puis la taille native de la vidéo) jusqu'à l'arrivée de la feuille de style, et on voit le
 * redimensionnement. Même règle que `.background` (background.css).
 */
export const FILL_STYLE: CSSProperties = {
  position: "fixed",
  top: 0,
  left: 0,
  width: "100%",
  height: "100%",
  objectFit: "cover",
  zIndex: -1,
  pointerEvents: "none",
  backgroundColor: "black",
};
