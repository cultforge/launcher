/** Command center: the platform at a glance, with the queue and the live stream beside it. */
import { Activity, Bot, Castle, HeartPulse, Inbox, KeyRound, Megaphone, RefreshCw, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Glyph } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { pickAdminBool, pickAdminNumber, pickAdminString, relTime, rowId } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { AreaChart, Columns, ShareBar } from "../charts";
import { deltaOf, fmt, guildName, isListed, openReports, useAuthOverview, useChloe, useGuilds, useLive, useNotices, useRecentAudit, useServices, useUpdates } from "../feeds";
import { useTriage } from "../triage";
import { Gate, Kpi, PageHead, StatusChip, Widget, WidgetLink } from "../ui";
import { ActivityRow, MiniStat, ServiceBoard, TriageRow } from "../widgets";

const ago = (n: number, len: number, unit: string) => (n === len - 1 ? "now" : `-${len - 1 - n}${unit}`);

export function HomeSection() {
  const now = useNow(15_000);
  const setSection = useAdmin((s) => s.setSection);
  const openEntity = useAdmin((s) => s.openEntity);
  const live = useLive();
  const services = useServices();
  const auth = useAuthOverview();
  const chloe = useChloe();
  const audit = useRecentAudit(true);
  const triage = useTriage(now);
  const guilds = useGuilds();
  const notices = useNotices();
  const updates = useUpdates();

  const l = live.data;
  const a = auth.data;
  const c = chloe.data;
  const hist = l?.history ?? [];
  const series = (k: "p95" | "db" | "ws" | "e5xx") => hist.map((p) => p[k]).filter((v): v is number => v !== null);
  const failRate = a?.logins && a.failures !== null ? a.failures / (a.logins + a.failures) : null;
  const urgent = triage.items.filter((i) => i.severity === "high").length;
  const soon = triage.items.filter((i) => i.severity === "medium").length;
  const day = new Date(now).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  const g = guilds.data ?? [];
  const topGuilds = [...g].sort((x, y) => (pickAdminNumber(y, ["member_count", "members"]) ?? 0) - (pickAdminNumber(x, ["member_count", "members"]) ?? 0)).slice(0, 4);
  const maxMembers = Math.max(1, ...topGuilds.map((x) => pickAdminNumber(x, ["member_count", "members"]) ?? 0));

  const refreshAll = () => {
    void live.reload();
    void services.reload();
    void auth.reload();
    void chloe.reload();
    void audit.reload();
    triage.reload();
  };

  return (
    <div>
      <PageHead
        title="Command center"
        desc={
          <>
            {day} ·{" "}
            {triage.items.length === 0 && !triage.loading ? (
              "Nothing waiting for a decision."
            ) : (
              <>
                <button type="button" className="text-fg-2 underline decoration-line-2 underline-offset-2 hover:text-fg" onClick={() => setSection("inbox")}>
                  {triage.items.length} item{triage.items.length === 1 ? "" : "s"} in triage
                </button>
                {urgent ? <span className="text-bad">, {urgent} urgent</span> : soon ? <span className="text-warn">, {soon} due soon</span> : null}.
              </>
            )}
          </>
        }
        actions={
          <>
            <span className="text-[11.5px] text-fg-3 tabular">{live.at ? `Live · updated ${relTime(live.at)}` : "Connecting…"}</span>
            <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", live.loading && "animate-spin")} />} onClick={refreshAll}>
              Refresh
            </Button>
          </>
        }
      />

      {/* KPI strip */}
      <div className="grid grid-cols-3 gap-3 min-[1760px]:grid-cols-6">
        <Kpi
          label="Requests / min"
          value={fmt(l?.rpm)}
          loading={live.loading}
          spark={l?.rpmSeries}
          sparkTone="accent"
          delta={l ? deltaOf(l.rpmSeries, "the last 30 minutes' average", "none") : undefined}
          foot={l ? `Uptime ${l.uptime}` : live.error ?? " "}
          onClick={() => setSection("health")}
        />
        <Kpi
          label="API latency p95"
          value={fmt(l?.p95)}
          unit="ms"
          loading={live.loading}
          spark={series("p95")}
          alert={l?.p95 !== null && l?.p95 !== undefined && l.p95 > 300 ? "bad" : l?.p95 && l.p95 > 150 ? "warn" : undefined}
          foot={l?.db !== null && l?.db !== undefined ? `Database ${l.db} ms` : " "}
          onClick={() => setSection("health")}
        />
        <Kpi
          label="Server errors (5xx)"
          value={fmt(l?.e5xx)}
          loading={live.loading}
          spark={series("e5xx")}
          sparkTone="bad"
          alert={l?.e5xx ? (l.e5xx > 10 ? "bad" : "warn") : undefined}
          foot="Last minute"
          onClick={() => setSection("health")}
        />
        <Kpi label="Realtime connections" value={fmt(l?.ws)} loading={live.loading} spark={series("ws")} foot="Launchers connected now" onClick={() => setSection("health")} />
        <Kpi
          label="Sign-ins (24h)"
          value={fmt(a?.logins)}
          loading={auth.loading}
          spark={a?.series}
          sparkTone="ok"
          delta={a ? deltaOf(a.series, "the hourly average today", "up") : undefined}
          foot={a?.sessions !== null && a?.sessions !== undefined ? `${a.sessions.toLocaleString()} active sessions` : " "}
          onClick={() => setSection("auth")}
        />
        <Kpi
          label="Failed sign-ins"
          value={failRate === null ? fmt(a?.failures) : `${(failRate * 100).toFixed(1)}`}
          unit={failRate === null ? undefined : "%"}
          loading={auth.loading}
          alert={failRate !== null && failRate > 0.1 ? "bad" : failRate !== null && failRate > 0.05 ? "warn" : undefined}
          foot={a ? `${fmt(a.failures)} failures of ${fmt((a.logins ?? 0) + (a.failures ?? 0))} attempts` : " "}
          onClick={() => setSection("auth")}
        />
      </div>

      {/* Traffic + queue */}
      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.75fr)_minmax(340px,1fr)]">
        <Widget
          title="API traffic"
          icon={<TrendingUp />}
          meta={l?.rpmSeries.length ? `Requests per minute, last ${l.rpmSeries.length} min` : undefined}
          action={<WidgetLink onClick={() => setSection("health")}>Health</WidgetLink>}
          bodyClassName="flex flex-col"
        >
          <Gate loading={live.loading} error={live.error} empty={!l?.rpmSeries.length} onRetry={() => void live.reload()} emptyTitle="No traffic history" emptyBody="The live metrics endpoint didn't send a per-minute series." skeleton={4}>
            <AreaChart data={l?.rpmSeries ?? []} height={212} fill labelAt={(i) => ago(i, l?.rpmSeries.length ?? 0, "m")} />
          </Gate>
        </Widget>
        <Widget
          title="Needs a decision"
          icon={<Inbox />}
          meta={triage.items.length ? `${triage.items.length} open` : undefined}
          action={<WidgetLink onClick={() => setSection("inbox")}>Triage</WidgetLink>}
          bodyClassName="p-2"
        >
          <Gate
            loading={triage.loading}
            error={triage.errors[0] ?? null}
            empty={!triage.items.length}
            onRetry={triage.reload}
            emptyTitle="Queue is clear"
            emptyBody="No open guild reports, live throttles, dead invites or degraded services."
            skeleton={5}
          >
            <div className="space-y-px">
              {triage.items.slice(0, 6).map((it) => (
                <TriageRow
                  key={it.id}
                  item={it}
                  onClick={() => (it.entity ? openEntity(it.entity) : it.section ? setSection(it.section) : setSection("inbox"))}
                />
              ))}
            </div>
            {triage.items.length > 6 && (
              <button type="button" onClick={() => setSection("inbox")} className="mt-1 w-full rounded-lg py-2 text-center text-[11.5px] text-fg-3 hover:bg-white/[0.03] hover:text-fg">
                {triage.items.length - 6} more in triage
              </button>
            )}
          </Gate>
        </Widget>
      </div>

      {/* Services · activity · sign-ins */}
      <div className="mt-3 grid gap-3 min-[1100px]:grid-cols-2 min-[1760px]:grid-cols-3">
        <Widget
          title="Service health"
          icon={<HeartPulse />}
          meta={services.data ? <StatusChip tone={services.data.aggregate === "ok" ? "ok" : "warn"}>{services.data.aggregate}</StatusChip> : undefined}
          action={<WidgetLink onClick={() => setSection("health")} />}
        >
          <Gate loading={services.loading} error={services.error} empty={!services.data?.list.length} onRetry={() => void services.reload()} emptyTitle="No services reported" skeleton={6}>
            <ServiceBoard list={services.data?.list ?? []} dense />
          </Gate>
        </Widget>
        <Widget title="Live staff activity" icon={<Activity />} meta={audit.at ? `updated ${relTime(audit.at)}` : undefined} action={<WidgetLink onClick={() => setSection("audit")}>All</WidgetLink>} bodyClassName="p-2">
          <Gate loading={audit.loading} error={audit.error} empty={!audit.data?.rows.length} onRetry={() => void audit.reload()} emptyTitle="No staff actions yet" emptyBody="Bans, flags, broadcasts and other changes show up here as they happen." skeleton={6}>
            <div className="space-y-px">
              {(audit.data?.rows ?? []).slice(0, 7).map((r, i) => (
                <ActivityRow key={pickAdminString(r, ["id"], String(i))} r={r} compact />
              ))}
            </div>
          </Gate>
        </Widget>
        <Widget title="Sign-ins" icon={<KeyRound />} meta={a?.series.length ? `per hour, last ${a.series.length} h` : undefined} action={<WidgetLink onClick={() => setSection("auth")} />} className="min-[1100px]:col-span-2 min-[1760px]:col-span-1">
          <Gate loading={auth.loading} error={auth.error} empty={!a} onRetry={() => void auth.reload()} emptyTitle="No sign-in data" skeleton={4}>
            {a && (
              <div className="space-y-5">
                {a.series.length > 2 && <Columns data={a.series} height={96} labelAt={(i) => ago(i, a.series.length, "h")} />}
                {a.providers.some((p) => p.logins !== null) && (
                  <div>
                    <div className="mb-2 text-[11px] text-fg-3">By provider, 24h</div>
                    <ShareBar parts={a.providers.filter((p) => p.logins !== null).map((p) => ({ label: p.name, value: p.logins ?? 0 }))} />
                  </div>
                )}
              </div>
            )}
          </Gate>
        </Widget>
      </div>

      {/* Chloe · community · notices */}
      <div className="mt-3 grid gap-3 min-[1100px]:grid-cols-2 min-[1760px]:grid-cols-3">
        <Widget title="Chloe" icon={<Bot />} meta={c?.series.length ? `actions per day, ${c.series.length} days` : undefined} action={<WidgetLink onClick={() => setSection("chloe")} />}>
          <Gate loading={chloe.loading} error={chloe.error} empty={!c} onRetry={() => void chloe.reload()} emptyTitle="No Chloe data" skeleton={4}>
            {c && (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <MiniStat label="Today" value={fmt(c.today)} />
                  <MiniStat label="Pending" value={<span className={c.pending ? "text-warn" : undefined}>{fmt(c.pending)}</span>} />
                  <MiniStat label="Quota hits" value={fmt(c.quotaHits)} />
                </div>
                {c.series.length > 2 && <Columns className="mt-4" data={c.series} height={64} labelAt={(i) => ago(i, c.series.length, "d")} />}
                {c.quotaTotal !== null && c.today !== null && (
                  <div className="mt-3 text-[11px] text-fg-3">
                    {Math.round((c.today / Math.max(1, c.quotaTotal)) * 100)}% of today's combined quota ({c.quotaTotal.toLocaleString()}) used by {fmt(c.users)} people
                  </div>
                )}
              </>
            )}
          </Gate>
        </Widget>
        <Widget title="Guilds" icon={<Castle />} meta={g.length ? `${g.length} total` : undefined} action={<WidgetLink onClick={() => setSection("guilds")} />}>
          <Gate loading={guilds.loading} error={guilds.error} empty={!g.length} onRetry={() => void guilds.reload()} emptyTitle="No guilds yet" skeleton={4}>
            <div className="grid grid-cols-4 gap-2">
              <MiniStat label="Listed" value={g.filter(isListed).length} />
              <MiniStat label="Unlisted" value={g.filter((x) => !isListed(x)).length} />
              <MiniStat label="Verified" value={g.filter((x) => pickAdminBool(x, ["is_verified"])).length} />
              <MiniStat label="Reported" value={<span className={g.some((x) => openReports(x) > 0) ? "text-bad" : undefined}>{g.filter((x) => openReports(x) > 0).length}</span>} />
            </div>
            <div className="mt-4 space-y-1">
              {topGuilds.map((x) => {
                const m = pickAdminNumber(x, ["member_count", "members"]) ?? 0;
                return (
                  <button key={rowId(x, "guild_id")} type="button" onClick={() => openEntity({ kind: "guild", id: rowId(x, "guild_id"), label: guildName(x) })} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-white/[0.03]">
                    <Glyph name={guildName(x)} hue={hueFor(guildName(x))} size={22} />
                    <span className="w-[38%] min-w-0 truncate text-[12px] text-fg">{guildName(x)}</span>
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <span className="block h-full rounded-full bg-fg-3" style={{ width: `${(m / maxMembers) * 100}%` }} />
                    </span>
                    <span className="w-10 text-right text-[11px] text-fg-2 tabular">{m}</span>
                  </button>
                );
              })}
            </div>
          </Gate>
        </Widget>
        <Widget title="Last sent to players" icon={<Megaphone />} action={<WidgetLink onClick={() => setSection("comms")}>Broadcasts</WidgetLink>} className="min-[1100px]:col-span-2 min-[1760px]:col-span-1">
          <Gate loading={notices.loading && updates.loading} error={notices.error && updates.error} empty={!notices.data?.length && !updates.data?.length} emptyTitle="Nothing sent yet" emptyBody="Broadcasts and hotfix notices appear here once published." skeleton={4}>
            <ul className="space-y-3">
              {[...(notices.data ?? []).slice(0, 2).map((r) => ({ r, kind: "notice" as const })), ...(updates.data ?? []).slice(0, 2).map((r) => ({ r, kind: "hotfix" as const }))].map(({ r, kind }, i) => (
                <li key={`${kind}-${pickAdminString(r, ["id"], String(i))}`} className="flex gap-3">
                  <span className={cn("mt-1 w-[3px] shrink-0 self-stretch rounded-full", kind === "hotfix" ? "bg-info/60" : pickAdminString(r, ["user_id"], "") ? "bg-fg-4" : "bg-accent/70")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[12.5px] font-medium text-fg">{pickAdminString(r, ["title", "subject", "name"])}</span>
                      {kind === "hotfix" && pickAdminString(r, ["version"], "") && <span className="font-mono text-[10.5px] text-info">{pickAdminString(r, ["version"])}</span>}
                    </div>
                    <div className="truncate text-[11px] text-fg-3">
                      {kind === "hotfix" ? "Hotfix notice" : pickAdminString(r, ["user_id"], "") ? `To ${pickAdminString(r, ["user_id"])}` : "Broadcast to everyone"} · {relTime(r.created_at)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Gate>
        </Widget>
      </div>
    </div>
  );
}
