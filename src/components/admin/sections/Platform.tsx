/** Platform pages: sign-in, Chloe, hotfix notices and reports. */
import { useState } from "react";
import { Bot, ChevronDown, FileChartColumn, KeyRound, LogOut, Play, RefreshCw, Shield, TrendingUp, UserX, Wrench } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Input } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { asRecord, formatCell, fullTime, pickAdminNumber, pickAdminString, relTime, rowId, toTime, unwrapAdminData, userDisplayName, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { setQuota, userTarget } from "../actions";
import { Columns, ShareBar, UseMeter } from "../charts";
import { askConfirm } from "../confirmStore";
import { deltaOf, fmt, lastSeen, useAuthOverview, useChloe, useQuota, useReports, useUpdates, useUsers } from "../feeds";
import { toneOf, useAdminLoad } from "../hooks";
import type { Recipient } from "../intent";
import { Field, Gate, IconTile, KeyVals, Kpi, Mono, PageHead, RawJson, StatusChip, TextArea, Widget, WidgetLink } from "../ui";
import { UserPicker } from "../UserPicker";

const hoursAgo = (i: number, n: number) => (i === n - 1 ? "now" : `-${n - 1 - i}h`);
const daysAgo = (i: number, n: number) => (i === n - 1 ? "today" : `-${n - 1 - i}d`);

function Refresh({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={onClick}>
      Refresh
    </Button>
  );
}

/* --------------------------------------------------------------------- auth */

export function AuthSection() {
  const d = useAuthOverview();
  const a = d.data;
  const [who, setWho] = useState<Recipient | null>(null);
  const failRate = a?.logins && a.failures !== null ? a.failures / (a.logins + a.failures) : null;
  const providers = a?.providers ?? [];

  return (
    <div>
      <PageHead title="Sign-in" desc="Who's signing in, through which provider, how often it fails, and the emergency sign-out for one account." actions={<Refresh loading={d.loading} onClick={() => void d.reload()} />} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="Active sessions" value={fmt(a?.sessions)} loading={d.loading} foot={a?.accounts !== null && a?.accounts !== undefined ? `across ${a.accounts.toLocaleString()} accounts` : " "} />
        <Kpi label="Sign-ins (24h)" value={fmt(a?.logins)} loading={d.loading} spark={a?.series} sparkTone="ok" delta={a ? deltaOf(a.series, "the hourly average today", "up") : undefined} foot="Successful" />
        <Kpi
          label="Failure rate (24h)"
          value={failRate === null ? "—" : (failRate * 100).toFixed(1)}
          unit={failRate === null ? undefined : "%"}
          loading={d.loading}
          alert={failRate !== null && failRate > 0.1 ? "bad" : failRate !== null && failRate > 0.05 ? "warn" : undefined}
          foot={`${fmt(a?.failures)} failed attempts`}
        />
        <Kpi label="Token freshness" value={<span className="capitalize">{a?.freshness ?? "—"}</span>} loading={d.loading} alert={a && toneOf(a.freshness) !== "ok" && a.freshness !== "—" ? "warn" : undefined} foot="Signing keys and refresh" />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(360px,1fr)]">
        <Widget title="Sign-ins per hour" icon={<TrendingUp />} meta={a?.series.length ? `last ${a.series.length} hours` : undefined}>
          <Gate loading={d.loading} error={d.error} empty={!a?.series.length} onRetry={() => void d.reload()} emptyTitle="No hourly series" emptyBody="The auth overview didn't include per-hour sign-ins." skeleton={4}>
            <Columns data={a?.series ?? []} height={180} labelAt={(i) => hoursAgo(i, a?.series.length ?? 0)} />
          </Gate>
        </Widget>
        <Widget title="Providers" icon={<Shield />}>
          <Gate loading={d.loading} error={d.error} empty={!providers.length} onRetry={() => void d.reload()} emptyTitle="No provider data" skeleton={3}>
            <ul className="divide-y divide-line">
              {providers.map((p) => (
                <li key={p.name} className="flex items-center gap-3 py-2.5 first:pt-0">
                  <IconTile>
                    <KeyRound />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium capitalize text-fg">{p.name}</div>
                    <div className="text-[11.5px] text-fg-3">{p.logins !== null ? `${p.logins.toLocaleString()} sign-ins in 24h` : "No count"}</div>
                  </div>
                  {p.status && <StatusChip tone={toneOf(p.status)}>{p.status}</StatusChip>}
                </li>
              ))}
            </ul>
            {providers.some((p) => p.logins !== null) && <ShareBar className="mt-4 border-t border-line pt-4" parts={providers.map((p) => ({ label: p.name, value: p.logins ?? 0 }))} />}
          </Gate>
        </Widget>
      </div>

      <section className="mt-3 rounded-2xl border border-bad/20 bg-ink-1 p-5">
        <div className="flex flex-wrap items-start gap-5">
          <IconTile tone="bad" size={40}>
            <UserX />
          </IconTile>
          <div className="min-w-[260px] flex-1">
            <h3 className="text-[14px] font-semibold text-fg">Compromised account? Sign them out everywhere</h3>
            <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-fg-3">Revokes every session of one account through the auth service, including refresh tokens. Their account and data are untouched. To lock them out as well, ban them from their profile.</p>
          </div>
          <div className="flex w-full max-w-[460px] items-start gap-2">
            {who ? (
              <div className="flex h-9 flex-1 items-center gap-2 rounded-[10px] border border-line-2 bg-ink-3 px-3 text-[13px] text-fg">
                <span className="min-w-0 flex-1 truncate">{who.label}</span>
                <Mono className="text-[10.5px] text-fg-3">{who.id}</Mono>
                <button type="button" onClick={() => setWho(null)} className="text-[11.5px] text-fg-3 hover:text-fg">
                  Change
                </button>
              </div>
            ) : (
              <UserPicker className="flex-1" onPick={setWho} placeholder="Find the account" />
            )}
            <Button
              variant="danger"
              icon={<LogOut className="size-3.5" />}
              disabled={!who}
              onClick={() =>
                who &&
                askConfirm({
                  title: "Sign out everywhere",
                  target: who.label,
                  targetSub: who.id,
                  risk: "high",
                  effects: ["Every session and refresh token of this account is revoked.", "They have to sign in again on each device."],
                  confirmLabel: "Revoke all sessions",
                  run: () => adminApi.revokeUserAuthSessions(who.id),
                  success: "Sessions revoked",
                  invalidates: ["auth", "users"],
                  after: () => setWho(null),
                })
              }
            >
              Revoke…
            </Button>
          </div>
        </div>
      </section>
      <div className="mt-4">
        <RawJson value={a?.rec} title="auth/overview response" />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- chloe */

export function ChloeSection() {
  const d = useChloe();
  const c = d.data;
  const openEntity = useAdmin((s) => s.openEntity);
  const [who, setWho] = useState<Recipient | null>(null);
  const quota = useQuota(who?.id ?? null);
  const [next, setNext] = useState("");
  const [actionId, setActionId] = useState("");
  const q = quota.data;
  const limit = pickAdminNumber(q, ["quota", "limit", "daily_quota"]);
  const used = pickAdminNumber(q, ["used_today", "used", "count"]);
  const people = useUsers();
  const recentPeople = [...(people.data?.rows ?? [])].sort((a, b) => (lastSeen(b) ?? 0) - (lastSeen(a) ?? 0)).slice(0, 5);

  return (
    <div>
      <PageHead title="Chloe" desc="Assistant usage across the platform, per-person daily quotas, and expiring stuck actions." actions={<Refresh loading={d.loading} onClick={() => void d.reload()} />} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Kpi label="Actions today" value={fmt(c?.today)} loading={d.loading} spark={c?.series} sparkTone="info" delta={c ? deltaOf(c.series, "the daily average", "none") : undefined} foot={c?.quotaTotal ? `${Math.round(((c.today ?? 0) / c.quotaTotal) * 100)}% of combined quota` : " "} />
        <Kpi label="Pending" value={fmt(c?.pending)} loading={d.loading} alert={c?.pending && c.pending > 20 ? "warn" : undefined} foot="Waiting to run" />
        <Kpi label="Running" value={fmt(c?.active)} loading={d.loading} foot="In progress now" />
        <Kpi label="People using Chloe" value={fmt(c?.users)} loading={d.loading} foot="With a quota record" />
        <Kpi label="Quota hits" value={fmt(c?.quotaHits)} loading={d.loading} foot="People who ran out today" />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(360px,1fr)]">
        <Widget title="Actions per day" icon={<TrendingUp />} meta={c?.series.length ? `last ${c.series.length} days` : undefined}>
          <Gate loading={d.loading} error={d.error} empty={!c?.series.length} onRetry={() => void d.reload()} emptyTitle="No daily series" skeleton={4}>
            <Columns data={c?.series ?? []} height={180} labelAt={(i) => daysAgo(i, c?.series.length ?? 0)} />
          </Gate>
        </Widget>
        <Widget title="Quota for one person" icon={<Bot />} action={who ? <WidgetLink onClick={() => openEntity({ kind: "user", id: who.id, label: who.label })}>Profile</WidgetLink> : undefined}>
          {who ? (
            <div>
              <div className="mb-3 flex items-center gap-2 text-[13px]">
                <span className="font-medium text-fg">{who.label}</span>
                <Mono className="text-[10.5px] text-fg-3">{who.id}</Mono>
                <button type="button" onClick={() => setWho(null)} className="ml-auto text-[11.5px] text-fg-3 hover:text-fg">
                  Change
                </button>
              </div>
              <Gate loading={quota.loading} error={quota.error} empty={!q} onRetry={() => void quota.reload()} emptyTitle="No quota record" emptyBody="They haven't used Chloe yet." skeleton={2}>
                <div className="flex items-end justify-between">
                  <div className="text-[24px] font-semibold tracking-tight text-fg tabular">
                    {used ?? 0}
                    <span className="text-[13px] font-medium text-fg-3"> / {limit ?? "—"} today</span>
                  </div>
                  <span className="text-[11px] text-fg-3">resets {relTime(q?.resets_at ?? q?.reset_at)}</span>
                </div>
                <UseMeter className="mt-2" value={used ?? 0} max={limit} />
                <form
                  className="mt-4 flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = Number(next);
                    if (!next || !Number.isFinite(n) || n < 0) return;
                    setQuota(who.id, who.label, limit, n, { after: () => setNext("") });
                  }}
                >
                  <Input value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="New daily quota" wrapClassName="flex-1" />
                  {[50, 100, 200].map((n) => (
                    <button key={n} type="button" onClick={() => setNext(String(n))} className="h-9 rounded-lg border border-line px-2.5 text-[12px] text-fg-2 hover:border-line-2 hover:text-fg">
                      {n}
                    </button>
                  ))}
                  <Button type="submit" variant="secondary" disabled={!next}>
                    Set…
                  </Button>
                </form>
              </Gate>
            </div>
          ) : (
            <div>
              <UserPicker onPick={setWho} placeholder="Find a person" />
              <p className="mt-3 text-[12px] leading-relaxed text-fg-3">See how much of their daily Chloe quota someone has used, and raise or lower it.</p>
              {recentPeople.length > 0 && (
                <div className="mt-4">
                  <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-4">Recently active</div>
                  {recentPeople.map((u) => (
                    <button key={rowId(u, "user_id")} type="button" onClick={() => setWho({ id: rowId(u, "user_id"), label: userTarget(u) })} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-white/[0.04]">
                      <Avatar name={userDisplayName(u)} hue={hueFor(userDisplayName(u))} size={22} />
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{userDisplayName(u)}</span>
                      <span className="text-[11px] text-fg-3">{relTime(lastSeen(u))}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </Widget>
      </div>

      <Widget title="Expire a stuck action" icon={<Play />} className="mt-3">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const id = actionId.trim();
            if (!id) return;
            askConfirm({
              title: "Expire Chloe action",
              target: id,
              risk: "high",
              effects: ["The action is cancelled and won't run.", "The person who asked for it sees it as expired."],
              confirmLabel: "Expire action",
              run: () => adminApi.expireChloeAction(id),
              success: "Action expired",
              invalidates: ["chloe"],
              after: () => setActionId(""),
            });
          }}
        >
          <Field label="Action id" hint="From the Chloe log or the person's report." className="w-[360px]">
            <Input value={actionId} onChange={(e) => setActionId(e.target.value)} placeholder="act_…" className="font-mono text-[12px]" />
          </Field>
          <Button type="submit" variant="danger" disabled={!actionId.trim()} className="mb-[22px]">
            Expire…
          </Button>
          <p className="mb-[22px] ml-auto max-w-sm text-[11.5px] leading-relaxed text-fg-3">The staff API has no list of pending actions, only the count above. Expire by id when someone reports one stuck.</p>
        </form>
      </Widget>
      <div className="mt-4">
        <RawJson value={c?.rec} title="chloe/overview response" />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- hotfixes */

export function HotfixesSection() {
  const list = useUpdates();
  const [title, setTitle] = useState("");
  const [version, setVersion] = useState("");
  const [body, setBody] = useState("");
  const rows = list.data ?? [];

  return (
    <div>
      <PageHead title="Hotfix notices" desc="Notices every launcher shows on its next check. They can't be unpublished from here, so read the preview." actions={<Refresh loading={list.loading} onClick={() => void list.reload()} />} />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(380px,1fr)]">
        <Widget title="Publish a notice" icon={<Wrench />}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              askConfirm({
                title: "Publish hotfix notice",
                target: `${title.trim()}${version.trim() ? ` · ${version.trim()}` : ""}`,
                risk: "high",
                effects: ["Every launcher shows it on its next check.", "It can't be unpublished from the console."],
                confirmLabel: "Publish",
                run: () => adminApi.createUpdate({ title: title.trim(), body: body.trim(), ...(version.trim() ? { version: version.trim() } : {}) }),
                success: "Hotfix notice published",
                invalidates: ["updates"],
                after: () => {
                  setTitle("");
                  setVersion("");
                  setBody("");
                },
              });
            }}
          >
            <div className="grid gap-3 md:grid-cols-[1fr_180px]">
              <Field label="Title">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Guild sync fix" />
              </Field>
              <Field label="Version (optional)">
                <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder={pickAdminString(rows[0], ["version"], "0.9.5")} className="font-mono text-[12px]" />
              </Field>
            </div>
            <Field label="Notes">
              <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="What changed and who it affects" />
            </Field>
            <div className="rounded-xl border border-line-2 bg-ink-2 p-3">
              <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-4">Launcher preview</div>
              <div className="flex items-start gap-3 rounded-lg border border-info/20 bg-info/[0.06] px-3 py-2.5">
                <Wrench className="mt-0.5 size-4 shrink-0 text-info" />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-fg">
                    {title.trim() || <span className="text-fg-4">Title</span>}
                    {version.trim() && <span className="ml-2 font-mono text-[11px] font-normal text-info">{version.trim()}</span>}
                  </div>
                  <div className="mt-0.5 whitespace-pre-wrap text-[12px] text-fg-2">{body.trim() || <span className="text-fg-4">Notes</span>}</div>
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={!title.trim()}>
                Publish…
              </Button>
            </div>
          </form>
        </Widget>

        <Widget title="Published" meta={`${rows.length}`}>
          <Gate loading={list.loading} error={list.error} empty={!rows.length} onRetry={() => void list.reload()} emptyTitle="Nothing published yet" skeleton={4}>
            <ol className="relative">
              <span className="absolute bottom-2 left-[5px] top-2 w-px bg-line" aria-hidden />
              {rows.map((r, i) => (
                <li key={pickAdminString(r, ["id", "version"], String(i))} className="relative flex gap-4 pb-4 last:pb-0">
                  <span className={cn("relative z-[1] mt-1.5 size-[11px] shrink-0 rounded-full border-2 border-ink-1", i === 0 ? "bg-info" : "bg-fg-4")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-fg">{pickAdminString(r, ["title", "name"])}</span>
                      {pickAdminString(r, ["version"], "") && <span className="rounded-md border border-line px-1.5 font-mono text-[10.5px] text-fg-2">{pickAdminString(r, ["version"])}</span>}
                      {i === 0 && <StatusChip tone="info">Latest</StatusChip>}
                    </div>
                    {pickAdminString(r, ["body", "notes"], "") && <div className="mt-0.5 text-[12px] text-fg-3">{pickAdminString(r, ["body", "notes"])}</div>}
                    <div className="mt-0.5 text-[11px] text-fg-4" title={fullTime(r.created_at)}>
                      {relTime(r.created_at)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Gate>
        </Widget>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ reports */

const KINDS = [
  { value: "users_summary", label: "Users summary", desc: "Totals, new this week, banned, active in 24h." },
  { value: "guilds_summary", label: "Guilds summary", desc: "Totals, unlisted, verified." },
  { value: "chloe_usage", label: "Chloe usage", desc: "Actions, people, quota hits." },
  { value: "security_sessions", label: "Security sessions", desc: "Session spread across devices and IPs." },
];

const kindLabel = (k: unknown) => KINDS.find((x) => x.value === k)?.label ?? String(k ?? "Report").replace(/_/g, " ");

export function ReportsSection() {
  const list = useReports();
  const [open, setOpen] = useState<string | null>(null);
  const rows = list.data ?? [];
  const lastOf = (kind: string) => rows.find((r) => r.kind === kind);

  return (
    <div>
      <PageHead title="Reports" desc="Server-side reports, saved to the history below. Running one is safe; it only reads." actions={<Refresh loading={list.loading} onClick={() => void list.reload()} />} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {KINDS.map((k) => {
          const last = lastOf(k.value);
          const st = pickAdminString(last, ["status"], "");
          return (
            <div key={k.value} className="flex flex-col rounded-2xl border border-line bg-ink-1 p-4">
              <div className="flex items-center gap-2.5">
                <IconTile>
                  <FileChartColumn />
                </IconTile>
                <span className="text-[13px] font-semibold text-fg">{k.label}</span>
              </div>
              <p className="mt-2 flex-1 text-[12px] leading-relaxed text-fg-3">{k.desc}</p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
                <span className="truncate text-[11px] text-fg-3">{last ? <>Last {relTime(last.created_at)} · <span className={toneOf(st) === "bad" ? "text-bad" : toneOf(st) === "ok" ? "text-ok" : ""}>{st}</span></> : "Never run"}</span>
                <Button
                  size="xs"
                  variant="secondary"
                  icon={<Play className="size-3" />}
                  onClick={() =>
                    askConfirm({
                      title: "Run report",
                      target: k.label,
                      risk: "low",
                      effects: ["Runs on the server; it only reads data.", "The result is saved to the history."],
                      confirmLabel: "Run report",
                      run: () => adminApi.runReport({ kind: k.value, persist: true }),
                      success: "Report started",
                      invalidates: ["reports"],
                    })
                  }
                >
                  Run
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mb-3 mt-7 flex items-baseline gap-3">
        <h3 className="text-[14px] font-semibold text-fg">History</h3>
        <span className="text-[12px] text-fg-3 tabular">{rows.length}</span>
      </div>
      <div className="rounded-2xl border border-line bg-ink-1 p-1">
        <Gate loading={list.loading} error={list.error} empty={!rows.length} onRetry={() => void list.reload()} emptyTitle="No reports yet" emptyBody="Run one above; results are kept here." skeleton={4}>
          {rows.map((r) => {
            const id = rowId(r, "report_id");
            const st = pickAdminString(r, ["status"], "");
            const start = toTime(r.created_at);
            const end = toTime(r.completed_at);
            const isOpen = open === id;
            return (
              <div key={id}>
                <button type="button" onClick={() => setOpen(isOpen ? null : id)} aria-expanded={isOpen} className={cn("grid w-full grid-cols-[minmax(0,1.4fr)_110px_140px_110px_minmax(0,1fr)_24px] items-center gap-4 rounded-xl px-3 py-2.5 text-left text-[12.5px]", isOpen ? "bg-white/[0.04]" : "hover:bg-white/[0.025]")}>
                  <span className="truncate font-medium text-fg">{kindLabel(r.kind)}</span>
                  <span>
                    <StatusChip tone={toneOf(st)}>{st || "—"}</StatusChip>
                  </span>
                  <span className="text-fg-2" title={fullTime(start)}>
                    {relTime(start)}
                  </span>
                  <span className="text-fg-3 tabular">{start && end ? `${Math.max(1, Math.round((end - start) / 1000))} s` : "—"}</span>
                  <Mono className="truncate text-[11px] text-fg-4">{id}</Mono>
                  <ChevronDown className={cn("size-3.5 text-fg-4 transition-transform", isOpen && "rotate-180")} />
                </button>
                {isOpen && <ReportDetail id={id} />}
              </div>
            );
          })}
        </Gate>
      </div>
    </div>
  );
}

function ReportDetail({ id }: { id: string }) {
  const d = useAdminLoad(async () => {
    const raw = await adminApi.getReport(id);
    return { report: asRecord(unwrapAdminData(raw)) ?? ({ id } as Rec), raw };
  }, id);
  const r = d.data?.report ?? null;
  const result = asRecord(r?.result) ?? asRecord(r?.data) ?? null;
  return (
    <div className="mx-3 mb-3 mt-1 space-y-3 rounded-xl border border-line bg-ink-2/50 p-4">
      <Gate loading={d.loading} error={d.error} empty={!r} onRetry={() => void d.reload()} emptyTitle="Report not found" skeleton={2}>
        {r && (
          <>
            <KeyVals cols={3} items={[["Started", fullTime(r.created_at)], ["Finished", fullTime(r.completed_at)], ["Error", pickAdminString(r, ["error", "message"])]]} />
            {result && (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {Object.entries(result)
                  .filter(([, v]) => v === null || typeof v !== "object")
                  .map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-line bg-ink-1 px-3 py-2.5">
                      <div className="text-[11px] capitalize text-fg-3">{k.replace(/_/g, " ")}</div>
                      <div className="mt-0.5 text-[18px] font-semibold tracking-tight text-fg tabular">{formatCell(v)}</div>
                    </div>
                  ))}
              </div>
            )}
            <RawJson value={d.data?.raw} defaultOpen={!result} />
          </>
        )}
      </Gate>
    </div>
  );
}
