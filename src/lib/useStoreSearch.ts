import { useCallback, useEffect, useRef, useState } from "react";
import * as modrinth from "@/backend/modrinth";
import { native } from "@/backend/tauri";
import { projects as sampleProjects } from "@/data/mock";
import type { Build, ProjectKind } from "@/data/types";
import { loadCategories, useCatalog } from "@/stores/catalog";
import { compat, isInstalled } from "./compat";

const PAGE = 24;

export interface StoreQuery {
  q: string;
  kind: ProjectKind;
  category: string | null;
  sort: modrinth.SortIndex;
  /** When set, only show what fits this build. */
  fitsBuild?: Build;
}

export interface StoreResults {
  ids: string[];
  total: number;
  /** Results that exist but were filtered out because they don't fit the build. */
  hidden: number;
  status: "loading" | "ready" | "error";
  source: "modrinth" | "sample";
  /** Why we fell back to the sample catalog. */
  error?: string;
  loadingMore: boolean;
  loadMore: () => void;
  retry: () => void;
}

/** Offline fallback: filter the bundled sample catalog locally. */
function sampleSearch(query: StoreQuery, installed: Set<string>) {
  const text = query.q.trim().toLowerCase();
  const ofKind = sampleProjects.filter((p) => p.kind === query.kind);
  let list = ofKind;
  if (text) list = list.filter((p) => `${p.title} ${p.author} ${p.summary} ${p.categories.join(" ")}`.toLowerCase().includes(text));
  if (query.category) list = list.filter((p) => p.categories.some((c) => c.toLowerCase() === query.category!.toLowerCase()));
  const before = list.length;
  if (query.fitsBuild && query.kind !== "modpack") list = list.filter((p) => compat(p, query.fitsBuild).ok || isInstalled(installed, p));
  if (query.sort === "downloads") list = [...list].sort((a, b) => b.downloads - a.downloads);
  else if (query.sort === "updated") list = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  return { ids: list.map((p) => p.id), total: list.length, hidden: before - list.length };
}

export function useStoreSearch(query: StoreQuery, installed: Set<string>): StoreResults {
  const [state, setState] = useState<Omit<StoreResults, "loadMore" | "retry">>({ ids: [], total: 0, hidden: 0, status: "loading", source: "modrinth", loadingMore: false });
  const [attempt, setAttempt] = useState(0);
  const put = useCatalog((s) => s.put);
  const fits = query.kind !== "modpack" ? query.fitsBuild : undefined;
  const key = JSON.stringify([query.q.trim(), query.kind, query.category, query.sort, fits?.id, fits?.mc, fits?.loader, attempt]);
  const installedRef = useRef(installed);
  installedRef.current = installed;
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
        // The desktop app never shows sample projects as if they were real: it shows the error.
        if (native) return setState({ ids: [], total: 0, hidden: 0, status: "error", source: "modrinth", error: (e as Error).message, loadingMore: false });
        const local = sampleSearch(queryRef.current, installedRef.current);
        setState({ ...local, status: "error", source: "sample", error: (e as Error).message, loadingMore: false });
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

/** Category names for a kind: live from Modrinth, or from the sample catalog offline. */
export function useCategories(kind: ProjectKind): string[] {
  const live = useCatalog((s) => s.categories[kind]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (live) return;
    loadCategories(kind).catch(() => setFailed(true));
  }, [kind, live]);
  if (live) return live;
  return failed && !native ? [...new Set(sampleProjects.filter((p) => p.kind === kind).flatMap((p) => p.categories))] : [];
}
