/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Pagination d'une liste filtrée : page courante bornée, retour en page 1 quand la recherche change, défilement en haut au changement de page.
 */

import { useEffect, useMemo, useRef, useState, type DependencyList } from "react";

export function usePagedList<T>(items: readonly T[], pageSize: number, resetOn: DependencyList) {
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement | null>(null);
  const previous = useRef<number | null>(null);

  useEffect(() => setPage(1), resetOn);

  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, pageCount);

  useEffect(() => {
    if (previous.current !== null && previous.current !== safePage) listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    previous.current = safePage;
  }, [safePage]);

  const visible = useMemo(() => items.slice((safePage - 1) * pageSize, safePage * pageSize), [items, safePage, pageSize]);
  return { visible, page: safePage, pageCount, setPage, listRef };
}
