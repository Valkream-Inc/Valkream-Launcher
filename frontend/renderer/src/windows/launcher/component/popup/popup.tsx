/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useRef } from "react";

import FuturisticPopup from "./popup.futuristic";
import ModernPopup from "./popup.modern";
import OldPopup from "./popup.old";

import { useTheme } from "../../context/theme.context";
import type { PopupProps } from "./popup.types";

/**
 * MUI passe le reste de l'app (ou le popup fermé, car `keepMounted`) en `aria-hidden` : le focus ne doit
 * donc plus s'y trouver à ce moment-là, sinon Chrome signale « Blocked aria-hidden… ». Appelé pendant
 * le rendu, donc avant les effets de MUI qui posent `aria-hidden` ; idempotent (sans risque en StrictMode).
 */
const releaseFocus = (opening: boolean): void => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return;
  // Ouverture : le bouton déclencheur garde le focus ; fermeture : le focus est resté dans le popup.
  if (opening || active.closest(".MuiDialog-root")) active.blur();
};

const Popup = (props: PopupProps) => {
  const { theme } = useTheme();
  const wasOpen = useRef(false);
  // Jamais ouvert : rien à monter (les popups de l'accueil se re-rendent à chaque progression de téléchargement)
  const everOpened = useRef(false);
  if (props.open) everOpened.current = true;
  if (props.open !== wasOpen.current) {
    releaseFocus(props.open);
    wasOpen.current = props.open;
  }
  if (!everOpened.current) return null;
  if (theme === "futuristic") return <FuturisticPopup {...props} />;
  if (theme === "old") return <OldPopup {...props} />;
  return <ModernPopup {...props} />;
};

export default Popup;
