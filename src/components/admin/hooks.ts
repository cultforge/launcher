/** Data loading and capability hooks for the admin console (non-component exports live here). */
import { useCallback, useEffect, useRef, useState } from "react";
import { capabilityBadge } from "@/lib/adminParse";
import { useNow } from "@/lib/hooks";
import { capabilityLive, useAdmin } from "@/stores/admin";

export type Tone = "ok" | "warn" | "bad" | "neutral" | "info" | "accent";

/** "ok" / "degraded" / "down" style strings → tone. */
export function toneOf(status: string): Tone {
  const s = status.toLowerCase();
  if (/^(ok|up|healthy|active|done|success|green|listed|true|yes)$/.test(s)) return "ok";
  if (/(degraded|warn|slow|pending|running|queued|partial)/.test(s)) return "warn";
  if (/(down|fail|error|err|red|banned|revoked)/.test(s)) return "bad";
  return "neutral";
}

/* -------------------------------------------------------------- data loads */

export const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Load on mount and whenever `key` changes; stale answers are dropped. */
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
  return { data, loading, error, reload, setData };
}

export function useCapability() {
  const active = useAdmin((s) => s.capabilityActive);
  const expiresAt = useAdmin((s) => s.capabilityExpiresAt);
  const fresh = useAdmin((s) => s.hints?.freshEnough ?? null);
  const now = useNow(15_000);
  const state = capabilityBadge({ active, expiresAt, fresh, now });
  const left = state === "active" && expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / 60_000)) : null;
  return { state, live: capabilityLive({ capabilityActive: active, capabilityExpiresAt: expiresAt }, now), left, expiresAt };
}

