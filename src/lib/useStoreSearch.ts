import { useCallback, useEffect, useRef, useState } from "react";
import * as modrinth from "@/backend/modrinth";
import type { Build, ProjectKind } from "@/data/types";
import { loadCategories, useCatalog } from "@/stores/catalog";

const PAGE = 24;

export interface StoreQuery {
  q: string;
  kind: ProjectKind;
  category: string | null;
  sort: modrinth.SortIndex;
  /** When set, only show what fits this build. */
  fitsBuild?: Pick<Build, "id" | "mc" | "loader">;
}

export interface StoreResults {
  ids: string[];
  total: number;
  /** Results that exist but were filtered out because they don't fit the build. */
  hidden: number;
  status: "loading" | "ready" | "error";
  source: "modrinth";
  /** Why the search failed. */
  error?: string;
  loadingMore: boolean;
  loadMore: () => void;
  retry: () => void;
}

export function useStoreSearch(query: StoreQuery): StoreResults {
  const [state, setState] = useState<Omit<StoreResults, "loadMore" | "retry">>({ ids: [], total: 0, hidden: 0, status: "loading", source: "modrinth", loadingMore: false });
  const [attempt, setAttempt] = useState(0);
  const put = useCatalog((s) => s.put);
  const fits = query.kind !== "modpack" ? query.fitsBuild : undefined;
  const key = JSON.stringify([query.q.trim(), query.kind, query.category, query.sort, fits?.id, fits?.mc, fits?.loader, attempt]);
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    const ctl = new AbortController();
    setState((s) => ({ ...s, status: "loading" }));
    const base = { query: query.q.trim(), kind: query.kind, category: query.category, sort: query.sort };
    // Vanilla builds can't run mods, so a "fits" search for mods is empty by definition.
    const impossible = fits && query.kind === "mod" && fits.loader === "vanilla";
    const timer = setTimeout(async () => {
      try {
        const [filtered, all] = await Promise.all([
          impossible ? Promise.resolve({ projects: [], total: 0 }) : modrinth.search({ ...base, loader: fits?.loader, mc: fits?.mc, limit: PAGE }, ctl.signal),
          fits ? modrinth.search({ ...base, limit: 1 }, ctl.signal) : Promise.resolve(null),
        ]);
        put(filtered.projects);
        setState({
          ids: filtered.projects.map((p) => p.id),
          total: filtered.total,
          hidden: all ? Math.max(0, all.total - filtered.total) : 0,
          status: "ready",
          source: "modrinth",
          loadingMore: false,
        });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setState({ ids: [], total: 0, hidden: 0, status: "error", source: "modrinth", error: (e as Error).message, loadingMore: false });
      }
    }, query.q ? 220 : 0);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
    // `key` captures every input that changes the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const loadMore = useCallback(() => {
    const s = stateRef.current;
    if (s.loadingMore || s.status !== "ready" || s.source !== "modrinth" || s.ids.length >= s.total) return;
    const q = queryRef.current;
    const f = q.kind !== "modpack" ? q.fitsBuild : undefined;
    setState((cur) => ({ ...cur, loadingMore: true }));
    modrinth
      .search({ query: q.q.trim(), kind: q.kind, category: q.category, sort: q.sort, loader: f?.loader, mc: f?.mc, offset: s.ids.length, limit: PAGE })
      .then((page) => {
        put(page.projects);
        setState((cur) => ({ ...cur, ids: [...new Set([...cur.ids, ...page.projects.map((p) => p.id)])], loadingMore: false }));
      })
      .catch(() => setState((cur) => ({ ...cur, loadingMore: false })));
  }, [put]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, loadMore, retry };
}

/** Category names for a kind, live from Modrinth (none when it can't be reached). */
export function useCategories(kind: ProjectKind): string[] {
  const live = useCatalog((s) => s.categories[kind]);
  useEffect(() => {
    if (live) return;
    loadCategories(kind).catch(() => {});
  }, [kind, live]);
  return live ?? [];
}
