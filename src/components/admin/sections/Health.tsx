/** Health: traffic, latency and every service, refreshed while you watch. */
import { CircleCheck, HeartPulse, RefreshCw, TrendingUp, TriangleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { relTime } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { AreaChart } from "../charts";
import { deltaOf, fmt, useLive, useServices } from "../feeds";
import { toneOf } from "../hooks";
import { Gate, Kpi, PageHead, RawJson, Widget } from "../ui";
import { ServiceBoard } from "../widgets";

export function HealthSection() {
  useNow(15_000);
  const live = useLive();
  const services = useServices();
  const l = live.data;
  const s = services.data;
  const bad = (s?.list ?? []).filter((x) => toneOf(x.status) !== "ok");
  const hist = l?.history ?? [];
  const series = (k: "p95" | "db" | "ws" | "e5xx" | "rpm") => hist.map((p) => p[k]).filter((v): v is number => v !== null);

  return (
    <div>
      <PageHead
        title="Health"
        desc="Live API metrics refresh every 15 seconds and services every 30. Small charts under each number show what this console has seen since you opened it."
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

      {s && (
        <div className={cn("mb-3 flex items-center gap-3 rounded-2xl border px-4 py-3", bad.length ? "border-warn/25 bg-warn/[0.05]" : "border-ok/20 bg-ok/[0.04]")}>
          {bad.length ? <TriangleExclamationPoint className="size-5 shrink-0 text-warn" /> : <CircleCheck className="size-5 shrink-0 text-ok" />}
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold text-fg">{bad.length ? `${bad.length} of ${s.list.length} services need attention` : `All ${s.list.length} services are healthy`}</div>
            <div className="truncate text-[12px] text-fg-3">{bad.length ? bad.map((b) => `${b.name}: ${b.note || b.status}`).join(" · ") : "Nothing to do. This page keeps checking."}</div>
          </div>
          <span className="shrink-0 text-[11px] text-fg-3 tabular">checked {services.at ? relTime(services.at) : "—"}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 min-[1760px]:grid-cols-6">
        <Kpi label="Uptime" value={l?.uptime ?? "—"} loading={live.loading} foot="API process" />
        <Kpi label="Requests / min" value={fmt(l?.rpm)} loading={live.loading} spark={l?.rpmSeries} sparkTone="accent" delta={l ? deltaOf(l.rpmSeries, "the last 30 minutes' average", "none") : undefined} foot="Server-reported" />
        <Kpi label="API latency p95" value={fmt(l?.p95)} unit="ms" loading={live.loading} spark={series("p95")} alert={l?.p95 && l.p95 > 300 ? "bad" : l?.p95 && l.p95 > 150 ? "warn" : undefined} foot="Under 150 ms is healthy" />
        <Kpi label="Database ping" value={fmt(l?.db)} unit="ms" loading={live.loading} spark={series("db")} alert={l?.db && l.db > 50 ? "warn" : undefined} foot="Round trip from the API" />
        <Kpi label="Server errors (5xx)" value={fmt(l?.e5xx)} loading={live.loading} spark={series("e5xx")} sparkTone="bad" alert={l?.e5xx ? (l.e5xx > 10 ? "bad" : "warn") : undefined} foot="Last minute" />
        <Kpi label="Realtime connections" value={fmt(l?.ws)} loading={live.loading} spark={series("ws")} foot="Open sockets" />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(380px,1fr)]">
        <Widget title="Requests per minute" icon={<TrendingUp />} meta={live.at ? `updated ${relTime(live.at)}` : undefined} bodyClassName="flex flex-col">
          <Gate loading={live.loading} error={live.error} empty={!l?.rpmSeries.length} onRetry={() => void live.reload()} emptyTitle="No traffic series" emptyBody="The metrics endpoint answered without a per-minute history." skeleton={5}>
            <AreaChart data={l?.rpmSeries ?? []} height={280} fill labelAt={(i) => (i === (l?.rpmSeries.length ?? 0) - 1 ? "now" : `-${(l?.rpmSeries.length ?? 0) - 1 - i}m`)} />
          </Gate>
        </Widget>
        <Widget title="Services" icon={<HeartPulse />} meta={s ? `aggregate: ${s.aggregate}` : undefined}>
          <Gate loading={services.loading} error={services.error} empty={!s?.list.length} onRetry={() => void services.reload()} emptyTitle="No services reported" skeleton={6}>
            <ServiceBoard list={s?.list ?? []} />
            <div className="mt-3 flex items-center gap-4 border-t border-line pt-3 text-[10.5px] text-fg-3">
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-ok" /> fast</span>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-warn/[0.35]" /> slow zone (150 ms+)</span>
              <span className="ml-auto">log scale to 1 s</span>
            </div>
          </Gate>
        </Widget>
      </div>

      <Widget title="Samples this session" className="mt-3" meta={`${hist.length} poll${hist.length === 1 ? "" : "s"}`} bodyClassName="p-0">
        {hist.length ? (
          <div className="max-h-[260px] overflow-y-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="sticky top-0 bg-ink-1">
                <tr className="border-b border-line text-[10.5px] uppercase tracking-[0.08em] text-fg-3">
                  {["Time", "Req/min", "p95", "DB", "5xx", "Sockets"].map((h) => (
                    <th key={h} className="px-4 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...hist].reverse().map((p) => (
                  <tr key={p.at} className="border-b border-line text-fg-2 last:border-0 tabular">
                    <td className="px-4 py-1.5 text-fg-3">{new Date(p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
                    <td className="px-4 py-1.5">{fmt(p.rpm)}</td>
                    <td className={cn("px-4 py-1.5", p.p95 && p.p95 > 150 && "text-warn")}>{fmt(p.p95, " ms")}</td>
                    <td className="px-4 py-1.5">{fmt(p.db, " ms")}</td>
                    <td className={cn("px-4 py-1.5", p.e5xx ? "text-bad" : "")}>{fmt(p.e5xx)}</td>
                    <td className="px-4 py-1.5">{fmt(p.ws)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-4 py-6 text-center text-[12px] text-fg-3">The first sample arrives with the next refresh.</div>
        )}
      </Widget>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <RawJson value={l?.rec} title="metrics/live response" />
        <RawJson value={s} title="metrics/services (parsed)" />
      </div>
    </div>
  );
}
