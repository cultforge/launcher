/** Data loading, capability and keyboard hooks for the admin console (non-component exports live here). */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { capabilityBadge } from "@/lib/adminParse";
import { useNow } from "@/lib/hooks";
import { capabilityLive, useAdmin } from "@/stores/admin";

export type Tone = "ok" | "warn" | "bad" | "neutral" | "info" | "accent";

/** "ok" / "degraded" / "down" style strings → tone. */
export function toneOf(status: string): Tone {
  const s = status.toLowerCase();
  if (/^(ok|up|healthy|active|done|success|green|listed|true|yes|operational)$/.test(s)) return "ok";
  if (/(degraded|warn|slow|pending|running|queued|partial)/.test(s)) return "warn";
  if (/(down|fail|error|err|red|banned|revoked|outage)/.test(s)) return "bad";
  return "neutral";
}

export const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** One-off load that isn't shared (report detail). Stale answers are dropped. */
export function useAdminLoad<T>(load: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await loadRef.current();
      if (n === seq.current) setData(d);
    } catch (e) {
      if (n === seq.current) setError(message(e, "Request failed"));
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [key, reload]);
  return { data, loading, error, reload };
}

export function useCapability(tick = 15_000) {
  const active = useAdmin((s) => s.capabilityActive);
  const expiresAt = useAdmin((s) => s.capabilityExpiresAt);
  const since = useAdmin((s) => s.capabilitySince);
  const fresh = useAdmin((s) => s.hints?.freshEnough ?? null);
  const now = useNow(tick);
  const state = capabilityBadge({ active, expiresAt, fresh, now });
  const msLeft = state === "active" && expiresAt ? Math.max(0, expiresAt - now) : null;
  const left = msLeft !== null ? Math.ceil(msLeft / 60_000) : null;
  const span = expiresAt && since ? Math.max(1, expiresAt - since) : null;
  const fraction = msLeft !== null && span ? Math.min(1, msLeft / span) : state === "active" ? 1 : 0;
  return { state, live: capabilityLive({ capabilityActive: active, capabilityExpiresAt: expiresAt }, now), left, msLeft, fraction, expiresAt };
}

/** Value that settles after `ms` without changes (search boxes). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * j/k (and arrows) move through a list, Enter opens, x toggles selection.
 * Active only while focus is inside `ref` and not in a text field.
 */
export function useListKeys(
  ref: RefObject<HTMLElement | null>,
  count: number,
  handlers: { onOpen?: (i: number) => void; onToggle?: (i: number) => void },
) {
  const [active, setActive] = useState(-1);
  const h = useRef(handlers);
  const cur = useRef(active);
  useEffect(() => {
    h.current = handlers;
    cur.current = active;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setActive((a) => Math.min(count - 1, a + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => Math.max(0, a - 1));
      } else if (e.key === "Enter" && t === el) {
        const a = cur.current;
        if (a >= 0 && a < count) h.current.onOpen?.(a);
      } else if (e.key === "x") {
        const a = cur.current;
        if (a >= 0 && a < count) h.current.onToggle?.(a);
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [ref, count]);
  // Keep the cursor inside the list when it shrinks.
  const clamped = active >= count ? count - 1 : active;
  return { active: clamped, setActive };
}
