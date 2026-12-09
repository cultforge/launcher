import { useEffect } from "react";
import { adminApi } from "@/lib/adminApi";
import { asRecord, pickAdminNumber, pickAdminSeries, pickAdminString, relTime, unwrapAdminRecord, type Rec } from "@/lib/adminParse";
import { useAdmin } from "@/stores/admin";
import { AdminPage, CapabilityBadge, ErrorNote, KeyVals, Panel, RawJson, ReloadButton, StatTile, StatusChip, StepUpButton } from "../ui";
import { toneOf, useAdminLoad, useCapability } from "../hooks";

const num = (n: number | null, suffix = "") => (n === null ? "—" : `${n.toLocaleString()}${suffix}`);

interface Bundle {
  live: Rec | null;
  services: Rec | null;
  chloe: Rec | null;
  raw: Rec;
  errors: string[];
}

async function loadOverview(): Promise<Bundle> {
  const [a, b, c] = await Promise.allSettled([adminApi.metricsLive(), adminApi.metricsServices(), adminApi.chloeOverview()]);
  const val = (p: PromiseSettledResult<unknown>) => (p.status === "fulfilled" ? p.value : { error: p.reason instanceof Error ? p.reason.message : String(p.reason) });
  const rec = (p: PromiseSettledResult<unknown>) => (p.status === "fulfilled" ? (unwrapAdminRecord(p.value) ?? asRecord(p.value)) : null);
  const errors = [a, b, c].filter((p): p is PromiseRejectedResult => p.status === "rejected").map((p) => (p.reason instanceof Error ? p.reason.message : String(p.reason)));
  if (errors.length === 3) throw new Error(errors[0]);
  return { live: rec(a), services: rec(b), chloe: rec(c), raw: { live: val(a), services: val(b), chloe: val(c) }, errors };
}

/** Named service blocks: `{auth: {status, latency_ms}}` or flat `auth_status: "ok"`. */
function servicesOf(svc: Rec | null): { name: string; status: string; latency: number | null; note: string }[] {
  if (!svc) return [];
  const out: { name: string; status: string; latency: number | null; note: string }[] = [];
  for (const [k, v] of Object.entries(svc)) {
    const r = asRecord(v);
    if (r) out.push({ name: k, status: pickAdminString(r, ["status", "state", "health"]), latency: pickAdminNumber(r, ["latency_ms", "ms", "p95_ms", "ping_ms"]), note: pickAdminString(r, ["note", "message", "detail"], "") });
    else if (typeof v === "string" && /_status$/.test(k)) out.push({ name: k.replace(/_status$/, ""), status: v, latency: null, note: "" });
  }
  return out;
}

export function OverviewSection() {
  const { data, loading, error, reload } = useAdminLoad(loadOverview, "overview");
  const catalogCount = useAdmin((s) => s.catalog?.length ?? null);
  const hints = useAdmin((s) => s.hints);
  const checkedAt = useAdmin((s) => s.checkedAt);
  const { expiresAt, state } = useCapability();

  // Live numbers: refresh every 30 s while this view is open.
  useEffect(() => {
    const id = window.setInterval(() => void reload(), 30_000);
    return () => window.clearInterval(id);
  }, [reload]);

  const live = data?.live ?? null;
  const services = servicesOf(data?.services ?? null);
  const aggregate = pickAdminString(data?.services, ["aggregate", "status", "state"]);
  const chloe = data?.chloe ?? null;
  const uptime = pickAdminString(live, ["uptime_human", "uptime"], "") || num(pickAdminNumber(live, ["uptime_seconds", "uptime_s"]), " s");
  const db = pickAdminNumber(live, ["db_ping_ms", "db_ms", "database_ping_ms"]);

  return (
    <AdminPage title="Overview" hint="Live platform health, services and Chloe counters. Refreshes every 30 seconds." actions={<ReloadButton onClick={() => void reload()} loading={loading} />}>
      {error && <ErrorNote message={error} onRetry={() => void reload()} />}
      {data?.errors.length ? <ErrorNote message={`Some metrics are missing: ${data.errors.join(" · ")}`} /> : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Uptime" value={uptime} sub={live ? "API process" : undefined} />
        <StatTile label="Requests / min" value={num(pickAdminNumber(live, ["rpm", "requests_per_minute", "requests_per_min"]))} spark={pickAdminSeries(live, ["rpm_series", "rpm_history", "series"])} />
        <StatTile label="5xx errors" value={num(pickAdminNumber(live, ["errors_5xx", "5xx", "http_5xx"]))} sub="last minute" tone="bad" />
        <StatTile label="Database" value={db !== null ? `${db} ms` : pickAdminString(live, ["db", "database", "db_status"])} sub={pickAdminNumber(live, ["latency_p95_ms"]) !== null ? `API p95 ${pickAdminNumber(live, ["latency_p95_ms"])} ms` : undefined} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_340px]">
        <Panel title="Services" action={aggregate !== "—" ? <StatusChip tone={toneOf(aggregate)}>{aggregate}</StatusChip> : undefined}>
          {services.length ? (
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
              {services.map((s) => (
                <div key={s.name} className="rounded-xl border border-line bg-ink-2 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-medium capitalize text-fg">{s.name}</span>
                    <StatusChip tone={toneOf(s.status)}>{s.status}</StatusChip>
                  </div>
                  <div className="mt-1 truncate text-[11.5px] text-fg-3">{s.note || (s.latency !== null ? `${s.latency} ms` : "—")}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-[12.5px] text-fg-3">{loading ? "Loading…" : "No service data"}</div>
          )}
        </Panel>
        <Panel title="Your step-up" action={<CapabilityBadge />}>
          <KeyVals
            items={[
              ["Expires", state === "active" && expiresAt ? new Date(expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Not elevated"],
              ["Method", hints?.method ?? "—"],
              ["Session age", hints?.sessionAgeMinutes !== null && hints?.sessionAgeMinutes !== undefined ? `${hints.sessionAgeMinutes} min (max ${hints.sessionMaxMinutes})` : "—"],
              ["Catalog", catalogCount === null ? "—" : `${catalogCount} routes`],
              ["Admin checked", checkedAt ? relTime(checkedAt) : "—"],
            ]}
          />
          <div className="mt-4">
            <StepUpButton />
          </div>
        </Panel>
      </div>

      <h3 className="mb-3 mt-7 text-[13px] font-semibold text-fg">Chloe</h3>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Pending actions" value={num(pickAdminNumber(chloe, ["pending", "pending_actions", "queue"]))} tone="warn" />
        <StatTile label="Users" value={num(pickAdminNumber(chloe, ["users", "active_users", "user_count"]))} />
        <StatTile label="Quota hits" value={num(pickAdminNumber(chloe, ["quota_hits", "quota_exceeded"]))} />
        <StatTile label="Actions today" value={num(pickAdminNumber(chloe, ["actions_today", "actions", "action_count"]))} spark={pickAdminSeries(chloe, ["actions_series", "series"])} tone="info" />
      </div>

      <div className="mt-6">
        <RawJson value={data?.raw} title="Overview responses" />
      </div>
    </AdminPage>
  );
}
