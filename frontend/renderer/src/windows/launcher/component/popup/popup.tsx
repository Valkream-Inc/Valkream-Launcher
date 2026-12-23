/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useLayoutEffect, useRef } from "react";

import FuturisticPopup from "./popup.futuristic";
import ModernPopup from "./popup.modern";
import OldPopup from "./popup.old";

import { useTheme } from "../../context/theme.context";
import type { PopupProps } from "./popup.types";

/**
 * Si MUI laisse le focus dans un popup conservé dans le DOM après sa fermeture, le retirer avant
 * que le navigateur masque ce Dialog avec `aria-hidden`.
 */
const releaseDialogFocus = (): void => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return;
  if (active.closest(".MuiDialog-root")) active.blur();
};

const Popup = (props: PopupProps) => {
  const { theme } = useTheme();
  const wasOpen = useRef(false);
  // Jamais ouvert : rien à monter (les popups de l'accueil se re-rendent à chaque progression de téléchargement)
  const everOpened = useRef(false);
  if (props.open) everOpened.current = true;
  useLayoutEffect(() => {
    if (props.open) {
      wasOpen.current = true;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      releaseDialogFocus();
    }
  }, [props.open]);
  if (!everOpened.current) return null;
  if (theme === "futuristic") return <FuturisticPopup {...props} />;
  if (theme === "old") return <OldPopup {...props} />;
  return <ModernPopup {...props} />;
};

export default Popup;
