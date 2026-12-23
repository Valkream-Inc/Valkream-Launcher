/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * CurseForge list parsing and metadata/version lookup for the admin update assistant.
 */

import type { ModUpdate, ModUpdatesResult } from "@shared/types";
import { mapLimited, type LimitOptions } from "../../lib/net/limiter.js";
import { pickKey } from "../../lib/format/json-key.js";
import { parseCurseForgeFiles, type CurseForgeFileRef, CURSEFORGE_API, curseforgeDataOf } from "../install/providers/curseforge.js";
import type { JsonFetcher, ModsListResult } from "./mods-list.js";
import { sortByName } from "./mods-list.js";

const cleanLine = (line: string): string =>
  line.replace(/#.*/, "").trim().replace(/^[-*]\s+/, "").replace(/[",]/g, "").trim();

/** Lit des lignes projectId-fileId, un tableau JSON ou un manifeste exporté CurseForge. */
export const parseCurseForgeModList = (text: string, key?: string): CurseForgeFileRef[] => {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed: unknown = JSON.parse(trimmed);
    return parseCurseForgeFiles(key?.trim() ? pickKey(parsed, key.trim()) : parsed);
  }
  return parseCurseForgeFiles(trimmed.split(/\r?\n/).map(cleanLine).filter(Boolean));
};

interface CurseForgeMod {
  id?: number;
  name?: string;
  summary?: string;
  logo?: { url?: string };
  links?: { websiteUrl?: string };
}

interface CurseForgeFile {
  id?: number;
  fileDate?: string;
}

const dataArray = (value: unknown): unknown[] => {
  const data = (value as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? data : [];
};

const latestFile = (value: unknown): CurseForgeFile | undefined =>
  dataArray(value)
    .filter((item): item is CurseForgeFile => typeof item === "object" && item !== null && typeof (item as CurseForgeFile).id === "number")
    .sort((a, b) => {
      const dateDiff = Date.parse(b.fileDate ?? "") - Date.parse(a.fileDate ?? "");
      return (Number.isFinite(dateDiff) ? dateDiff : 0) || (b.id ?? 0) - (a.id ?? 0);
    })[0];

export const buildCurseForgeDisplay = async (
  refs: readonly CurseForgeFileRef[],
  fetchJson: JsonFetcher,
  onProgress?: (done: number, total: number) => void,
  limits?: LimitOptions,
): Promise<ModsListResult> => {
  let done = 0;
  const failed: ModsListResult["failed"] = [];
  const mods = await mapLimited(
    refs,
    async (ref) => {
      const id = String(ref.projectId);
      const display: ModsListResult["mods"][number] = {
        id,
        name: `CurseForge ${id}`,
      };
      try {
        const mod = curseforgeDataOf(await fetchJson(`${CURSEFORGE_API}/v1/mods/${ref.projectId}`)) as CurseForgeMod;
        if (typeof mod.name === "string" && mod.name.trim()) display.name = mod.name;
        if (typeof mod.summary === "string" && mod.summary.trim()) display.description = mod.summary;
        if (typeof mod.logo?.url === "string" && mod.logo.url.startsWith("https://")) display.icon = mod.logo.url;
        if (typeof mod.links?.websiteUrl === "string" && mod.links.websiteUrl.startsWith("https://")) display.link = mod.links.websiteUrl;
      } catch (error) {
        failed.push({ id, error: error instanceof Error ? error.message : String(error) });
      }
      onProgress?.(++done, refs.length);
      return display;
    },
    limits,
  );
  return { mods: sortByName(mods), failed };
};

export const checkCurseForgeModUpdates = async (
  refs: readonly CurseForgeFileRef[],
  fetchJson: JsonFetcher,
  onProgress?: (done: number, total: number) => void,
  limits?: LimitOptions,
): Promise<ModUpdatesResult> => {
  let done = 0;
  const failed: ModUpdatesResult["failed"] = [];
  const checked = await mapLimited(
    refs,
    async (ref): Promise<ModUpdate | null> => {
      const id = String(ref.projectId);
      try {
        const latest = latestFile(await fetchJson(`${CURSEFORGE_API}/v1/mods/${ref.projectId}/files?pageSize=50&index=0`));
        if (latest?.id === undefined) throw new Error("CurseForge n'a retourné aucun fichier");
        const latestId = String(latest.id);
        return { id, current: String(ref.fileId), latest: latestId, outdated: latestId !== String(ref.fileId) };
      } catch (error) {
        failed.push({ id, error: error instanceof Error ? error.message : String(error) });
        return null;
      } finally {
        onProgress?.(++done, refs.length);
      }
    },
    limits,
  );
  const mods = checked.filter((item): item is ModUpdate => item !== null);
  const latestById = new Map(mods.map((item) => [item.id, item.latest]));
  const updatedList = refs.map((ref) => `${ref.projectId}-${latestById.get(String(ref.projectId)) ?? ref.fileId}`);
  return { mods, failed, updatedList };
};
