/**
 * Every staff read the console shows, as shared resources with stable keys,
 * plus the parsing that turns loose responses into what the widgets draw.
 * Keys are prefixes for `invalidate()`: users, guilds, invites, audit,
 * limits, reports, notices, updates, live, services, auth, chloe, quota.
 */
import { useEffect } from "react";
import { adminApi } from "@/lib/adminApi";
import {
  asRecord,
  extractAdminCursor,
  extractAdminRows,
  extractAdminTotal,
  pickAdminBool,
  pickAdminNumber,
  pickAdminSeries,
  pickAdminString,
  rowId,
  stringList,
  toTime,
  unwrapAdminData,
  unwrapAdminRecord,
  type Rec,
} from "@/lib/adminParse";
import { useAdmin, type AdminEntity } from "@/stores/admin";
import { useResource } from "./resource";

/* ------------------------------------------------------------------- deltas */

export interface DeltaSpec {
  /** Relative change, e.g. 0.12 = +12 %. */
  value: number;
  /** Which direction is good news. */
  good: "up" | "down" | "none";
  basis: string;
}

/** Relative change of the last value against the mean of the rest. */
export function deltaOf(series: number[], basis: string, good: DeltaSpec["good"]): DeltaSpec | undefined {
  if (series.length < 4) return undefined;
  const rest = series.slice(0, -1);
  const mean = rest.reduce((a, b) => a + b, 0) / rest.length;
  if (!mean) return undefined;
  return { value: (series[series.length - 1] - mean) / mean, good, basis };
}

/* ------------------------------------------------------------------ metrics */

export interface LivePoint {
  at: number;
  rpm: number | null;
  p95: number | null;
  db: number | null;
  ws: number | null;
  e5xx: number | null;
}

/** What the console saw on each poll since it opened (for sparklines of metrics the API sends no history for). */
let history: LivePoint[] = [];
useAdmin.subscribe((s, prev) => {
  if (prev.isAdmin === true && s.isAdmin !== true) history = [];
});
export const liveHistory = () => history;

export interface Live {
  rec: Rec | null;
  uptime: string;
  rpm: number | null;
  rpmSeries: number[];
  e5xx: number | null;
  p95: number | null;
  db: number | null;
  ws: number | null;
  history: LivePoint[];
}

async function loadLive(): Promise<Live> {
  const rec = unwrapAdminRecord(await adminApi.metricsLive());
  const n = (keys: string[]) => pickAdminNumber(rec, keys);
  const point: LivePoint = {
    at: Date.now(),
    rpm: n(["rpm", "requests_per_minute", "requests_per_min"]),
    p95: n(["latency_p95_ms", "p95_ms", "api_p95_ms"]),
    db: n(["db_ping_ms", "db_ms", "database_ping_ms"]),
    ws: n(["ws_connections", "websocket_connections", "realtime_connections"]),
    e5xx: n(["errors_5xx", "5xx", "http_5xx"]),
  };
  history = [...history, point].slice(-40);
  const secs = n(["uptime_seconds", "uptime_s"]);
  return {
    rec,
    uptime: pickAdminString(rec, ["uptime_human", "uptime"], "") || (secs !== null ? humanSecs(secs) : "—"),
    rpm: point.rpm,
    rpmSeries: pickAdminSeries(rec, ["rpm_series", "rpm_history", "series"]),
    e5xx: point.e5xx,
    p95: point.p95,
    db: point.db,
    ws: point.ws,
    history,
  };
}

export function humanSecs(s: number): string {
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export interface Service {
  name: string;
  status: string;
  latency: number | null;
  note: string;
}

export interface Services {
  aggregate: string;
  list: Service[];
}

async function loadServices(): Promise<Services> {
  const svc = unwrapAdminRecord(await adminApi.metricsServices());
  const list: Service[] = [];
  for (const [k, v] of Object.entries(svc ?? {})) {
    const r = asRecord(v);
    if (r) list.push({ name: k, status: pickAdminString(r, ["status", "state", "health"]), latency: pickAdminNumber(r, ["latency_ms", "ms", "p95_ms", "ping_ms"]), note: pickAdminString(r, ["note", "message", "detail"], "") });
    else if (typeof v === "string" && /_status$/.test(k)) list.push({ name: k.replace(/_status$/, ""), status: v, latency: null, note: "" });
  }
  return { aggregate: pickAdminString(svc, ["aggregate", "status", "state"], list.some((s) => !/^(ok|up|healthy)$/i.test(s.status)) ? "degraded" : list.length ? "ok" : "—"), list };
}

export interface Provider {
  name: string;
  logins: number | null;
  status: string;
}

export interface AuthOverview {
  rec: Rec | null;
  sessions: number | null;
  accounts: number | null;
  logins: number | null;
  failures: number | null;
  freshness: string;
  series: number[];
  providers: Provider[];
}

async function loadAuth(): Promise<AuthOverview> {
  const o = unwrapAdminRecord(await adminApi.authOverview());
  const p = o?.providers;
  let providers: Provider[] = [];
  if (Array.isArray(p)) {
    providers = p.map((item) => {
      if (typeof item === "string") return { name: item, logins: null, status: "" };
      const r = asRecord(item);
      return { name: pickAdminString(r, ["name", "id", "provider"]), logins: pickAdminNumber(r, ["logins_24h", "logins", "count"]), status: pickAdminString(r, ["status", "state"], "") };
    });
  } else if (asRecord(p)) {
    providers = Object.entries(asRecord(p)!).map(([name, v]) => ({ name, logins: typeof v === "number" ? v : null, status: typeof v === "string" ? v : "" }));
  }
  return {
    rec: o,
    sessions: pickAdminNumber(o, ["active_sessions", "sessions", "session_count"]),
    accounts: pickAdminNumber(o, ["users", "user_count", "accounts"]),
    logins: pickAdminNumber(o, ["logins_24h", "logins", "successful_logins_24h"]),
    failures: pickAdminNumber(o, ["failures_24h", "failures", "failed_logins_24h"]),
    freshness: pickAdminString(o, ["freshness", "status", "state"]),
    series: pickAdminSeries(o, ["logins_series", "series", "logins_by_hour"]),
    providers,
  };
}

export interface ChloeOverview {
  rec: Rec | null;
  pending: number | null;
  active: number | null;
  users: number | null;
  quotaTotal: number | null;
  quotaHits: number | null;
  today: number | null;
  series: number[];
}

async function loadChloe(): Promise<ChloeOverview> {
  const o = unwrapAdminRecord(await adminApi.chloeOverview());
  return {
    rec: o,
    pending: pickAdminNumber(o, ["pending", "pending_actions", "queue"]),
    active: pickAdminNumber(o, ["active", "active_actions"]),
    users: pickAdminNumber(o, ["users", "user_count", "active_users"]),
    quotaTotal: pickAdminNumber(o, ["quota_total", "total_quota"]),
    quotaHits: pickAdminNumber(o, ["quota_hits", "quota_exceeded"]),
    today: pickAdminNumber(o, ["actions_today", "actions", "action_count"]),
    series: pickAdminSeries(o, ["actions_series", "series"]),
  };
}

/* -------------------------------------------------------------------- lists */

export type UserFilter = "all" | "banned" | "admin";

export interface UserList {
  rows: Rec[];
  total: number | null;
}

const listUsers = (q: string, filter: UserFilter) => async (): Promise<UserList> => {
  const raw = await adminApi.listUsers({ limit: 100, q, banned: filter === "banned" ? true : undefined, admin: filter === "admin" ? true : undefined });
  return { rows: extractAdminRows(raw).filter((r) => rowId(r, "user_id")), total: extractAdminTotal(raw) };
};

const listGuilds = (q: string) => async () => extractAdminRows(await adminApi.listGuilds({ q, limit: 100 })).filter((g) => rowId(g, "guild_id"));
const listInvites = (q: string) => async () => extractAdminRows(await adminApi.listInvites({ q, limit: 100 })).filter((r) => inviteCode(r));

export interface AuditPage {
  rows: Rec[];
  cursor: string | null;
}

/** Newest staff events: the first pages, for streams and timelines. */
async function loadRecentAudit(): Promise<AuditPage> {
  const first = await adminApi.listAudit({ limit: 50 });
  let rows = extractAdminRows(first);
  let cursor = extractAdminCursor(first);
  // Timelines want a little depth; servers that page small get one more page.
  if (cursor && rows.length < 30) {
    const more = await adminApi.listAudit({ limit: 50, cursor });
    rows = [...rows, ...extractAdminRows(more)];
    cursor = extractAdminCursor(more);
  }
  return { rows, cursor };
}

/* -------------------------------------------------------------------- hooks */

const LIVE_POLL = 15_000;

export const useLive = (poll = true) => useResource("live", loadLive, { maxAge: 10_000, poll: poll ? LIVE_POLL : undefined });
export const useServices = (poll = true) => useResource("services", loadServices, { maxAge: 20_000, poll: poll ? 30_000 : undefined });
export const useAuthOverview = () => useResource("auth", loadAuth);
export const useChloe = () => useResource("chloe", loadChloe);
export const useUsers = (q = "", filter: UserFilter = "all", enabled = true) => useResource(enabled ? `users:list:${filter}:${q}` : null, listUsers(q, filter));
export const useGuilds = (q = "", enabled = true) => useResource(enabled ? `guilds:list:${q}` : null, listGuilds(q));
export const useInvites = (q = "", enabled = true) => useResource(enabled ? `invites:list:${q}` : null, listInvites(q));
export const useRecentAudit = (poll = false) => useResource("audit:recent", loadRecentAudit, { maxAge: 15_000, poll: poll ? 30_000 : undefined });
export const useLimits = () => useResource("limits", async () => extractAdminRows(await adminApi.listRateLimits()));
export const useReports = () => useResource("reports", async () => extractAdminRows(await adminApi.listReports()).filter((r) => rowId(r, "report_id")));
export const useNotices = () => useResource("notices", async () => extractAdminRows(await adminApi.listNotificationsRecent()));
export const useCultStore = () =>
  useResource("cultstore", async () => {
    const data = asRecord(unwrapAdminData(await adminApi.cultStore()));
    const servers = (Array.isArray(data?.servers) ? data.servers : []).map(asRecord).filter((r): r is Rec => !!r);
    return { defaults: asRecord(data?.defaults) ?? {}, servers };
  });
export const useUpdates = () => useResource("updates", async () => extractAdminRows(await adminApi.listUpdates()));

export function useUser(id: string) {
  return useResource(`users:one:${id}`, async () => asRecord(unwrapAdminData(await adminApi.getUser(id))) ?? { id });
}
export function useUserSessions(id: string) {
  return useResource(`users:sessions:${id}`, async () => extractAdminRows(await adminApi.listUserSessions(id)));
}
export function useGuild(id: string) {
  return useResource(`guilds:one:${id}`, async () => asRecord(unwrapAdminData(await adminApi.getGuild(id))) ?? { id });
}
export function useQuota(userId: string | null) {
  return useResource(userId ? `quota:${userId}` : null, async () => asRecord(unwrapAdminData(await adminApi.getChloeQuota(userId!))));
}

/* ------------------------------------------------------------------ readers */

export const isBanned = (u: Rec) => pickAdminBool(u, ["is_banned", "banned"]) === true;
/** When the suspension ends, or null when there is none. */
export const suspendedUntil = (u: Rec) => {
  const t = toTime(u.suspended_until);
  return t && t > Date.now() ? t : null;
};
export const isStaffAdmin = (u: Rec) => pickAdminBool(u, ["admin", "is_admin"]) === true || stringList(u.roles).some((r) => /admin/i.test(r));
export const isInactive = (u: Rec) => pickAdminBool(u, ["is_active", "active"]) === false;
export const lastSeen = (u: Rec) => toTime(u.last_seen_at ?? u.last_login_at);

export const guildName = (g: Rec) => pickAdminString(g, ["name", "slug", "id"]);
export const isListed = (g: Rec) => pickAdminBool(g, ["is_listed", "listed"]) !== false;
export const openReports = (g: Rec) => pickAdminNumber(g, ["reports_open", "open_reports"]) ?? 0;

export const inviteCode = (r: Rec) => pickAdminString(r, ["code", "invite_code", "id"], "");

export type InviteState = "active" | "expiring" | "expired" | "full" | "open";

export function inviteState(r: Rec, now: number): InviteState {
  const used = pickAdminNumber(r, ["uses", "use_count", "used"]) ?? 0;
  const max = pickAdminNumber(r, ["max_uses", "maxUses"]);
  const exp = toTime(r.expires_at ?? r.expires);
  if (exp !== null && exp <= now) return "expired";
  if (max !== null && used >= max) return "full";
  if (exp !== null && exp - now < 24 * 3600_000) return "expiring";
  return exp === null ? "open" : "active";
}

/** Rate limit end time: `expires_at`, or created + ttl. */
export function limitEnds(r: Rec): number | null {
  const at = toTime(r.expires_at);
  if (at !== null) return at;
  const created = toTime(r.created_at);
  const ttl = pickAdminNumber(r, ["ttl_seconds", "ttl"]);
  return created !== null && ttl !== null ? created + ttl * 1000 : null;
}

/* -------------------------------------------------------------- audit kinds */

export type AuditFamily = "moderation" | "access" | "community" | "comms" | "platform";

export const FAMILY_LABEL: Record<AuditFamily, string> = {
  moderation: "Moderation",
  access: "Access",
  community: "Community",
  comms: "Comms",
  platform: "Platform",
};

export function auditFamily(action: string): AuditFamily {
  const a = action.toLowerCase();
  if (/^(user\.(ban|unban)|ratelimit)/.test(a)) return "moderation";
  if (/(session|roles|auth|admin)/.test(a)) return "access";
  if (/^(guild|invite)/.test(a)) return "community";
  if (/^(notification|mail)/.test(a)) return "comms";
  return "platform";
}

/** How much an action changed: drives the colour of its marker. */
export function auditWeight(action: string): "severe" | "change" | "info" {
  const a = action.toLowerCase();
  if (/(unban|grant)/.test(a)) return "change";
  if (/(ban|revoke|delete|unlist|expire)/.test(a)) return "severe";
  if (/(create|publish|send|set|flags)/.test(a)) return "change";
  return "info";
}

export const auditSummary = (r: Rec) => pickAdminString(r, ["summary", "message", "details", "description", "resource", "reason"]);
export const auditWhen = (r: Rec) => toTime(r.created_at ?? r.ts);

export const weightTone = (action: string) => {
  const w = auditWeight(action);
  return w === "severe" ? "bad" : w === "change" ? "info" : "neutral";
};

/** Which entity page an audit event points at, when we can tell. */
export function auditEntity(r: Rec): AdminEntity | null {
  const target = pickAdminString(r, ["target_id", "target"], "");
  if (!target) return null;
  const action = pickAdminString(r, ["action"], "");
  if (/^guild/.test(action) || /^gld/.test(target)) return { kind: "guild", id: target };
  if (/^(user|roles|session|auth|chloe|notification)/.test(action) || /^usr/.test(target)) return { kind: "user", id: target };
  return null;
}

export const fmt = (n: number | null | undefined, suffix = "") => (n === null || n === undefined ? "—" : `${n.toLocaleString()}${suffix}`);


/** Entity pages opened by id (deep link, audit) learn their display name once loaded. */
export function useEntityLabel(kind: AdminEntity["kind"], id: string, label: string | null) {
  useEffect(() => {
    if (!label) return;
    const e = useAdmin.getState().entity;
    if (e && e.kind === kind && e.id === id && e.label !== label) useAdmin.setState({ entity: { ...e, label } });
  }, [kind, id, label]);
}
