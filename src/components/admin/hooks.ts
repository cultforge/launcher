/** Data loading, capability and debounce hooks for the admin console (non-component exports live here). */
import { useCallback, useEffect, useRef, useState } from "react";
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
