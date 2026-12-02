/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Taille / débit lisibles dans la langue courante de l'interface (o · Ko · Mo · Go · To ou B · KB · MB · GB · TB).
 */

import i18n, { languageOf } from "./index";
import { formatSize, formatSpeed } from "./format-size";

export const formatBytes = (bytes: number): string => formatSize(bytes, languageOf(i18n.language));
export const formatBytesPerSecond = (bytesPerSecond: number): string => formatSpeed(bytesPerSecond, languageOf(i18n.language));
