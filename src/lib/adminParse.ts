/**
 * Reading the staff API's responses. Admin endpoints wrap their payloads
 * inconsistently (`{status, data}`, `{data: {items}}`, bare arrays, metrics
 * nested under `live`/`stats`…), so every section reads through these
 * helpers instead of trusting one shape. Ported from v2 `lib/adminClient.ts`,
 * `adminParse.ts` and `adminFormatters.ts`.
 */
import { ago } from "./format";

export type Rec = Record<string, unknown>;

export function asRecord(v: unknown): Rec | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
}

/** Unwrap `{ status, data }` envelopes. */
export function unwrapAdminData<T = unknown>(raw: unknown): T {
  const o = asRecord(raw);
  if (o && "data" in o) return o.data as T;
  return raw as T;
}

/** Peel common nested metric envelopes into one flat record (Overview, Auth, Chloe). */
export function unwrapAdminRecord(raw: unknown): Rec | null {
  let cur = asRecord(unwrapAdminData(raw)) ?? asRecord(raw);
  if (!cur) return null;
  for (const k of ["metrics", "live", "snapshot", "overview", "stats", "services", "auth", "result"]) {
    const nested = asRecord(cur[k]);
    if (!nested) continue;
    const usefulTop = ["uptime", "rpm", "aggregate", "pending", "providers", "logins_24h"].some((key) => key in cur!);
    if (!usefulTop) cur = { ...nested, ...cur };
  }
  return cur;
}

const ROW_KEYS = ["items", "rows", "results", "users", "guilds", "invites", "reports", "updates", "sessions", "entries", "limits", "notifications", "events", "records", "data"];

const onlyRecords = (list: unknown[]): Rec[] => list.filter((r): r is Rec => !!asRecord(r));

/** The list inside any of the usual envelopes. */
export function extractAdminRows(raw: unknown): Rec[] {
  const data = unwrapAdminData(raw);
  if (Array.isArray(data)) return onlyRecords(data);
  const o = asRecord(data);
  if (!o) return [];
  for (const k of ROW_KEYS) {
    const v = o[k];
    if (Array.isArray(v)) return onlyRecords(v);
    const inner = asRecord(v);
    if (inner) {
      for (const k2 of ROW_KEYS) if (Array.isArray(inner[k2])) return onlyRecords(inner[k2] as unknown[]);
    }
  }
  return [];
}

/** Cursor for list pagination (server `next_cursor` and friends). */
export function extractAdminCursor(raw: unknown): string | null {
  for (const o of [asRecord(unwrapAdminData(raw)), asRecord(raw)]) {
    if (!o) continue;
    for (const k of ["next_cursor", "cursor", "next", "continuation"]) {
      const c = o[k];
      if (typeof c === "string" && c.trim()) return c.trim();
    }
  }
  return null;
}

export function extractAdminTotal(raw: unknown): number | null {
  for (const o of [asRecord(raw), asRecord(unwrapAdminData(raw))]) {
    if (!o) continue;
    for (const k of ["total", "count", "total_count"]) if (typeof o[k] === "number") return o[k] as number;
  }
  return null;
}

/** First finite number under any of the alias keys (one nested level: value/count/ms/total). */
export function pickAdminNumber(row: Rec | null | undefined, keys: string[]): number | null {
  if (!row) return null;
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v))) return Number(v);
    const nested = asRecord(v);
    if (nested) {
      for (const nk of ["value", "count", "ms", "total"]) {
        const nv = nested[nk];
        if (typeof nv === "number" && Number.isFinite(nv)) return nv;
      }
    }
  }
  return null;
}

export function pickAdminString(row: Rec | null | undefined, keys: string[], fallback = "—"): string {
  if (!row) return fallback;
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (typeof v === "boolean") return v ? "yes" : "no";
  }
  return fallback;
}

export function pickAdminBool(row: Rec | null | undefined, keys: string[]): boolean | null {
  if (!row) return null;
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "boolean") return v;
    if (v === "true" || v === 1 || v === "1") return true;
    if (v === "false" || v === 0 || v === "0") return false;
  }
  return null;
}

/** A numeric series (sparklines): an array of numbers or of `{value|count|y}` rows. */
export function pickAdminSeries(row: Rec | null | undefined, keys: string[]): number[] {
  if (!row) return [];
  for (const k of keys) {
    const v = row[k];
    if (!Array.isArray(v)) continue;
    const out = v
      .map((p) => (typeof p === "number" ? p : pickAdminNumber(asRecord(p), ["value", "count", "y", "total"])))
      .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
    if (out.length > 1) return out;
  }
  return [];
}

export function stringList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : pickAdminString(asRecord(x), ["name", "id", "role", "provider"], ""))).filter(Boolean);
  if (typeof v === "string" && v.trim()) return v.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}

/** Id of a row under the usual aliases. */
export const rowId = (r: Rec, ...keys: string[]) => pickAdminString(r, [...keys, "id", "uuid"], "");

/** `/v1/admin/users/{id}` with params filled in (URI-encoded). */
export function fillAdminPath(template: string, params: Record<string, string>): string {
  let path = template;
  for (const [k, v] of Object.entries(params)) path = path.replace(`{${k}}`, encodeURIComponent(v));
  return path;
}

export type QueryInput = Record<string, string | number | boolean | null | undefined>;

export function buildAdminQuery(q?: QueryInput): Record<string, string> | undefined {
  if (!q) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined && v !== "") out[k] = String(v);
  return Object.keys(out).length ? out : undefined;
}

/* ---------------------------------------------------------------- formatting */

export function toTime(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  if (typeof v === "string" && v.trim()) {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return t;
  }
  return null;
}

/** "5m ago" for an ISO string or epoch (s or ms); the raw value if it doesn't parse. */
export function relTime(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  const t = toTime(v);
  if (t === null) return String(v);
  return t > Date.now() + 60_000 ? `in ${until(t)}` : ago(t);
}

function until(t: number): string {
  const d = t - Date.now();
  const m = Math.round(d / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export function fullTime(v: unknown): string {
  const t = toTime(v);
  return t === null ? "—" : new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function userDisplayName(r: Rec | null | undefined): string {
  if (!r) return "Unknown";
  const name = pickAdminString(r, ["display_name", "username", "name", "handle_name", "handle"], "");
  if (name) return name;
  const id = rowId(r, "user_id");
  return id ? id.slice(0, 10) : "Unknown";
}

export function userHandle(r: Rec | null | undefined): string {
  return pickAdminString(r, ["handle_name", "handle", "username", "name"], "").replace(/^@/, "");
}

export function shortId(id: string, len = 10): string {
  return id.length <= len ? id : `${id.slice(0, len)}…`;
}

export function formatCell(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return v.toLocaleString();
  if (typeof v === "string") return v.length > 80 ? `${v.slice(0, 77)}…` : v;
  return JSON.stringify(v);
}

/* --------------------------------------------------------------- capability */

export type CapabilityBadge = "active" | "needs-step-up" | "expired" | "relogin";

export function capabilityBadge(o: { active: boolean; expiresAt: number | null; fresh: boolean | null; now?: number }): CapabilityBadge {
  const now = o.now ?? Date.now();
  const expired = o.expiresAt !== null && o.expiresAt <= now;
  if (o.active && !expired) return "active";
  if (o.fresh === false) return "relogin";
  if (expired) return "expired";
  return "needs-step-up";
}
