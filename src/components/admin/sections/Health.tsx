/** Health: traffic, latency and every service, refreshed while you watch. */
import { CircleCheck, RefreshCw, TriangleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { RelTime, StatusPill } from "@/components/adminkit/bits";
import { Callout, PageBody, PageHeader, Panel, StatStrip } from "@/components/adminkit/shell";
import { DataTable, type Column } from "@/components/adminkit/table";
import { AreaChart } from "../charts";
import { fmt, useLive, useServices, type LivePoint } from "../feeds";
import { toneOf } from "../hooks";
import { RawJson } from "../ui";
import { serviceColumns } from "./opsColumns";

const t2 = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const sampleColumns: Column<LivePoint>[] = [
  { id: "at", header: "Time", sort: (p) => p.at, cell: (p) => <span className="text-fg-3 tabular">{t2(p.at)}</span> },
  { id: "rpm", header: "Req/min", align: "right", sort: (p) => p.rpm, cell: (p) => <span className="tabular">{fmt(p.rpm)}</span> },
  { id: "p95", header: "p95", align: "right", sort: (p) => p.p95, cell: (p) => <span className={cn("tabular", p.p95 && p.p95 > 150 && "text-warn")}>{fmt(p.p95, " ms")}</span> },
  { id: "db", header: "DB", align: "right", sort: (p) => p.db, cell: (p) => <span className="tabular">{fmt(p.db, " ms")}</span> },
  { id: "e5xx", header: "5xx", align: "right", sort: (p) => p.e5xx, cell: (p) => <span className={cn("tabular", p.e5xx ? "text-bad" : "")}>{fmt(p.e5xx)}</span> },
  { id: "ws", header: "Sockets", align: "right", sort: (p) => p.ws, cell: (p) => <span className="tabular">{fmt(p.ws)}</span> },
];

export function HealthSection() {
  useNow(15_000);
  const live = useLive();
  const services = useServices();
  const l = live.data;
  const s = services.data;
  const bad = (s?.list ?? []).filter((x) => toneOf(x.status) !== "ok");
  const hist = l?.history ?? [];
  const n = l?.rpmSeries.length ?? 0;

  return (
    <div>
      <PageHeader
        title="Health"
        desc="Live API metrics refresh every 15 seconds and services every 30."
        meta={s && <StatusPill tone={bad.length ? "warn" : "ok"}>{bad.length ? `${bad.length} of ${s.list.length} need attention` : "All healthy"}</StatusPill>}
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw className={cn("size-3.5", (live.loading || services.loading) && "animate-spin")} />}
            onClick={() => {
              void live.reload();
              void services.reload();
            }}
          >
            Refresh
          </Button>
        }
      />
      <PageBody>
        {bad.length > 0 && (
          <Callout tone="warn" icon={<TriangleExclamationPoint />} title={`${bad.length} of ${s!.list.length} services need attention`}>
            {bad.map((b) => `${b.name}: ${b.note || b.status}`).join(" · ")}
          </Callout>
        )}

        <StatStrip
          items={[
            { label: "Uptime", value: l?.uptime ?? "—", sub: "API process" },
            { label: "Requests / min", value: fmt(l?.rpm), sub: "Server-reported" },
            { label: "API latency p95", value: fmt(l?.p95, " ms"), sub: "Under 150 ms is healthy", tone: l?.p95 && l.p95 > 300 ? "bad" : l?.p95 && l.p95 > 150 ? "warn" : undefined },
            { label: "Database ping", value: fmt(l?.db, " ms"), sub: "Round trip from the API", tone: l?.db && l.db > 50 ? "warn" : undefined },
            { label: "Server errors (5xx)", value: fmt(l?.e5xx), sub: "Last minute", tone: l?.e5xx ? (l.e5xx > 10 ? "bad" : "warn") : undefined },
            { label: "Realtime connections", value: fmt(l?.ws), sub: "Open sockets" },
          ]}
        />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(420px,1fr)]">
          <Panel title="Requests per minute" meta={live.at ? <>updated <RelTime at={live.at} /></> : undefined} bodyClassName="flex h-[300px] flex-col">
            {l?.rpmSeries.length ? (
              <AreaChart data={l.rpmSeries} height={260} fill labelAt={(i) => (i === n - 1 ? "now" : `-${n - 1 - i}m`)} />
            ) : (
              <div className="grid flex-1 place-items-center text-center text-[12px] text-fg-3">{live.error ? `Couldn't load metrics: ${live.error}` : live.loading ? "Loading…" : "The metrics endpoint answered without a per-minute history."}</div>
            )}
          </Panel>
          <Panel title="Services" meta={s ? `aggregate: ${s.aggregate}` : undefined} flush actions={services.at ? <span className="text-[11.5px] text-fg-3">checked <RelTime at={services.at} /></span> : undefined}>
            <DataTable
              label="Services"
              bare
              quietFooter
              pageSize={0}
              rows={s?.list ?? []}
              columns={serviceColumns}
              rowKey={(x) => x.name}
              loading={services.loading}
              error={services.error}
              onRetry={() => void services.reload()}
              rowTone={(x) => (toneOf(x.status) === "bad" ? "bad" : toneOf(x.status) === "warn" ? "warn" : undefined)}
              empty={{ title: "No services reported" }}
            />
          </Panel>
        </div>

        <Panel title="Samples this session" meta={`${hist.length} poll${hist.length === 1 ? "" : "s"}`} flush>
          <DataTable
            label="Samples"
            bare
            pageSize={10}
            rows={[...hist].reverse()}
            columns={sampleColumns}
            rowKey={(p) => String(p.at)}
            empty={{ title: "No samples yet", body: "The first sample arrives with the next refresh." }}
          />
        </Panel>

        <div className="grid gap-3 lg:grid-cols-2">
          <RawJson value={l?.rec} title="metrics/live response" />
          <RawJson value={s} title="metrics/services (parsed)" />
        </div>
        {!bad.length && s && (
          <p className="flex items-center gap-1.5 text-[11.5px] text-fg-3">
            <CircleCheck className="size-3.5 text-ok" /> Nothing to do. This page keeps checking.
          </p>
        )}
      </PageBody>
    </div>
  );
}
