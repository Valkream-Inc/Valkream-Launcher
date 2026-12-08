/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { createContext, useContext, useEffect, useState } from "react";

import type { PanelId } from "../../../types/panels.types";
import type {
  PanelsContextValue,
  PanelsProviderProps,
} from "./panels.context.types";

export const PanelsContext = createContext<PanelsContextValue | undefined>(undefined);
export const usePanels = (): PanelsContextValue => {
  const ctx = useContext(PanelsContext);
  if (!ctx)
    throw new Error("usePanels doit être utilisé dans un PanelsProvider");
  return ctx;
};

export const PanelsProvider = ({ children }: PanelsProviderProps) => {
  const [activePanel, setActivePanel] = useState<PanelId>("choose-games");

  useEffect(() => {
    const loadSettings = async () => {
      // Premier lancement : le dossier d'installation des jeux est demandé avant tout
      const root = await window.electron_API.getGamesRoot();
      if (root.needsChoice) return setActivePanel("choose-games-root");
      const betaEnabled = await window.electron_API.getSettings("betaEnabled");
      if (betaEnabled) setActivePanel("info-beta-test");
    };

    loadSettings();
  }, []);

  // Échap = retour : réglages → accueil → choix du jeu. Ignoré si un popup est ouvert (il gère Échap lui-même)
  // ou si le joueur tape dans un champ.
  useEffect(() => {
    const back: Partial<Record<PanelId, PanelId>> = { settings: "home", home: "choose-games" };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector('[role="dialog"], [role="presentation"].MuiPopover-root, [role="listbox"]')) return;
      const previous = back[activePanel];
      if (previous) setActivePanel(previous);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activePanel]);

  const changePanel = (PanelsId: PanelId) => {
    setActivePanel(PanelsId);
  };

  const contextValue: PanelsContextValue = {
    activePanel,
    changePanel,
  };

  return (
    <PanelsContext.Provider value={contextValue}>
      {children}
    </PanelsContext.Provider>
  );
};
