import { useState } from "react";
import { Play, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/kit";
import { Drawer } from "@/components/ui/Overlay";
import { adminApi } from "@/lib/adminApi";
import { asRecord, extractAdminRows, formatCell, fullTime, pickAdminString, relTime, unwrapAdminData, type Rec } from "@/lib/adminParse";
import { AdminPage, DataTable, ErrorNote, Field, KeyVals, Mono, Panel, RawJson, ReloadButton, SelectField, StatusChip, Toolbar, useAdminConfirm, type Column } from "../ui";
import { toneOf, useAdminLoad } from "../hooks";

/* -------------------------------------------------------------- rate limits */

const SCOPES = [
  { value: "user", label: "User", key: "User id" },
  { value: "ip", label: "IP address", key: "IP address" },
  { value: "path", label: "API path", key: "/v1/…" },
  { value: "global", label: "Global", key: "Optional label" },
];

const secs = (n: unknown) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return formatCell(n);
  if (v >= 3600 && v % 3600 === 0) return `${v / 3600} h`;
  if (v >= 60 && v % 60 === 0) return `${v / 60} min`;
  return `${v} s`;
};

export function RateLimitsSection() {
  const { ask, dialog } = useAdminConfirm();
  const list = useAdminLoad(async () => extractAdminRows(await adminApi.listRateLimits()), "limits");
  const [scope, setScope] = useState("user");
  const [key, setKey] = useState("");
  const [times, setTimes] = useState("60");
  const [seconds, setSeconds] = useState("60");
  const [ttl, setTtl] = useState("3600");
  const [reason, setReason] = useState("");
  const id = (r: Rec) => pickAdminString(r, ["id", "key", "name"], "");
  const valid = (scope === "global" || key.trim()) && Number(times) > 0 && Number(seconds) > 0 && Number(ttl) > 0;

  const create = () =>
    ask({
      title: "Create rate limit",
      target: `${SCOPES.find((s) => s.value === scope)?.label}: ${key.trim() || "everyone"}`,
      body: `At most ${times} requests every ${secs(seconds)}, for the next ${secs(ttl)}.${reason.trim() ? ` Reason: ${reason.trim()}` : ""}`,
      confirmLabel: "Create limit",
      run: () => adminApi.createRateLimit({ scope, key: key.trim(), times: Number(times), seconds: Number(seconds), ttl_seconds: Number(ttl), ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      success: "Rate limit created",
      after: () => {
        setKey("");
        setReason("");
        void list.reload();
      },
    });

  const columns: Column<Rec>[] = [
    { key: "scope", header: "Scope", render: (r) => <StatusChip tone="neutral">{pickAdminString(r, ["scope", "kind"])}</StatusChip> },
    { key: "key", header: "Key", render: (r) => <Mono className="text-fg">{pickAdminString(r, ["key", "name", "id"])}</Mono> },
    { key: "limit", header: "Limit", className: "whitespace-nowrap tabular", render: (r) => `${pickAdminString(r, ["times", "limit", "max"])} / ${secs(r.seconds ?? r.window_seconds ?? r.window ?? r.period)}` },
    { key: "ttl", header: "Expires", className: "whitespace-nowrap", render: (r) => (r.expires_at ? relTime(r.expires_at) : `after ${secs(r.ttl_seconds ?? r.ttl)}`) },
    { key: "reason", header: "Why", render: (r) => <span className="line-clamp-1">{pickAdminString(r, ["reason", "note"])}</span> },
    {
      key: "act",
      header: "",
      className: "w-24 text-right",
      render: (r) => (
        <Button
          size="xs"
          variant="ghost"
          className="text-bad hover:text-bad"
          onClick={() =>
            ask({
              title: "Delete rate limit",
              target: `${pickAdminString(r, ["scope"], "")} ${pickAdminString(r, ["key", "name", "id"])}`.trim(),
              body: "Requests from this key are no longer capped.",
              confirmLabel: "Delete limit",
              danger: true,
              run: () => adminApi.deleteRateLimit(id(r)),
              success: "Rate limit deleted",
              after: () => void list.reload(),
            })
          }
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <AdminPage title="Rate limits" hint="Cap how often a user, IP or API path can call CultForge: at most N requests every so many seconds, for a while." actions={<ReloadButton onClick={() => void list.reload()} loading={list.loading} />}>
      <Panel title="New limit" className="mb-4">
        <form
          className="grid gap-3 md:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) create();
          }}
        >
          <Field label="Scope">
            <SelectField value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Scope">
              {SCOPES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </SelectField>
          </Field>
          <Field label="Key (who / what)" className="md:col-span-2">
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder={SCOPES.find((s) => s.value === scope)?.key} className="font-mono text-[12px]" />
          </Field>
          <Field label="Max requests">
            <Input value={times} onChange={(e) => setTimes(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
          </Field>
          <Field label="Every (seconds)">
            <Input value={seconds} onChange={(e) => setSeconds(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
          </Field>
          <Field label="Expires after (seconds)">
            <Input value={ttl} onChange={(e) => setTtl(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
          </Field>
          <Field label="Reason (optional)" className="md:col-span-2">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this limit exists" />
          </Field>
          <div className="flex items-end">
            <Button type="submit" variant="primary" size="md" disabled={!valid} className="w-full">
              Create limit…
            </Button>
          </div>
        </form>
      </Panel>
      <DataTable columns={columns} rows={list.data ?? []} rowKey={(r, i) => id(r) || String(i)} loading={list.loading} error={list.error} onRetry={() => void list.reload()} empty="No rate limits" />
      {dialog}
    </AdminPage>
  );
}

/* ------------------------------------------------------------------ reports */

const KINDS = [
  { value: "users_summary", label: "Users summary" },
  { value: "guilds_summary", label: "Guilds summary" },
  { value: "chloe_usage", label: "Chloe usage" },
  { value: "security_sessions", label: "Security sessions" },
];

export function ReportsSection() {
  const { ask, dialog } = useAdminConfirm();
  const [kind, setKind] = useState("users_summary");
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const list = useAdminLoad(async () => extractAdminRows(await adminApi.listReports()), "reports");
  const id = (r: Rec) => pickAdminString(r, ["id", "report_id"], "");

  const columns: Column<Rec>[] = [
    { key: "kind", header: "Report", render: (r) => <span className="text-fg">{KINDS.find((k) => k.value === r.kind)?.label ?? pickAdminString(r, ["kind", "type"])}</span> },
    { key: "status", header: "Status", render: (r) => <StatusChip tone={toneOf(pickAdminString(r, ["status"], ""))}>{pickAdminString(r, ["status"])}</StatusChip> },
    { key: "when", header: "Started", className: "whitespace-nowrap", render: (r) => <span title={fullTime(r.created_at)}>{relTime(r.created_at)}</span> },
    { key: "id", header: "Id", render: (r) => <Mono className="text-[11px]">{id(r)}</Mono> },
  ];

  return (
    <AdminPage title="Reports" hint="Run platform reports and read the results." actions={<ReloadButton onClick={() => void list.reload()} loading={list.loading} />}>
      <Toolbar>
        <SelectField value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Report kind" className="w-56">
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </SelectField>
        <Button
          variant="primary"
          icon={<Play className="size-3.5" />}
          onClick={() =>
            ask({
              title: "Run report",
              target: KINDS.find((k) => k.value === kind)?.label ?? kind,
              body: "Runs on the server and is saved to this list.",
              confirmLabel: "Run report",
              run: () => adminApi.runReport({ kind, persist: true }),
              success: "Report started",
              after: () => void list.reload(),
            })
          }
        >
          Run…
        </Button>
      </Toolbar>
      <DataTable
        columns={columns}
        rows={(list.data ?? []).filter(id)}
        rowKey={id}
        loading={list.loading}
        error={list.error}
        onRetry={() => void list.reload()}
        empty="No reports yet"
        onRowClick={(r) => {
          setSelected(id(r));
          setOpen(true);
        }}
        selected={open ? selected : null}
      />
      <Drawer open={open} onClose={() => setOpen(false)} label="Report" width={480}>
        {selected && <ReportDetail key={selected} id={selected} onClose={() => setOpen(false)} />}
      </Drawer>
      {dialog}
    </AdminPage>
  );
}

function ReportDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useAdminLoad(async () => {
    const raw = await adminApi.getReport(id);
    return { report: asRecord(unwrapAdminData(raw)) ?? { id }, raw };
  }, id);
  const r = d.data?.report ?? null;
  const result = asRecord(r?.result) ?? asRecord(r?.data) ?? null;
  return (
    <>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-fg">{r ? (KINDS.find((k) => k.value === r.kind)?.label ?? pickAdminString(r, ["kind", "type"])) : "Report"}</div>
          <Mono className="text-[11px] text-fg-3">{id}</Mono>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {d.error && <ErrorNote message={d.error} onRetry={() => void d.reload()} />}
        {r && (
          <KeyVals
            items={[
              ["Status", <StatusChip key="s" tone={toneOf(pickAdminString(r, ["status"], ""))}>{pickAdminString(r, ["status"])}</StatusChip>],
              ["Started", fullTime(r.created_at)],
              ["Finished", fullTime(r.completed_at)],
              ["Error", pickAdminString(r, ["error", "message"])],
            ]}
          />
        )}
        {result && (
          <div>
            <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-fg-3">Result</div>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(result)
                .filter(([, v]) => v === null || typeof v !== "object")
                .map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-line bg-ink-2 px-3 py-2">
                    <div className="text-[11px] text-fg-3">{k.replace(/_/g, " ")}</div>
                    <div className="mt-0.5 text-[15px] font-semibold text-fg tabular">{formatCell(v)}</div>
                  </div>
                ))}
            </div>
          </div>
        )}
        <RawJson value={d.data?.raw} defaultOpen={!result} />
      </div>
    </>
  );
}
