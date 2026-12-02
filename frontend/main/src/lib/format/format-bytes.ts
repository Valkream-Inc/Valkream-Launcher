/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Tailles et débits dans la langue courante du joueur (réglage de langue, voir `setErrorLanguage`).
 */

import { getErrorLanguage } from "../errors/localized-error.js";
import { formatSize, formatSpeed } from "./format-size.js";

export const formatBytes = (bytes: number): string => formatSize(bytes, getErrorLanguage());
export const formatBytesPerSecond = (bytesPerSecond: number): string => formatSpeed(bytesPerSecond, getErrorLanguage());
