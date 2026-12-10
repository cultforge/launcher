/**
 * Shared, keyed cache for staff reads. Widgets, nav badges and pages that need
 * the same endpoint share one request. Everything is dropped the moment the
 * admin gate closes (sign-out, account switch, failed whoami), and answers
 * that were in flight at that moment are ignored (epoch counter).
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useAdmin } from "@/stores/admin";

export interface Res<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** When the data last arrived (ms). */
  at: number | null;
}

const EMPTY: Res<never> = { data: null, error: null, loading: true, at: null };
const IDLE: Res<never> = { data: null, error: null, loading: false, at: null };

const entries = new Map<string, Res<unknown>>();
const loaders = new Map<string, () => Promise<unknown>>();
const inflight = new Map<string, number>();
const subs = new Map<string, Set<() => void>>();
let epoch = 0;
let seq = 0;

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : "Request failed");

function put(key: string, patch: Partial<Res<unknown>>) {
  entries.set(key, { ...(entries.get(key) ?? EMPTY), ...patch });
  subs.get(key)?.forEach((f) => f());
}

/** (Re)load one key with its registered loader. */
export function fetchResource(key: string): Promise<void> {
  const load = loaders.get(key);
  if (!load || useAdmin.getState().isAdmin !== true) return Promise.resolve();
  const n = ++seq;
  const ep = epoch;
  inflight.set(key, n);
  put(key, { loading: true });
  return load().then(
    (data) => {
      if (ep !== epoch || inflight.get(key) !== n) return;
      put(key, { data, error: null, loading: false, at: Date.now() });
    },
    (e) => {
      if (ep !== epoch || inflight.get(key) !== n) return;
      put(key, { error: errText(e), loading: false });
    },
  );
}

/** Reload every cached key starting with one of the prefixes (after a change). */
export function invalidate(...prefixes: string[]) {
  for (const key of [...entries.keys()]) {
    if (!prefixes.some((p) => key === p || key.startsWith(`${p}:`))) continue;
    if (subs.get(key)?.size) void fetchResource(key);
    else entries.delete(key);
  }
}

/** Peek at a cached value without subscribing (palette, derived counts). */
export const peek = <T,>(key: string): T | null => (entries.get(key)?.data as T | undefined) ?? null;

function clearAll() {
  epoch++;
  entries.clear();
  loaders.clear();
  inflight.clear();
  for (const set of subs.values()) set.forEach((f) => f());
}

useAdmin.subscribe((s, prev) => {
  if (prev.isAdmin === true && s.isAdmin !== true) clearAll();
});

/**
 * Subscribe to a keyed staff read. `key === null` disables it.
 * `maxAge` (ms): reuse a cached answer younger than this on mount.
 * `poll` (ms): reload while mounted.
 */
export function useResource<T>(key: string | null, load: () => Promise<T>, opts: { maxAge?: number; poll?: number } = {}) {
  const { maxAge = 30_000, poll } = opts;
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const subscribe = useCallback(
    (cb: () => void) => {
      if (!key) return () => {};
      let set = subs.get(key);
      if (!set) subs.set(key, (set = new Set()));
      set.add(cb);
      return () => {
        set.delete(cb);
      };
    },
    [key],
  );
  const snap = useSyncExternalStore(subscribe, () => (key ? (entries.get(key) ?? EMPTY) : IDLE)) as Res<T>;

  useEffect(() => {
    if (!key) return;
    loaders.set(key, () => loadRef.current());
    const e = entries.get(key);
    const fresh = e && e.at !== null && Date.now() - e.at < maxAge;
    if (!e || (!e.loading && !fresh)) void fetchResource(key);
  }, [key, maxAge]);

  useEffect(() => {
    if (!key || !poll) return;
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchResource(key);
    }, poll);
    return () => window.clearInterval(id);
  }, [key, poll]);

  const reload = useCallback(() => (key ? fetchResource(key) : Promise.resolve()), [key]);
  return { ...snap, reload };
}
