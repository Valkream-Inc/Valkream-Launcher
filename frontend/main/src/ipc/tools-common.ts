/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides communes aux IPC des outils admin : fenêtre de dialogue et lecture des motifs d'exclusion.
 */

import { BrowserWindow } from "electron";

/** Fenêtre parente des dialogues (celle qui a le focus, sinon la première). */
export const window = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

/** Liste de motifs `to_ignore` reçue du renderer : textes non vides. */
export const patterns = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map(String)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
