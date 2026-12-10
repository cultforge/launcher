/**
 * SAMPLE staff data for the browser preview (`?admin=preview` only). Every
 * name, email (example.com), IP (TEST-NET 203.0.113.x / 198.51.100.x) and id
 * (`*_sample_*`) is made up. Changes (ban, unlist, revoke…) only live in
 * memory until reload. Loaded lazily, never in the desktop app.
 */
import { rng } from "@/lib/rng";
import { useSocial } from "@/stores/social";
import { SidecarError } from "./sidecar";
import type { AdminCall } from "./admin";

type Rec = Record<string, unknown>;

const r = rng("cf-admin-sample");
const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const iso = (t: number) => new Date(t).toISOString();
const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const delay = (ms = int(180, 420)) => new Promise((res) => setTimeout(res, ms));

/* ------------------------------------------------------------------- people */

const NAMES = [
  ["Alex Sample", "alex.sample"],
  ["Riley Example", "riley.example"],
  ["Sam Placeholder", "sam.placeholder"],
  ["Jordan Demo", "jordan.demo"],
  ["Casey Testcase", "casey.test"],
  ["Morgan Mockup", "morgan.mock"],
  ["Taylor Fixture", "taylor.fixture"],
  ["Jamie Dummy", "jamie.dummy"],
  ["Avery Stub", "avery.stub"],
  ["Quinn Preview", "quinn.preview"],
  ["Rowan Sandbox", "rowan.sandbox"],
  ["Skyler Lorem", "skyler.lorem"],
  ["Devon Ipsum", "devon.ipsum"],
  ["Parker Seed", "parker.seed"],
  ["Emerson Draft", "emerson.draft"],
  ["Hayden Trial", "hayden.trial"],
] as const;

const COUNTRIES = ["GB", "US", "DE", "IN", "BR", "SE", "JP", "AU"];
const CLIENTS = ["Windows 11 · Gen3 launcher", "Windows 10 · v2 launcher", "macOS 15 · Gen3 launcher", "Linux · AppImage", "Web · cultforge.example"];

const users: Rec[] = NAMES.map(([name, handle], i) => {
  const created = NOW - int(3, 420) * DAY;
  return {
    id: `usr_sample_${String(i + 1).padStart(2, "0")}`,
    display_name: `${name} (sample)`,
    username: handle.replace(".", "_"),
    handle_name: handle,
    email: `${handle}@example.com`,
    account_type: pick(["player", "player", "creator", "guild_owner"]),
    created_at: iso(created),
    last_seen_at: iso(NOW - int(1, 60 * 24 * 6) * MIN),
    is_banned: i === 5 || i === 11,
    ban_reason: i === 5 ? "Sample: spam in guild chat" : i === 11 ? "Sample: chargeback" : undefined,
    is_active: i !== 14,
    roles: i === 0 ? ["platform_admin"] : i === 3 ? ["support"] : [],
    admin: i === 0,
    country: pick(COUNTRIES),
    playtime_hours: int(2, 900),
    guild_count: int(0, 4),
    chloe_quota: pick([50, 100, 100, 200]),
  };
});

const sessions = new Map<string, Rec[]>(
  users.map((u, ui) => [
    u.id as string,
    Array.from({ length: (u.is_banned ? 0 : 1) + (ui % 3) }, (_, i) => ({
      id: `ses_sample_${ui}_${i}`,
      platform: pick(CLIENTS),
      ip: `203.0.113.${int(2, 250)}`,
      country: u.country,
      created_at: iso(NOW - int(1, 20) * DAY),
      last_used_at: iso(NOW - int(1, 600) * MIN),
      token_fingerprint: `fp_${Math.floor(r() * 0xffffff).toString(16).padStart(6, "0")}…`,
    })),
  ]),
);

/* ------------------------------------------------------------------- guilds */

const GUILDS = ["Sample Forge", "Example Builders", "Demo Raiders", "Placeholder Pact", "Mock Miners", "Fixture Farmers", "Lorem Legion", "Sandbox Society"];

const guilds: Rec[] = GUILDS.map((name, i) => ({
  id: `gld_sample_${String(i + 1).padStart(2, "0")}`,
  name,
  tag: name.split(" ").map((w) => w[0]).join("").toUpperCase() + "S",
  description: `${name} is sample data for the admin console preview.`,
  member_count: int(3, 240),
  owner_id: users[i * 2 % users.length].id,
  owner_name: users[i * 2 % users.length].handle_name,
  is_listed: i !== 4,
  is_featured: i === 0 || i === 2,
  is_verified: i < 3,
  reports_open: i === 6 ? 3 : i === 4 ? 1 : 0,
  reported_at: i === 6 ? iso(NOW - 50 * MIN) : i === 4 ? iso(NOW - 9 * HOUR) : undefined,
  created_at: iso(NOW - int(20, 380) * DAY),
}));

const invites: Rec[] = Array.from({ length: 11 }, (_, i) => {
  const g = guilds[i % guilds.length];
  const max = pick([null, 10, 25, 100]);
  return {
    code: `DEMO-${Math.floor(r() * 36 ** 4).toString(36).toUpperCase().padStart(4, "0")}`,
    guild_id: g.id,
    guild_name: g.name,
    uses: int(0, max ?? 40),
    max_uses: max,
    expires_at: i % 4 === 3 ? null : iso(NOW + int(-2, 14) * DAY),
    created_by: g.owner_name,
    created_at: iso(NOW - int(1, 30) * DAY),
  };
});

/* -------------------------------------------------------------------- audit */

const ACTIONS: [string, (t: Rec) => string][] = [
  ["user.ban", (t) => `Banned ${t.handle_name} (sample reason)`],
  ["user.unban", (t) => `Unbanned ${t.handle_name}`],
  ["user.sessions.revoke_all", (t) => `Signed ${t.handle_name} out everywhere`],
  ["roles.grant_admin", (t) => `Granted platform admin to ${t.handle_name}`],
  ["guild.unlist", (t) => `Unlisted ${t.name} from discovery`],
  ["invite.revoke", () => `Revoked invite DEMO-${int(1000, 9999)}`],
  ["ratelimit.create", () => "Capped /v1/guilds/search at 30 req / 60 s"],
  ["notification.send", () => "Broadcast: scheduled maintenance (sample)"],
  ["hotfix.publish", () => "Published hotfix 0.9.4-sample"],
  ["report.run", () => "Ran users_summary"],
];

let auditAt = NOW - 4 * MIN;
let audit: Rec[] = Array.from({ length: 42 }, (_, i) => {
  const [action, summary] = ACTIONS[i % ACTIONS.length];
  auditAt -= int(15, 150) * MIN;
  const target = action.startsWith("guild") ? guilds[int(0, guilds.length - 1)] : users[int(1, users.length - 1)];
  const actor = users[pick([0, 3])];
  return {
    id: `aud_sample_${1000 - i}`,
    created_at: iso(auditAt),
    action,
    actor_id: actor.id,
    actor_name: actor.handle_name,
    target_id: target.id,
    summary: summary(target),
    ip: `198.51.100.${int(2, 250)}`,
  };
});

// A little history for the reported guilds, so their pages have something to read.
audit.push(
  { id: "aud_sample_g1", created_at: iso(NOW - 26 * HOUR), action: "guild.flags", actor_id: users[3].id, actor_name: users[3].handle_name, target_id: guilds[6].id, summary: `${guilds[6].name}: is_featured=false (sample: reports under review)`, ip: "198.51.100.40" },
  { id: "aud_sample_g2", created_at: iso(NOW - 3 * DAY), action: "invite.revoke", actor_id: users[0].id, actor_name: users[0].handle_name, target_id: guilds[6].id, summary: `Revoked an invite of ${guilds[6].name} posted on a spam forum (sample)`, ip: "198.51.100.41" },
  { id: "aud_sample_g3", created_at: iso(NOW - 5 * HOUR), action: "guild.flags", actor_id: users[0].id, actor_name: users[0].handle_name, target_id: guilds[4].id, summary: `${guilds[4].name}: is_listed=false (sample)`, ip: "198.51.100.42" },
);
audit.sort((a, b) => Date.parse(String(b.created_at)) - Date.parse(String(a.created_at)));

function logAudit(action: string, summary: string, target?: string) {
  const me = useSocial.getState().me;
  audit = [{ id: `aud_sample_${Date.now()}`, created_at: iso(Date.now()), action, actor_id: me.id, actor_name: me.handle, target_id: target, summary, ip: "198.51.100.7" }, ...audit];
}

/* --------------------------------------------------------------- the rest */

let notifications: Rec[] = [
  { id: "ntf_sample_1", title: "Scheduled maintenance (sample)", body: "Realtime will restart at 03:00 UTC.", target: "broadcast", created_at: iso(NOW - 3 * HOUR), sent_by: "alex.sample" },
  { id: "ntf_sample_2", title: "Your report was reviewed", body: "Thanks for flagging that guild.", user_id: "usr_sample_07", created_at: iso(NOW - 26 * HOUR), sent_by: "jordan.demo" },
  { id: "ntf_sample_3", title: "Welcome to the Gen3 beta", body: "Sample broadcast.", target: "broadcast", created_at: iso(NOW - 4 * DAY), sent_by: "alex.sample" },
  { id: "ntf_sample_4", title: "Guild verified", user_id: "usr_sample_03", created_at: iso(NOW - 6 * DAY), sent_by: "alex.sample" },
];

let rateLimits: Rec[] = [
  { id: "rl_sample_1", scope: "path", key: "/v1/guilds/search", times: 30, seconds: 60, ttl_seconds: 86_400, reason: "Sample: scraper burst", created_at: iso(NOW - 5 * HOUR) },
  { id: "rl_sample_2", scope: "ip", key: "203.0.113.66", times: 10, seconds: 60, ttl_seconds: 3600, reason: "Sample: login brute force", created_at: iso(NOW - 40 * MIN) },
  { id: "rl_sample_3", scope: "user", key: "usr_sample_12", times: 5, seconds: 300, ttl_seconds: 7200, reason: "Sample: DM spam", created_at: iso(NOW - 2 * DAY) },
];

let reports: Rec[] = [
  { id: "rpt_sample_5", kind: "users_summary", status: "done", created_at: iso(NOW - 2 * HOUR), completed_at: iso(NOW - 2 * HOUR + 40_000), result: { total: users.length, banned: 2, new_7d: 3, active_24h: 11 } },
  { id: "rpt_sample_4", kind: "guilds_summary", status: "done", created_at: iso(NOW - DAY), completed_at: iso(NOW - DAY + 90_000), result: { total: guilds.length, unlisted: 1, verified: 3 } },
  { id: "rpt_sample_3", kind: "chloe_usage", status: "done", created_at: iso(NOW - 3 * DAY), result: { actions: 1288, users: 214, quota_hits: 19 } },
  { id: "rpt_sample_2", kind: "security_sessions", status: "failed", created_at: iso(NOW - 4 * DAY), error: "Sample: timed out" },
];

let updates: Rec[] = [
  { id: "upd_sample_3", title: "Guild sync fix (sample)", version: "0.9.4-sample", body: "Fixes stuck manifest checks.", created_at: iso(NOW - DAY) },
  { id: "upd_sample_2", title: "Realtime reconnect (sample)", version: "0.9.3-sample", body: "Faster reconnects after sleep.", created_at: iso(NOW - 8 * DAY) },
  { id: "upd_sample_1", title: "Gen3 beta opens (sample)", version: "0.9.0-sample", created_at: iso(NOW - 30 * DAY) },
];

const quotas = new Map<string, Rec>(users.map((u) => [u.id as string, { user_id: u.id, quota: u.chloe_quota, used_today: int(0, Number(u.chloe_quota)), resets_at: iso(NOW + int(1, 20) * HOUR) }]));

const series = (n: number, base: number, spread: number) => Array.from({ length: n }, (_, i) => Math.max(0, Math.round(base + Math.sin(i / 3) * spread * 0.5 + (r() - 0.5) * spread)));

const rpmSeries = series(30, 410, 160);

/* ------------------------------------------------------------------ staff */

let capability: { active: boolean; expiresAt: number | null } = { active: false, expiresAt: null };

export async function mockWhoami(): Promise<unknown> {
  await delay(150);
  const me = useSocial.getState().me;
  if (capability.expiresAt && capability.expiresAt <= Date.now()) capability = { active: false, expiresAt: capability.expiresAt };
  return {
    status: true,
    data: {
      admin: true,
      sample: true,
      user_id: me.id,
      handle: me.handle,
      roles: ["platform_admin", "support"],
      step_up_method: "oauth_recent",
      session_age_minutes: 4,
      step_up_session_max_minutes: 10,
      session_fresh_enough: true,
    },
    local: { capability_active: capability.active, capability_expires_at: capability.expiresAt },
  };
}

export async function mockStepUp(): Promise<unknown> {
  await delay(500);
  capability = { active: true, expiresAt: Date.now() + 15 * MIN };
  return { status: true, local: { capability_active: true, capability_expires_at: capability.expiresAt } };
}

const ROUTES: [string, string, boolean][] = [
  ["GET", "/v1/admin/metrics/live", false],
  ["GET", "/v1/admin/metrics/services", false],
  ["GET", "/v1/admin/users", false],
  ["GET", "/v1/admin/users/{id}", false],
  ["POST", "/v1/admin/users/{id}/ban", true],
  ["POST", "/v1/admin/users/{id}/unban", true],
  ["PUT", "/v1/admin/users/{id}/roles", true],
  ["GET", "/v1/admin/users/{id}/sessions", false],
  ["POST", "/v1/admin/users/{id}/sessions/revoke-all", true],
  ["POST", "/v1/admin/sessions/{session_id}/revoke", true],
  ["GET", "/v1/admin/audit", false],
  ["GET", "/v1/admin/notifications/recent", false],
  ["POST", "/v1/admin/notifications", true],
  ["POST", "/v1/admin/mail", true],
  ["GET", "/v1/admin/rate-limits", false],
  ["POST", "/v1/admin/rate-limits", true],
  ["DELETE", "/v1/admin/rate-limits/{id}", true],
  ["GET", "/v1/admin/reports", false],
  ["GET", "/v1/admin/reports/{id}", false],
  ["POST", "/v1/admin/reports/run", true],
  ["GET", "/v1/admin/chloe/overview", false],
  ["GET", "/v1/admin/chloe/quota/{user_id}", false],
  ["PUT", "/v1/admin/chloe/quota/{user_id}", true],
  ["POST", "/v1/admin/chloe/actions/{id}/expire", true],
  ["GET", "/v1/admin/updates", false],
  ["POST", "/v1/admin/updates", true],
  ["GET", "/v1/admin/auth/overview", false],
  ["POST", "/v1/admin/auth/sessions/revoke-user", true],
  ["GET", "/v1/admin/invites", false],
  ["POST", "/v1/admin/invites/{code}/revoke", true],
  ["GET", "/v1/admin/guilds", false],
  ["GET", "/v1/admin/guilds/{id}", false],
  ["POST", "/v1/admin/guilds/{id}/unlist", true],
  ["POST", "/v1/admin/guilds/{id}/flags", true],
];

export async function mockCatalog(): Promise<unknown> {
  await delay(120);
  return {
    status: true,
    data: ROUTES.map(([method, path, mutate]) => ({ method, path, mutate })),
    auth: { reads: ["platform_admin", "support"], mutates: ["platform_admin"], step_up_url: "/admin/step-up" },
  };
}

/* ----------------------------------------------------------------- router */

const ok = (data: unknown, extra: Rec = {}) => ({ status: true, data, ...extra });
const notFound = () => new SidecarError("Not found (sample)", 404);
const userById = (id: string) => users.find((u) => u.id === id);
const handleOf = (id: string) => String(userById(id)?.handle_name ?? id);
const like = (q: string, ...vals: unknown[]) => !q || vals.some((v) => String(v ?? "").toLowerCase().includes(q.toLowerCase()));

export async function mockRequest(c: AdminCall): Promise<unknown> {
  await delay();
  const q = c.query ?? {};
  const b = c.body ?? {};
  const seg = c.path.replace(/^\/v1\/admin\//, "").split("/").map(decodeURIComponent);
  const shape = [...seg];
  let id = "";
  if (["users", "guilds", "sessions", "rate-limits", "invites"].includes(seg[0]) && seg[1]) [id, shape[1]] = [seg[1], ":id"];
  else if (seg[0] === "reports" && seg[1] && seg[1] !== "run") [id, shape[1]] = [seg[1], ":id"];
  else if (seg[0] === "chloe" && (seg[1] === "quota" || seg[1] === "actions") && seg[2]) [id, shape[2]] = [seg[2], ":id"];
  const route = `${c.method} ${shape.join("/")}`;
  const mutating = c.method !== "GET";
  if (mutating && !(capability.active && (capability.expiresAt ?? 0) > Date.now())) throw new SidecarError("Capability required (sample)", 403);

  switch (route) {
    case "GET metrics/live": {
      rpmSeries.push(Math.round(380 + (r() - 0.5) * 220));
      rpmSeries.shift();
      return ok({ uptime_human: "6d 4h 12m", uptime_seconds: 533_520, rpm: rpmSeries[rpmSeries.length - 1], rpm_series: [...rpmSeries], errors_5xx: int(0, 4), db_ping_ms: int(3, 9), latency_p95_ms: int(80, 140), ws_connections: int(300, 420), sample: true });
    }
    case "GET metrics/services":
      return ok({
        aggregate: "degraded",
        auth: { status: "ok", latency_ms: int(20, 40) },
        invite: { status: "ok", latency_ms: int(15, 30) },
        guilds: { status: "ok", latency_ms: int(25, 60) },
        realtime: { status: "degraded", latency_ms: int(180, 260), note: "Sample: one relay node restarting" },
        media: { status: "ok", latency_ms: int(40, 90) },
        chloe: { status: "ok", latency_ms: int(300, 500) },
      });

    case "GET users": {
      const list = users.filter((u) => like(q.q ?? "", u.display_name, u.handle_name, u.email, u.id) && (q.banned !== "true" || u.is_banned) && (q.admin !== "true" || u.admin));
      return ok({ items: list.slice(0, Number(q.limit ?? 100)), total: list.length });
    }
    case "GET users/:id":
      return userById(id) ? ok(userById(id)) : Promise.reject(notFound());
    case "GET users/:id/sessions":
      return ok(sessions.get(id) ?? []);
    case "POST users/:id/ban": {
      const u = userById(id);
      if (!u) throw notFound();
      Object.assign(u, { is_banned: true, ban_reason: b.reason || "No reason given (sample)" });
      sessions.set(id, []);
      logAudit("user.ban", `Banned ${u.handle_name}${b.reason ? `: ${b.reason}` : ""}`, id);
      return ok({ id, is_banned: true });
    }
    case "POST users/:id/unban": {
      const u = userById(id);
      if (!u) throw notFound();
      Object.assign(u, { is_banned: false, ban_reason: undefined });
      logAudit("user.unban", `Unbanned ${u.handle_name}`, id);
      return ok({ id, is_banned: false });
    }
    case "PUT users/:id/roles": {
      const u = userById(id);
      if (!u) throw notFound();
      const roles = new Set((u.roles as string[]) ?? []);
      if (b.grant_admin) roles.add("platform_admin");
      if (b.revoke_admin) {
        if (users.filter((x) => x.admin).length <= 1 && u.admin) throw new SidecarError("Can't remove the last platform admin (sample)", 409);
        roles.delete("platform_admin");
      }
      Object.assign(u, { roles: [...roles], admin: roles.has("platform_admin") });
      logAudit(b.grant_admin ? "roles.grant_admin" : "roles.revoke_admin", `${b.grant_admin ? "Granted" : "Revoked"} platform admin ${b.grant_admin ? "to" : "from"} ${u.handle_name}`, id);
      return ok({ id, roles: [...roles] });
    }
    case "POST users/:id/sessions/revoke-all":
      sessions.set(id, []);
      logAudit("user.sessions.revoke_all", `Signed ${handleOf(id)} out everywhere`, id);
      return ok({ revoked: true });
    case "POST sessions/:id/revoke": {
      for (const [uid, list] of sessions) {
        if (list.some((s) => s.id === id)) {
          sessions.set(uid, list.filter((s) => s.id !== id));
          logAudit("session.revoke", `Revoked one session of ${handleOf(uid)}`, uid);
        }
      }
      return ok({ revoked: true });
    }

    case "GET audit": {
      const list = audit.filter((a) => like(q.action ?? "", a.action) && like(q.actor_id ?? "", a.actor_id, a.actor_name));
      const start = Number(q.cursor ?? 0) || 0;
      const page = 15;
      const items = list.slice(start, start + page);
      return ok({ items, next_cursor: start + page < list.length ? String(start + page) : null });
    }

    case "GET notifications/recent":
      return ok(notifications);
    case "POST notifications": {
      const to = Array.isArray(b.user_ids) ? String(b.user_ids[0]) : undefined;
      notifications = [{ id: `ntf_sample_${Date.now()}`, title: b.title, body: b.body, user_id: to, target: to ? undefined : "broadcast", created_at: iso(Date.now()), sent_by: useSocial.getState().me.handle }, ...notifications];
      logAudit("notification.send", `Sent "${b.title}" to ${to ? handleOf(to) : "all active users"}`, to);
      return ok({ queued: to ? 1 : users.length });
    }
    case "POST mail":
      logAudit("mail.send", `Mailed ${b.to}: ${b.subject}`);
      return ok({ queued: true });

    case "GET rate-limits":
      return ok(rateLimits);
    case "POST rate-limits": {
      const row = { id: `rl_sample_${Date.now()}`, ...b, created_at: iso(Date.now()) };
      rateLimits = [row, ...rateLimits];
      logAudit("ratelimit.create", `Capped ${b.scope} ${b.key} at ${b.times} req / ${b.seconds} s`);
      return ok(row);
    }
    case "DELETE rate-limits/:id":
      rateLimits = rateLimits.filter((x) => x.id !== id);
      logAudit("ratelimit.delete", `Removed rate limit ${id}`);
      return ok({ deleted: true });

    case "GET reports":
      return ok(reports.map(({ result: _r, ...rest }) => rest));
    case "GET reports/:id":
      return reports.find((x) => x.id === id) ? ok(reports.find((x) => x.id === id)) : Promise.reject(notFound());
    case "POST reports/run": {
      const row = { id: `rpt_sample_${Date.now()}`, kind: b.kind, status: "done", created_at: iso(Date.now()), completed_at: iso(Date.now() + 1500), result: { sample: true, rows: int(10, 400), note: "Generated in the preview" } };
      reports = [row, ...reports];
      logAudit("report.run", `Ran ${b.kind}`);
      return ok(row);
    }

    case "GET chloe/overview":
      return ok({ pending: 7, active: 3, users: 214, quota_total: 21_400, quota_hits: 19, actions_today: 1288, actions_series: series(14, 1100, 400) });
    case "GET chloe/quota/:id":
      return quotas.get(id) ? ok(quotas.get(id)) : Promise.reject(notFound());
    case "PUT chloe/quota/:id": {
      const cur = quotas.get(id);
      if (!cur) throw notFound();
      cur.quota = Number(b.quota);
      logAudit("chloe.quota.set", `Set Chloe quota for ${handleOf(id)} to ${b.quota}`, id);
      return ok(cur);
    }
    case "POST chloe/actions/:id/expire":
      logAudit("chloe.action.expire", `Expired Chloe action ${id}`);
      return ok({ expired: true });

    case "GET updates":
      return ok(updates);
    case "POST updates": {
      const row = { id: `upd_sample_${Date.now()}`, ...b, created_at: iso(Date.now()) };
      updates = [row, ...updates];
      logAudit("hotfix.publish", `Published ${b.title}`);
      return ok(row);
    }

    case "GET auth/overview":
      return ok({
        active_sessions: [...sessions.values()].reduce((a, l) => a + l.length, 0),
        users: users.length,
        logins_24h: 182,
        failures_24h: 9,
        freshness: "ok",
        providers: [
          { name: "google", logins_24h: 121, status: "ok" },
          { name: "github", logins_24h: 61, status: "ok" },
        ],
        logins_series: series(24, 8, 8),
      });
    case "POST auth/sessions/revoke-user":
      sessions.set(String(b.user_id), []);
      logAudit("auth.sessions.revoke_user", `Revoked every session of ${handleOf(String(b.user_id))}`, String(b.user_id));
      return ok({ revoked: true });

    case "GET invites":
      return ok(invites.filter((i) => like(q.q ?? "", i.code, i.guild_name, i.guild_id, i.created_by)));
    case "POST invites/:id/revoke": {
      const i = invites.findIndex((x) => x.code === id);
      if (i < 0) throw notFound();
      invites.splice(i, 1);
      logAudit("invite.revoke", `Revoked invite ${id}`);
      return ok({ revoked: true });
    }

    case "GET guilds":
      return ok({ items: guilds.filter((g) => like(q.q ?? "", g.name, g.tag, g.id, g.owner_name)) });
    case "GET guilds/:id":
      return guilds.find((g) => g.id === id) ? ok(guilds.find((g) => g.id === id)) : Promise.reject(notFound());
    case "POST guilds/:id/unlist":
    case "POST guilds/:id/flags": {
      const g = guilds.find((x) => x.id === id);
      if (!g) throw notFound();
      const flags = route.endsWith("unlist") ? { is_listed: false } : b;
      Object.assign(g, flags);
      logAudit("guild.flags", `${g.name}: ${Object.entries(flags).map(([k, v]) => `${k}=${v}`).join(", ")}`, id);
      return ok(g);
    }
  }
  throw new SidecarError(`No sample data for ${c.method} ${c.path}`, 404);
}
