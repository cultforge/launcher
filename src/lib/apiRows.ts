/**
 * Small readers for the CultForge API's JSON rows (servers, CultAgent nodes,
 * party lobbies). The API answers `{ status, data }`; `data` may be an object,
 * a list or null.
 */
export type Row = Record<string, unknown>;

/** `data` of an envelope (or the value itself when there is no envelope). */
export function dataOf(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "data" in raw) return (raw as Row).data;
  return raw;
}

export const asRow = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

/** The record inside `{ status, data: {...} }`, or null. */
export function recordOf(raw: unknown): Row | null {
  const d = dataOf(raw);
  return d && typeof d === "object" && !Array.isArray(d) ? (d as Row) : null;
}

/** The list inside `{ status, data: [...] }`. */
export function listOf(raw: unknown): Row[] {
  const d = dataOf(raw);
  if (Array.isArray(d)) return d.filter((x): x is Row => !!x && typeof x === "object");
  return [];
}

export const text = (o: Row, ...keys: string[]): string => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
};

export function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Server times are ISO strings, sometimes without a zone (UTC). */
export function time(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string" || !v.trim()) return undefined;
  const s = v.trim();
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isFinite(t) ? t : undefined;
}

export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : []);

export const errText = (e: unknown, fallback = "Something went wrong"): string => (e instanceof Error && e.message ? e.message : typeof e === "string" && e ? e : fallback);

/** HTTP status of a SidecarError (or 0). */
export const statusOf = (e: unknown): number => (e && typeof e === "object" && typeof (e as { status?: unknown }).status === "number" ? (e as { status: number }).status : 0);

/** "host" or "host:port" (port left out when it is 25565). */
export function hostPort(address: string, port?: number): string {
  const a = address.trim();
  if (!a || a.includes(":")) return a;
  return port && port !== 25565 ? `${a}:${port}` : a;
}

/** Gen3 server ids are `scope:rawId` on desktop; the preview uses plain ids. */
export const rawServerId = (id: string): string => (id.includes(":") ? id.slice(id.indexOf(":") + 1) : id);
