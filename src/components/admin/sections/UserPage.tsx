/** A person's page: who they are, what happened to them, and every action on them sorted by risk. */
import type { ReactNode } from "react";
import { Ban, Bot, Clock, Copy, History, KeyRound, LogIn, LogOut, Megaphone, Monitor, ShieldCheck, ShieldOff, Smartphone, UserCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Avatar, Input } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { fullTime, pickAdminNumber, pickAdminString, relTime, stringList, toTime, userDisplayName, userHandle } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { banUser, revokeSession, setAdmin, setQuota, signOutEverywhere, unbanUser, userTarget } from "../actions";
import { RISK_META, type Risk } from "../confirmStore";
import { auditSummary, auditWhen, isBanned, useEntityLabel, isStaffAdmin, lastSeen, useQuota, useRecentAudit, useUser, useUserSessions } from "../feeds";
import { composeTo } from "../intent";
import { UseMeter } from "../charts";
import { CopyId, Gate, IconTile, KeyVals, Mono, RawJson, StatusChip, Widget } from "../ui";
import { AuditGlyph } from "../widgets";
import { PersonStatus } from "./People";

interface Moment {
  at: number;
  icon?: ReactNode;
  /** Staff action: drawn with its audit glyph. */
  action?: string;
  tone: "neutral" | "info" | "bad" | "ok" | "accent";
  title: ReactNode;
  sub?: ReactNode;
  key: string;
}

export function UserPage({ id }: { id: string }) {
  const now = useNow(60_000);
  const user = useUser(id);
  const sessions = useUserSessions(id);
  const audit = useRecentAudit();
  const quota = useQuota(id);
  const u = user.data;
  const name = u ? userDisplayName(u) : id;
  const handle = u ? userHandle(u) : "";
  const banned = u ? isBanned(u) : false;
  const admin = u ? isStaffAdmin(u) : false;
  const seen = u ? lastSeen(u) : null;
  const ss = sessions.data ?? [];
  useEntityLabel("user", id, u ? name : null);

  if (!u) {
    return (
      <div className="pt-4">
        <Gate loading={user.loading} error={user.error} empty onRetry={() => void user.reload()} emptyTitle="Person not found" emptyBody="They may have been deleted, or the id is wrong." skeleton={6}>
          {null}
        </Gate>
      </div>
    );
  }

  // Timeline: account events, sessions and staff actions that mention them.
  const moments: Moment[] = [];
  const created = toTime(u.created_at ?? u.joined_at);
  if (created) moments.push({ at: created, icon: <UserPlus />, tone: "ok", title: "Account created", sub: pickAdminString(u, ["account_type"], "").replace(/_/g, " "), key: "created" });
  if (seen) moments.push({ at: seen, icon: <Clock />, tone: "neutral", title: "Last seen", key: "seen" });
  for (const s of ss) {
    const sid = pickAdminString(s, ["id", "session_id"], "");
    const t = toTime(s.created_at);
    if (t) moments.push({ at: t, icon: <LogIn />, tone: "info", title: `Signed in on ${pickAdminString(s, ["platform", "client", "user_agent"], "a device")}`, sub: <Mono className="text-[10.5px] text-fg-3">{pickAdminString(s, ["ip", "ip_address"], "")}</Mono>, key: `s-${sid}` });
  }
  for (const r of audit.data?.rows ?? []) {
    const target = pickAdminString(r, ["target_id"], "");
    const actor = pickAdminString(r, ["actor_id"], "");
    if (target !== id && actor !== id) continue;
    const t = auditWhen(r);
    if (!t) continue;
    const act = pickAdminString(r, ["action"], "");
    moments.push({
      at: t,
      action: act,
      tone: "neutral",
      title: auditSummary(r),
      sub: target === id ? `Staff action by ${pickAdminString(r, ["actor_name", "actor_id"])}` : "Action they took as staff",
      key: `a-${pickAdminString(r, ["id"], String(t))}-${act}`,
    });
  }
  moments.sort((a, b) => b.at - a.at);

  const q = quota.data;
  const qLimit = pickAdminNumber(q, ["quota", "limit", "daily_quota"]);
  const qUsed = pickAdminNumber(q, ["used_today", "used", "count"]);

  return (
    <div>
      {/* Identity */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-ink-1">
        <div className="absolute inset-x-0 top-0 h-24 opacity-60" style={{ background: `linear-gradient(90deg, hsl(${hueFor(name)} 60% 22% / 0.55), transparent 70%)` }} />
        <div className="relative flex flex-wrap items-end gap-5 px-6 pb-5 pt-6">
          <Avatar name={name} hue={hueFor(name)} size={72} className="ring-4 ring-ink-1" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[24px] font-semibold tracking-[-0.02em] text-fg">{name}</h2>
              <PersonStatus u={u} />
              {admin && <StatusChip tone="accent">Platform admin</StatusChip>}
              {stringList(u.roles)
                .filter((r) => !/platform_admin/.test(r))
                .map((r) => (
                  <StatusChip key={r} tone="neutral">
                    {r}
                  </StatusChip>
                ))}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-fg-3">
              {handle && <span className="text-fg-2">@{handle}</span>}
              <span className="selectable">{pickAdminString(u, ["email"], "")}</span>
              <CopyId id={id} />
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="secondary" icon={<Megaphone className="size-3.5" />} onClick={() => composeTo([{ id, label: userTarget(u) }])}>
              Notify
            </Button>
            <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy(id, "Id copied")}>
              Copy id
            </Button>
          </div>
        </div>
        <div className="relative grid grid-cols-3 border-t border-line md:grid-cols-6">
          {[
            ["Joined", created ? relTime(created) : "—"],
            ["Last seen", seen ? (now - seen < 15 * 60_000 ? "Online now" : relTime(seen)) : "Never"],
            ["Sessions", sessions.loading && !sessions.data ? "…" : String(ss.length)],
            ["Guilds", pickAdminString(u, ["guild_count", "guilds"])],
            ["Playtime", pickAdminNumber(u, ["playtime_hours"]) !== null ? `${pickAdminNumber(u, ["playtime_hours"])} h` : "—"],
            ["Country", pickAdminString(u, ["country", "country_code"])],
          ].map(([k, v]) => (
            <div key={k} className="border-line px-6 py-3 [&:not(:last-child)]:border-r">
              <div className="text-[11px] text-fg-3">{k}</div>
              <div className="mt-0.5 truncate text-[14px] font-semibold text-fg tabular">{v}</div>
            </div>
          ))}
        </div>
      </section>

      {banned && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-bad/25 bg-bad/[0.05] px-4 py-3">
          <Ban className="size-5 shrink-0 text-bad" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-fg">Banned</div>
            <div className="truncate text-[12px] text-fg-2">{pickAdminString(u, ["ban_reason", "reason"], "No reason recorded")}</div>
          </div>
          <Button size="sm" variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => unbanUser(id, u)}>
            Unban…
          </Button>
        </div>
      )}

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)]">
        <div className="min-w-0 space-y-3">
          <Widget title="Timeline" icon={<History />} meta={`${moments.length} events`}>
            {moments.length ? (
              <ol className="relative">
                <span className="absolute bottom-3 left-[13px] top-3 w-px bg-line" aria-hidden />
                {moments.map((m) => (
                  <li key={m.key} className="relative flex items-start gap-3 py-1.5">
                    <span className="relative z-[1] rounded-[9px] bg-ink-1">
                      {m.action ? <AuditGlyph action={m.action} size={26} /> : <IconTile tone={m.tone} size={26}>{m.icon}</IconTile>}
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="text-[12.5px] text-fg">{m.title}</div>
                      {m.sub && <div className="truncate text-[11px] text-fg-3">{m.sub}</div>}
                    </div>
                    <span className="shrink-0 pt-1 text-[11px] text-fg-3 tabular" title={fullTime(m.at)}>
                      {relTime(m.at)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="text-[12px] text-fg-3">Nothing recorded yet.</div>
            )}
            <div className="mt-3 border-t border-line pt-3 text-[11px] text-fg-4">Staff actions come from the latest audit pages; older ones are on the Activity page.</div>
          </Widget>

          <Widget title="Sessions" icon={<KeyRound />} meta={`${ss.length} active`} action={ss.length > 1 ? <Button size="xs" variant="danger" onClick={() => signOutEverywhere(id, u)}>Sign out all…</Button> : undefined} bodyClassName="p-2">
            <Gate loading={sessions.loading} error={sessions.error} empty={!ss.length} onRetry={() => void sessions.reload()} emptyTitle="No active sessions" emptyBody={banned ? "Banning ended them." : "They're signed out everywhere."} skeleton={2}>
              <ul className="space-y-px">
                {ss.map((s, i) => {
                  const sid = pickAdminString(s, ["id", "session_id", "jti"], String(i));
                  const device = pickAdminString(s, ["platform", "client", "ua", "user_agent"], "Session");
                  const mobile = /ios|android|phone/i.test(device);
                  return (
                    <li key={sid} className="group flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.03]">
                      <IconTile>{mobile ? <Smartphone /> : <Monitor />}</IconTile>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] text-fg">{device}</div>
                        <div className="truncate text-[11px] text-fg-3">
                          <Mono className="text-[10.5px]">{pickAdminString(s, ["ip", "ip_address"])}</Mono>
                          {s.country ? ` · ${String(s.country)}` : ""} · signed in {relTime(s.created_at)} · used {relTime(s.last_used_at ?? s.created_at)}
                        </div>
                      </div>
                      <Button size="xs" variant="ghost" className="text-bad opacity-60 hover:text-bad group-hover:opacity-100" onClick={() => revokeSession(sid, u, device)}>
                        Revoke…
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Gate>
          </Widget>
        </div>

        <div className="min-w-0 space-y-3">
          <Widget title="Actions" icon={<ShieldCheck />} meta="sorted by risk" bodyClassName="p-2">
            <ActionRow icon={<Megaphone />} title="Send a notification" desc="In-app notice to just them." risk="low" onClick={() => composeTo([{ id, label: userTarget(u) }])} label="Compose" />
            {banned ? (
              <ActionRow icon={<UserCheck />} title="Unban" desc="They can sign in again right away." risk="low" onClick={() => unbanUser(id, u)} label="Unban…" />
            ) : (
              <ActionRow icon={<Ban />} title="Ban account" desc="Locks them out and ends every session." risk="high" onClick={() => banUser(id, u)} label="Ban…" danger />
            )}
            <ActionRow icon={<LogOut />} title="Sign out everywhere" desc="Ends every session; the account stays." risk="high" onClick={() => signOutEverywhere(id, u)} label="Sign out…" danger disabled={!ss.length} />
            {admin ? (
              <ActionRow icon={<ShieldOff />} title="Revoke platform admin" desc={`Type ${handle ? `@${handle}` : "their id"} to confirm.`} risk="critical" onClick={() => setAdmin(id, u, false)} label="Revoke…" danger />
            ) : (
              <ActionRow icon={<ShieldCheck />} title="Grant platform admin" desc={`Full staff access. Type ${handle ? `@${handle}` : "their id"} to confirm.`} risk="critical" onClick={() => setAdmin(id, u, true)} label="Grant…" danger />
            )}
          </Widget>

          <QuotaWidget id={id} label={userTarget(u)} limit={qLimit} used={qUsed} resets={q?.resets_at ?? q?.reset_at} loading={quota.loading} error={quota.error} retry={() => void quota.reload()} />

          <Widget title="Profile record">
            <KeyVals
              items={[
                ["User id", <Mono key="i">{id}</Mono>],
                ["Username", pickAdminString(u, ["username"])],
                ["Account type", pickAdminString(u, ["account_type", "type"]).replace(/_/g, " ")],
                ["Joined", fullTime(u.created_at ?? u.joined_at)],
              ]}
            />
            <div className="mt-4">
              <RawJson value={{ user: u, sessions: ss }} />
            </div>
          </Widget>
        </div>
      </div>
    </div>
  );
}

const RISK_DOT: Record<Risk, string> = { low: "bg-info", medium: "bg-warn", high: "bg-bad", critical: "bg-bad" };

function ActionRow({ icon, title, desc, risk, onClick, label, danger, disabled }: { icon: ReactNode; title: string; desc: string; risk: Risk; onClick: () => void; label: string; danger?: boolean; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-xl px-2.5 py-2.5 hover:bg-white/[0.025]">
      <IconTile tone={risk === "high" || risk === "critical" ? "bad" : "neutral"}>{icon}</IconTile>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-fg">
          {title}
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">
            <span className={cn("size-1.5 rounded-full", RISK_DOT[risk])} />
            {RISK_META[risk].label}
          </span>
        </div>
        <div className="truncate text-[11.5px] text-fg-3">{desc}</div>
      </div>
      <Button size="sm" variant={danger ? "danger" : "secondary"} onClick={onClick} disabled={disabled}>
        {label}
      </Button>
    </div>
  );
}

function QuotaWidget({ id, label, limit, used, resets, loading, error, retry }: { id: string; label: string; limit: number | null; used: number | null; resets: unknown; loading: boolean; error: string | null; retry: () => void }) {
  const [next, setNext] = useState("");
  return (
    <Widget title="Chloe quota" icon={<Bot />} meta={resets ? `resets ${relTime(resets)}` : undefined}>
      <Gate loading={loading} error={error} empty={limit === null && used === null} onRetry={retry} emptyTitle="No quota record" emptyBody="They haven't used Chloe yet, or quotas are off." skeleton={2}>
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[22px] font-semibold tracking-tight text-fg tabular">
              {used ?? 0}
              <span className="text-[13px] font-medium text-fg-3"> / {limit ?? "—"}</span>
            </div>
            <div className="text-[11px] text-fg-3">actions used today</div>
          </div>
          <span className="text-[12px] text-fg-2 tabular">{limit ? `${Math.round(((used ?? 0) / limit) * 100)}%` : ""}</span>
        </div>
        <UseMeter className="mt-2.5" value={used ?? 0} max={limit} />
        <form
          className="mt-4 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(next);
            if (!next || !Number.isFinite(n) || n < 0) return;
            setQuota(id, label, limit, n, { after: () => setNext("") });
          }}
        >
          <Input value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="New daily quota" wrapClassName="flex-1" />
          <Button type="submit" variant="secondary" disabled={!next}>
            Set…
          </Button>
        </form>
      </Gate>
    </Widget>
  );
}
