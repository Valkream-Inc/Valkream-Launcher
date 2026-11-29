/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Sortie console de DepotDownloader : nettoyage, détection des lignes du QR code et conversion en grille.
 */

import { isQrLine } from "../../../../../../i18n/qr-block";

/** Nettoie les séquences ANSI et les caractères de remplacement sans déclencher no-control-regex. */
const ESC = String.fromCharCode(0x1b);
const ANSI_ESCAPE_REGEX = new RegExp(`${ESC}\\[[0-9;]*[A-Za-z]`, "g");

export const sanitizeTerminalLine = (raw: string): string =>
  raw
    .replace(ANSI_ESCAPE_REGEX, "")
    .replace(/\uFFFD/g, " ")
    .replace(/\r/g, "");

/** Détection de secours si une ligne appartient à un QR code console. */
export const isQrLineFallback = (line: string): boolean => {
  const trimmed = line.trim();
  if (trimmed.length < 10) return false;
  return /^[█▀▄▌▐■□#\s]+$/.test(line) && /[█▀▄▌▐■#]/.test(line);
};

/** Conversion de secours des blocs console (demi-blocs ou blocs pleins) en grille booléenne. */
export const parseQrFallback = (lines: string[]): boolean[][] | null => {
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length < 10) return null;

  const hasHalfBlocks = nonEmpty.some((l) => /[▀▄]/.test(l));
  const maxWidth = Math.max(...nonEmpty.map((l) => l.length));
  const grid: boolean[][] = [];

  for (const rawLine of nonEmpty) {
    const line = rawLine.padEnd(maxWidth, " ");
    if (hasHalfBlocks) {
      const topRow: boolean[] = [];
      const bottomRow: boolean[] = [];
      for (const ch of line) {
        if (ch === "█" || ch === "#") {
          topRow.push(true);
          bottomRow.push(true);
        } else if (ch === "▀") {
          topRow.push(true);
          bottomRow.push(false);
        } else if (ch === "▄") {
          topRow.push(false);
          bottomRow.push(true);
        } else {
          topRow.push(false);
          bottomRow.push(false);
        }
      }
      grid.push(topRow, bottomRow);
    } else {
      grid.push(
        Array.from(line, (ch) => ch === "█" || ch === "#" || ch === "■"),
      );
    }
  }

  return grid;
};

/** Normalise une grille booléenne pour garantir une largeur uniforme. */
export const normalizeGrid = (
  grid: boolean[][] | null | undefined,
): boolean[][] | null => {
  if (!grid || grid.length === 0) return null;
  const maxCols = Math.max(...grid.map((row) => row.length));
  if (maxCols === 0) return null;
  return grid.map((row) =>
    Array.from({ length: maxCols }, (_, x) => Boolean(row[x])),
  );
};

/** Rogne les lignes et colonnes entièrement vides (false) autour de la grille. */
export const trimGrid = (grid: boolean[][]): boolean[][] => {
  if (grid.length === 0 || grid[0].length === 0) return grid;

  let top = 0;
  let bottom = grid.length - 1;
  let left = 0;
  let right = grid[0].length - 1;

  while (top <= bottom && grid[top].every((cell) => !cell)) top++;
  while (bottom >= top && grid[bottom].every((cell) => !cell)) bottom--;

  while (
    left <= right &&
    grid.slice(top, bottom + 1).every((row) => !row[left])
  ) {
    left++;
  }
  while (
    right >= left &&
    grid.slice(top, bottom + 1).every((row) => !row[right])
  ) {
    right--;
  }

  if (top > bottom || left > right) return grid;

  return grid.slice(top, bottom + 1).map((row) => row.slice(left, right + 1));
};

/** Ligne appartenant au QR code de connexion (format du launcher ou blocs console). */
export const isAnyQrLine = (line: string): boolean => isQrLine(line) || isQrLineFallback(line);

/** Découpe une sortie brute en lignes propres, vides ignorées. */
export const cleanLines = (raw: string): string[] =>
  sanitizeTerminalLine(raw)
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);

