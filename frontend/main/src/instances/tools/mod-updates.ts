/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil admin « mises à jour d'un modpack » : compare chaque `Auteur-Nom-Version` d'une liste
 * à la dernière version publiée sur Thunderstore / Hexium, et produit la liste mise à jour.
 */

import type { ModUpdate, ModUpdatesResult } from "@shared/types";
import { mapLimited, type LimitOptions } from "../../lib/net/limiter.js";
import type { JsonFetcher, ModRef } from "./mods-list.js";

/** Vrai quand `latest` est strictement plus récente que `current` (versions x.y.z ; sinon simple différence). */
export const isOutdated = (current: string, latest: string): boolean => {
  const parse = (value: string) => /^\d+(\.\d+)*$/.test(value) ? value.split(".").map(Number) : null;
  const a = parse(current);
  const b = parse(latest);
  if (!a || !b) return current !== latest;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
};

export const checkModUpdates = async (
  refs: readonly ModRef[],
  fetchJson: JsonFetcher,
  apiUrl = "https://thunderstore.io",
  onProgress?: (done: number, total: number) => void,
  limits?: LimitOptions,
): Promise<ModUpdatesResult> => {
  const base = apiUrl.replace(/\/+$/, "");
  let done = 0;
  const failed: ModUpdatesResult["failed"] = [];
  const checked = await mapLimited(
    refs,
    async (ref): Promise<ModUpdate | null> => {
      const id = `${ref.author}-${ref.name}`;
      try {
        const info = (await fetchJson(
          `${base}/api/experimental/package/${encodeURIComponent(ref.author)}/${encodeURIComponent(ref.name)}/`,
        )) as { latest?: { version_number?: string } };
        const latest = info.latest?.version_number;
        if (!latest) throw new Error("version introuvable");
        return { id, current: ref.version, latest, outdated: isOutdated(ref.version, latest) };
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
  const updatedList = refs
    .map((ref) => {
      const found = mods.find((item) => item.id === `${ref.author}-${ref.name}`);
      return `${ref.author}-${ref.name}-${found?.outdated ? found.latest : ref.version}`;
    });
  return { mods, failed, updatedList };
};
