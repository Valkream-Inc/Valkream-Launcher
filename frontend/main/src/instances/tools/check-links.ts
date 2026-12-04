/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil admin « Publier » : vérifie que les liens d'un latest.yml répondent avant publication.
 * Liens relevés : `content` de chaque entrée (lien, ou table par plateforme, ou liste de liens) ; les données
 * inline (manifeste de hash) et les liens `data:` sont ignorés. Module pur : le réseau est injecté.
 */

import type { ToolsLinkCheck } from "@shared/types";

import { isObject } from "../../lib/format/guards.js";
import { classifyLink, resolveLinkUrl } from "../remote/link.js";

export interface LinkRef {
  /** `palier.entrée` */
  entry: string;
  link: string;
}

const linksIn = (value: unknown, out: string[]): void => {
  if (typeof value === "string") {
    const kind = classifyLink(value);
    if (kind === "url" || kind === "relative") out.push(value.trim());
  } else if (Array.isArray(value)) value.forEach((item) => linksIn(item, out));
  else if (isObject(value)) Object.values(value).forEach((item) => linksIn(item, out));
};

/** Liens de téléchargement déclarés par les entrées (sans doublon par entrée). */
export const collectLinks = (release: unknown): LinkRef[] => {
  const refs: LinkRef[] = [];
  if (!isObject(release)) return refs;
  for (const [tier, entries] of Object.entries(release)) {
    if (!isObject(entries)) continue;
    for (const [name, entry] of Object.entries(entries)) {
      if (!isObject(entry)) continue;
      const found: string[] = [];
      linksIn(entry.content, found);
      for (const link of new Set(found)) refs.push({ entry: `${tier}.${name}`, link });
    }
  }
  return refs;
};

export type Probe = (url: string) => Promise<{ status?: number; error?: string }>;

/** Vérifie les liens (quelques requêtes à la fois, une seule par URL) ; l'ordre des entrées est conservé. */
export const checkLinks = async (
  refs: LinkRef[],
  baseUrl: string,
  probe: Probe,
  concurrency = 4,
): Promise<ToolsLinkCheck[]> => {
  const cache = new Map<string, Promise<{ status?: number; error?: string }>>();
  const results: ToolsLinkCheck[] = new Array(refs.length);
  let next = 0;
  const worker = async () => {
    while (next < refs.length) {
      const index = next++;
      const { entry, link } = refs[index];
      let url: string;
      try {
        url = resolveLinkUrl(link, baseUrl);
      } catch (error) {
        results[index] = { entry, link, url: link, ok: false, error: error instanceof Error ? error.message : String(error) };
        continue;
      }
      if (!cache.has(url)) cache.set(url, probe(url));
      const outcome = await cache.get(url)!;
      const ok = outcome.status !== undefined && outcome.status >= 200 && outcome.status < 300;
      results[index] = { entry, link, url, ok, status: outcome.status, error: ok ? undefined : outcome.error ?? `HTTP ${outcome.status}` };
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, refs.length) }, worker));
  return results;
};

/** Sonde réseau : HEAD, puis GET d'un octet si le serveur refuse HEAD. */
export const httpProbe: Probe = async (url) => {
  const attempt = async (init: RequestInit) => {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    void response.body?.cancel();
    return response.status;
  };
  try {
    let status = await attempt({ method: "HEAD" });
    if (status === 405 || status === 501) status = await attempt({ method: "GET", headers: { Range: "bytes=0-0" } });
    return { status };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};
