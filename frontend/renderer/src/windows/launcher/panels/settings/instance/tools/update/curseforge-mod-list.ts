/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Lecture et édition des références CurseForge projectId-fileId dans l'assistant admin.
 */

import { parseObject, stringifyJson } from "./linked-json";

export interface CurseForgeModRow {
  id: string;
  version: string;
}

const refFrom = (value: unknown): CurseForgeModRow | null => {
  if (typeof value === "string") {
    const match = /^([1-9]\d*)-([1-9]\d*)$/.exec(value.trim());
    return match && Number.isSafeInteger(Number(match[1])) && Number.isSafeInteger(Number(match[2]))
      ? { id: match[1], version: match[2] }
      : null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (item.required === false) return null;
  const projectId = item.projectID ?? item.projectId;
  const fileId = item.fileID ?? item.fileId;
  if (
    !/^[1-9]\d*$/.test(String(projectId ?? "")) ||
    !/^[1-9]\d*$/.test(String(fileId ?? "")) ||
    !Number.isSafeInteger(Number(projectId)) ||
    !Number.isSafeInteger(Number(fileId))
  ) return null;
  return { id: String(projectId), version: String(fileId) };
};

/** Lit liste, export JSON CurseForge ou manifest.json d'un export ZIP. */
export const curseForgeRowsFromValue = (value: unknown): CurseForgeModRow[] | null => {
  const files = Array.isArray(value)
    ? value
    : typeof value === "object" && value !== null && !Array.isArray(value) && Array.isArray((value as { files?: unknown }).files)
    ? (value as { files: unknown[] }).files
    : null;
  if (!files) return null;
  const rows: CurseForgeModRow[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const row = refFrom(file);
    if (!row) {
      if (typeof file === "object" && file !== null && !Array.isArray(file) && (file as { required?: unknown }).required === false) continue;
      return null;
    }
    if (seen.has(row.id)) return null;
    seen.add(row.id);
    rows.push(row);
  }
  return rows;
};

export const curseForgeRowsFromText = (text: string): CurseForgeModRow[] | null => {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      return curseForgeRowsFromValue(JSON.parse(trimmed) as unknown);
    } catch {
      return null;
    }
  }
  const rows: CurseForgeModRow[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const value = line.replace(/#.*/, "").trim().replace(/^[-*]\s+/, "").replace(/[",]/g, "").trim();
    if (!value) continue;
    const row = refFrom(value);
    if (!row || rows.some((existing) => existing.id === row.id)) return null;
    rows.push(row);
  }
  return rows;
};

/** Réécrit les fichiers d'un export tout en préservant ses autres propriétés. */
export const withCurseForgeFiles = (
  template: string | null,
  rows: readonly CurseForgeModRow[],
  version: string,
  fallbackName: string,
): string | null => {
  const data = template === null
    ? { manifestType: "minecraftModpack", manifestVersion: 1, name: fallbackName, version, files: [] as unknown[] }
    : parseObject(template);
  if (!data) return null;
  data.files = rows.map((row) => ({
    projectID: Number(row.id),
    fileID: Number(row.version),
    required: true,
  }));
  if ("version" in data) data.version = version;
  return stringifyJson(data);
};
