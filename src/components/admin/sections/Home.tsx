/** Command center: a sober numbers strip, then the queue, services and recent staff activity as tables. */
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Glyph } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { pickAdminNumber, pickAdminString, rowId, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { RelTime, StatusPill } from "@/components/adminkit/bits";
import { PropertyList } from "@/components/adminkit/detail";
import { PageBody, PageHeader, Panel, PanelLink, StatStrip } from "@/components/adminkit/shell";
import { DataTable, EntityCell, type Column } from "@/components/adminkit/table";
import { fmt, guildName, isListed, openReports, useAuthOverview, useChloe, useGuilds, useLive, useNotices, useRecentAudit, useServices, useUpdates } from "../feeds";
import { toneOf } from "../hooks";
import { useTriage } from "../triage";
import { AuditDrawer } from "./Activity";
import { auditColumns, auditKey, serviceColumns, triageColumns } from "./opsColumns";
import { CaseDrawer } from "./Triage";

const members = (g: Rec) => pickAdminNumber(g, ["member_count", "members"]) ?? 0;

const guildColumns: Column<Rec>[] = [
  { id: "name", header: "Guild", cell: (g) => <EntityCell lead={<Glyph name={guildName(g)} hue={hueFor(guildName(g))} size={20} />} title={guildName(g)} /> },
  { id: "members", header: "Members", width: 90, align: "right", cell: (g) => <span className="tabular">{members(g).toLocaleString()}</span> },
  { id: "listed", header: "Discovery", width: 100, cell: (g) => (isListed(g) ? <StatusPill tone="ok">Listed</StatusPill> : <StatusPill>Unlisted</StatusPill>) },
  { id: "reports", header: "Reports", width: 80, align: "right", cell: (g) => <span className={cn("tabular", openReports(g) > 0 ? "text-bad" : "text-fg-4")}>{openReports(g)}</span> },
];

type Sent = { r: Rec; kind: "notice" | "hotfix"; key: string };
const sentColumns: Column<Sent>[] = [
  { id: "title", header: "Title", cell: (s) => <span className="block truncate font-medium text-fg">{pickAdminString(s.r, ["title", "subject", "name"])}</span> },
  {
    id: "kind",
    header: "Kind",
    width: 150,
    cell: (s) => <span className="block truncate text-fg-3">{s.kind === "hotfix" ? `Hotfix ${pickAdminString(s.r, ["version"], "")}` : pickAdminString(s.r, ["user_id"], "") ? "To one person" : "Broadcast"}</span>,
  },
  { id: "at", header: "Sent", width: 96, cell: (s) => <RelTime at={toTime(s.r.created_at)} className="text-fg-3" /> },
];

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
  const [caseId, setCaseId] = useState<string | null>(null);
  const [event, setEvent] = useState<string | null>(null);

  const l = live.data;
  const a = auth.data;
  const c = chloe.data;
  const failRate = a?.logins && a.failures !== null ? a.failures / (a.logins + a.failures) : null;
  const urgent = triage.items.filter((i) => i.severity === "high").length;
  const day = new Date(now).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const g = guilds.data ?? [];
  const topGuilds = [...g].sort((x, y) => members(y) - members(x)).slice(0, 6);
  const auditRows = (audit.data?.rows ?? []).slice(0, 8);
  const sent: Sent[] = [
    ...(notices.data ?? []).slice(0, 3).map((r, i) => ({ r, kind: "notice" as const, key: `n-${pickAdminString(r, ["id"], String(i))}` })),
    ...(updates.data ?? []).slice(0, 3).map((r, i) => ({ r, kind: "hotfix" as const, key: `h-${pickAdminString(r, ["id"], String(i))}` })),
  ];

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
      <PageHeader
        title="Command center"
        desc={
          <>
            {day} · {triage.items.length === 0 && !triage.loading ? "Nothing waiting for a decision." : `${triage.items.length} item${triage.items.length === 1 ? "" : "s"} in triage${urgent ? `, ${urgent} urgent` : ""}.`}
          </>
        }
        actions={
          <>
            <span className="text-[11.5px] text-fg-3">{live.at ? <>Live · updated <RelTime at={live.at} /></> : "Connecting…"}</span>
            <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", live.loading && "animate-spin")} />} onClick={refreshAll}>
              Refresh
            </Button>
          </>
        }
      />
      <PageBody>
        <StatStrip
          items={[
            { label: "Requests / min", value: fmt(l?.rpm), sub: l ? `Uptime ${l.uptime}` : (live.error ?? undefined), onClick: () => setSection("health") },
            { label: "API latency p95", value: fmt(l?.p95, " ms"), sub: l?.db !== null && l?.db !== undefined ? `Database ${l.db} ms` : undefined, tone: l?.p95 && l.p95 > 300 ? "bad" : l?.p95 && l.p95 > 150 ? "warn" : undefined, onClick: () => setSection("health") },
            { label: "Server errors (5xx)", value: fmt(l?.e5xx), sub: "Last minute", tone: l?.e5xx ? (l.e5xx > 10 ? "bad" : "warn") : undefined, onClick: () => setSection("health") },
            { label: "Realtime connections", value: fmt(l?.ws), sub: "Launchers connected now", onClick: () => setSection("health") },
            { label: "Sign-ins (24h)", value: fmt(a?.logins), sub: a?.sessions !== null && a?.sessions !== undefined ? `${a.sessions.toLocaleString()} active sessions` : undefined, onClick: () => setSection("auth") },
            {
              label: "Failed sign-ins",
              value: failRate === null ? fmt(a?.failures) : `${(failRate * 100).toFixed(1)}%`,
              sub: a ? `${fmt(a.failures)} of ${fmt((a.logins ?? 0) + (a.failures ?? 0))} attempts` : undefined,
              tone: failRate !== null && failRate > 0.1 ? "bad" : failRate !== null && failRate > 0.05 ? "warn" : undefined,
              onClick: () => setSection("auth"),
            },
          ]}
        />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel title="Needs a decision" meta={triage.items.length ? `${triage.items.length} open` : undefined} actions={<PanelLink onClick={() => setSection("inbox")}>Open triage</PanelLink>} flush>
            <DataTable
              label="Triage queue"
              bare
              quietFooter
              pageSize={0}
              rows={triage.items.slice(0, 7)}
              columns={triageColumns(true)}
              rowKey={(i) => i.id}
              loading={triage.loading}
              error={triage.errors[0] ?? null}
              onRetry={triage.reload}
              activeKey={caseId}
              onRowClick={(i) => setCaseId(i.id)}
              rowTone={(i) => (i.severity === "high" ? "bad" : undefined)}
              skeleton={5}
              empty={{ title: "Queue is clear", body: "No open guild reports, live throttles, dead invites or degraded services." }}
              footer={triage.items.length > 7 && <PanelLink onClick={() => setSection("inbox")}>{triage.items.length - 7} more in triage</PanelLink>}
            />
          </Panel>
          <Panel
            title="Services"
            meta={services.data && <StatusPill tone={toneOf(services.data.aggregate) === "ok" ? "ok" : "warn"}>{services.data.aggregate}</StatusPill>}
            actions={<PanelLink onClick={() => setSection("health")}>Health</PanelLink>}
            flush
          >
            <DataTable
              label="Services"
              bare
              quietFooter
              pageSize={0}
              rows={services.data?.list ?? []}
              columns={serviceColumns.filter((col) => col.id !== "bar")}
              rowKey={(s) => s.name}
              loading={services.loading}
              error={services.error}
              onRetry={() => void services.reload()}
              rowTone={(s) => (toneOf(s.status) === "bad" ? "bad" : toneOf(s.status) === "warn" ? "warn" : undefined)}
              empty={{ title: "No services reported" }}
            />
          </Panel>
        </div>

        <Panel title="Recent staff activity" meta={audit.at ? <>updated <RelTime at={audit.at} /></> : undefined} actions={<PanelLink onClick={() => setSection("audit")}>View all</PanelLink>} flush>
          <DataTable
            label="Recent staff activity"
            bare
            quietFooter
            pageSize={0}
            rows={auditRows}
            columns={auditColumns(true)}
            rowKey={(r) => auditKey(r)}
            loading={audit.loading}
            error={audit.error}
            onRetry={() => void audit.reload()}
            activeKey={event}
            onRowClick={(r) => setEvent(auditKey(r))}
            skeleton={6}
            empty={{ title: "No staff actions yet", body: "Bans, flags, broadcasts and other changes show up here as they happen." }}
          />
        </Panel>

        <div className="grid gap-5 xl:grid-cols-3">
          <Panel title="Largest guilds" meta={g.length ? `${g.length} total · ${g.filter((x) => openReports(x) > 0).length} reported` : undefined} actions={<PanelLink onClick={() => setSection("guilds")}>Guilds</PanelLink>} flush>
            <DataTable
              label="Guilds"
              bare
              quietFooter
              pageSize={0}
              rows={topGuilds}
              columns={guildColumns}
              rowKey={(x) => rowId(x, "guild_id")}
              loading={guilds.loading}
              error={guilds.error}
              onRetry={() => void guilds.reload()}
              onRowClick={(x) => openEntity({ kind: "guild", id: rowId(x, "guild_id"), label: guildName(x) })}
              skeleton={4}
              empty={{ title: "No guilds yet" }}
            />
          </Panel>
          <Panel title="Last sent to players" actions={<PanelLink onClick={() => setSection("comms")}>Broadcasts</PanelLink>} flush>
            <DataTable
              label="Sent to players"
              bare
              quietFooter
              pageSize={0}
              rows={sent}
              columns={sentColumns}
              rowKey={(s) => s.key}
              loading={notices.loading && updates.loading}
              error={notices.error && updates.error}
              skeleton={4}
              empty={{ title: "Nothing sent yet", body: "Broadcasts and hotfix notices appear here once published." }}
            />
          </Panel>
          <Panel title="Chloe" actions={<PanelLink onClick={() => setSection("chloe")}>Chloe</PanelLink>}>
            {c ? (
              <PropertyList
                items={[
                  ["Actions today", fmt(c.today)],
                  ["Pending", <span key="p" className={c.pending ? "text-warn" : undefined}>{fmt(c.pending)}</span>],
                  ["Quota hits", fmt(c.quotaHits)],
                  ["People using it", fmt(c.users)],
                  ["Combined quota used", c.quotaTotal !== null && c.today !== null ? `${Math.round((c.today / Math.max(1, c.quotaTotal)) * 100)}% of ${c.quotaTotal.toLocaleString()}` : "—"],
                ]}
              />
            ) : (
              <div className="py-4 text-center text-[12px] text-fg-3">{chloe.error ? `Couldn't load: ${chloe.error}` : chloe.loading ? "Loading…" : "No Chloe data"}</div>
            )}
          </Panel>
        </div>
      </PageBody>

      <CaseDrawer item={triage.items.find((i) => i.id === caseId) ?? null} onClose={() => setCaseId(null)} />
      <AuditDrawer r={auditRows.find((r) => auditKey(r) === event) ?? null} onClose={() => setEvent(null)} />
    </div>
  );
}
