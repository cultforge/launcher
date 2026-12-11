/** Throttles: create a rate limit (with presets), then live and lifted ones as tables with a rule drawer. */
import { useState } from "react";
import { ArrowRight, RefreshCw, Trash } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { adminApi } from "@/lib/adminApi";
import { pickAdminNumber, pickAdminString, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { CopyId, exactTime, Mono, RelTime, StatusPill } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { Field, Select, TextInput } from "@/components/adminkit/forms";
import { PageBody, PageHeader, Panel, Tabs } from "@/components/adminkit/shell";
import { DataTable, type Column } from "@/components/adminkit/table";
import { deleteLimit } from "../actions";
import { askConfirm } from "../confirmStore";
import { limitEnds, useLimits } from "../feeds";
import { RawJson } from "../ui";

const SCOPES = [
  { value: "user", label: "User", key: "usr_…" },
  { value: "ip", label: "IP address", key: "203.0.113.7" },
  { value: "path", label: "API path", key: "/v1/…" },
  { value: "global", label: "Everyone", key: "optional label" },
];

const PRESETS = [
  { name: "Login brute force", scope: "ip", times: 10, seconds: 60, ttl: 3600, reason: "Login brute force" },
  { name: "Scraper burst", scope: "path", times: 30, seconds: 60, ttl: 86_400, reason: "Scraper burst" },
  { name: "DM spam", scope: "user", times: 5, seconds: 300, ttl: 7200, reason: "DM spam" },
];

const WINDOWS = [10, 30, 60, 300, 3600];
const TTLS = [600, 3600, 7200, 21_600, 86_400, 604_800];

const secs = (v: number) => (v >= 86_400 && v % 86_400 === 0 ? `${v / 86_400} d` : v >= 3600 && v % 3600 === 0 ? `${v / 3600} h` : v >= 60 && v % 60 === 0 ? `${v / 60} min` : `${v} s`);
const scopeLabel = (r: Rec) => { const v = pickAdminString(r, ["scope", "kind"], ""); return SCOPES.find((x) => x.value === v)?.label ?? v; };
const limitKey = (r: Rec) => pickAdminString(r, ["id", "key", "name"], "");
const windowOf = (r: Rec) => pickAdminNumber(r, ["seconds", "window_seconds", "window", "period"]);

const columns: Column<Rec>[] = [
  { id: "scope", header: "Scope", width: 100, sort: (r) => pickAdminString(r, ["scope", "kind"], ""), cell: (r) => scopeLabel(r) },
  { id: "key", header: "Key", width: "22%", sort: (r) => pickAdminString(r, ["key", "name", "id"], ""), cell: (r) => <Mono className="block truncate text-fg">{pickAdminString(r, ["key", "name", "id"])}</Mono> },
  {
    id: "limit",
    header: "Limit",
    width: 130,
    sort: (r) => pickAdminNumber(r, ["times", "limit", "max"]),
    cell: (r) => {
      const w = windowOf(r);
      return (
        <span className="tabular">
          {pickAdminString(r, ["times", "limit", "max"])} <span className="text-fg-3">/ {w !== null ? secs(w) : "—"}</span>
        </span>
      );
    },
  },
  { id: "reason", header: "Reason", cell: (r) => <span className="block truncate">{pickAdminString(r, ["reason", "note"], "No reason recorded")}</span> },
  { id: "set", header: "Set", width: 100, sort: (r) => -(toTime(r.created_at) ?? 0), cell: (r) => <RelTime at={toTime(r.created_at)} className="text-fg-3" /> },
  { id: "ends", header: "Ends", width: 110, sort: (r) => limitEnds(r) ?? Number.MAX_SAFE_INTEGER, cell: (r) => <RelTime at={limitEnds(r)} empty="Never" /> },
];

export function ThrottlesSection() {
  const now = useNow(15_000);
  const list = useLimits();
  const [scope, setScope] = useState("ip");
  const [key, setKey] = useState("");
  const [times, setTimes] = useState("10");
  const [seconds, setSeconds] = useState(60);
  const [ttl, setTtl] = useState(3600);
  const [reason, setReason] = useState("");
  const [tab, setTab] = useState<"live" | "ended">("live");
  const [open, setOpen] = useState<string | null>(null);
  const sc = SCOPES.find((s) => s.value === scope)!;
  const valid = (scope === "global" || key.trim()) && Number(times) > 0;
  const all = list.data ?? [];
  const live = all.filter((r) => {
    const e = limitEnds(r);
    return e === null || e > now;
  });
  const ended = all.filter((r) => {
    const e = limitEnds(r);
    return e !== null && e <= now;
  });
  const openRec = all.find((r) => limitKey(r) === open) ?? null;

  const create = () =>
    askConfirm({
      title: "Create throttle",
      target: `${sc.label.toLowerCase()}: ${key.trim() || "everyone"}`,
      risk: scope === "global" ? "high" : "low",
      effects: [`At most ${times} requests every ${secs(seconds)}.`, `Lifts itself after ${secs(ttl)}.`, ...(scope === "global" ? ["Applies to every caller of the API."] : [])],
      undo: "Undo: lift it from the list on this page.",
      body: reason.trim() ? <>Reason: {reason.trim()}</> : undefined,
      confirmLabel: "Create throttle",
      run: () => adminApi.createRateLimit({ scope, key: key.trim(), times: Number(times), seconds, ttl_seconds: ttl, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      success: "Throttle created",
      invalidates: ["limits"],
      after: () => {
        setKey("");
        setReason("");
      },
    });

  return (
    <div>
      <PageHeader
        title="Throttles"
        meta={live.length > 0 && <StatusPill tone="warn">{live.length} in force</StatusPill>}
        desc="Cap how often a user, an IP or an API path can call CultForge. Every throttle lifts itself after a while."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", list.loading && "animate-spin")} />} onClick={() => void list.reload()}>
            Refresh
          </Button>
        }
      />
      <PageBody>
        <Panel title="New throttle" meta="lifts itself after the duration you pick">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) create();
            }}
          >
            <div className="grid gap-3 [grid-template-columns:140px_minmax(160px,1.2fr)_100px_120px_120px_minmax(160px,1.4fr)]">
              <Field label="Scope">
                <Select value={scope} onChange={(e) => setScope(e.target.value)}>
                  {SCOPES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Key" error={scope !== "global" && !key.trim() && key !== "" ? "Required" : null}>
                <TextInput value={key} onChange={(e) => setKey(e.target.value)} placeholder={sc.key} disabled={scope === "global"} className="font-mono text-[12.5px]" />
              </Field>
              <Field label="Max requests">
                <TextInput value={times} onChange={(e) => setTimes(e.target.value.replace(/\D/g, ""))} inputMode="numeric" invalid={!(Number(times) > 0)} className="tabular" />
              </Field>
              <Field label="Per">
                <Select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
                  {WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {secs(w)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Lifts after">
                <Select value={ttl} onChange={(e) => setTtl(Number(e.target.value))}>
                  {TTLS.map((w) => (
                    <option key={w} value={w}>
                      {secs(w)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Reason (audit log)">
                <TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="why" />
              </Field>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
              <span className="text-[12px] text-fg-3">Presets</span>
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setScope(p.scope);
                    setTimes(String(p.times));
                    setSeconds(p.seconds);
                    setTtl(p.ttl);
                    setReason(p.reason);
                  }}
                  className="h-7 rounded-md border border-line px-2.5 text-[12px] text-fg-2 hover:border-line-2 hover:text-fg"
                >
                  {p.name} <span className="text-fg-4">· {p.times}/{secs(p.seconds)}</span>
                </button>
              ))}
              <Button type="submit" size="sm" variant="primary" className="ml-auto" disabled={!valid}>
                Create throttle…
              </Button>
            </div>
          </form>
        </Panel>

        <div>
          <div className="border-b border-line">
            <Tabs
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "live", label: "In force", count: live.length },
                { id: "ended", label: "Lifted on their own", count: ended.length },
              ]}
            />
          </div>
          <DataTable
            className="mt-3"
            label="Throttles"
            rows={tab === "live" ? live : ended}
            columns={columns}
            rowKey={(r) => limitKey(r)}
            loading={list.loading}
            error={list.error}
            onRetry={() => void list.reload()}
            activeKey={open}
            onRowClick={(r) => setOpen(limitKey(r))}
            rowTone={tab === "live" ? () => "warn" : undefined}
            defaultSort={{ id: "set", dir: "asc" }}
            empty={tab === "live" ? { title: "No throttles in force", body: "Nothing is being rate-limited beyond the defaults." } : { title: "Nothing lifted yet", body: "Throttles that ran out stay on record here until removed." }}
            rowMenu={(r) => [
              { label: "View rule", icon: <ArrowRight />, onSelect: () => setOpen(limitKey(r)) },
              "sep",
              { label: tab === "live" ? "Lift now…" : "Remove…", icon: <Trash />, danger: true, onSelect: () => deleteLimit(r) },
            ]}
          />
        </div>
      </PageBody>

      <RuleDrawer r={openRec} now={now} onClose={() => setOpen(null)} />
    </div>
  );
}

function RuleDrawer({ r, now, onClose }: { r: Rec | null; now: number; onClose: () => void }) {
  const ends = r ? limitEnds(r) : null;
  const start = r ? toTime(r.created_at) : null;
  const total = ends && start ? ends - start : null;
  const left = ends ? Math.max(0, ends - now) : null;
  const w = r ? windowOf(r) : null;
  const isLive = ends === null || ends > now;
  return (
    <DetailDrawer
      open={!!r}
      onClose={onClose}
      label="Throttle"
      header={
        r && (
          <EntityHeader
            title={<span className="font-mono text-[14px]">{pickAdminString(r, ["key", "name", "id"])}</span>}
            status={<StatusPill tone={isLive ? "warn" : "neutral"}>{isLive ? "In force" : "Lifted"}</StatusPill>}
            sub={`${scopeLabel(r)} throttle`}
          />
        )
      }
      footer={
        r && (
          <Button size="sm" variant="danger" icon={<Trash className="size-3.5" />} onClick={() => deleteLimit(r, { after: onClose })}>
            {isLive ? "Lift now…" : "Remove…"}
          </Button>
        )
      }
    >
      {r && (
        <>
          <PropertyList
            items={[
              ["Rule id", <CopyId key="i" id={limitKey(r)} />],
              ["Scope", scopeLabel(r)],
              ["Limit", `${pickAdminString(r, ["times", "limit", "max"])} requests per ${w !== null ? secs(w) : "—"}`],
              ["Reason", pickAdminString(r, ["reason", "note"], "No reason recorded")],
              ["Set", start ? exactTime(start) : "—"],
              ["Ends", ends ? exactTime(ends) : "Never"],
            ]}
          />
          {isLive && left !== null && (
            <>
              <SubHeading className="mt-5" right={<span className="text-[11.5px] text-fg-3 tabular">lifts {left > 3600_000 ? `in ${Math.round(left / 3600_000)} h` : `in ${Math.max(1, Math.round(left / 60_000))} min`}</span>}>
                Time left
              </SubHeading>
              <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
                <div className="h-full rounded-full bg-warn/70" style={{ width: `${total ? (left / total) * 100 : 100}%` }} />
              </div>
            </>
          )}
          <SubHeading className="mt-5">Raw record</SubHeading>
          <RawJson value={r} title="Rate limit JSON" />
        </>
      )}
    </DetailDrawer>
  );
}
