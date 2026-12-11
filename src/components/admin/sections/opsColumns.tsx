/** Table columns shared by the command center, Health, Triage and Activity. */
import { cn } from "@/lib/cn";
import { pickAdminString, type Rec } from "@/lib/adminParse";
import { CopyId, Mono, RelTime, StatusPill, type KitTone } from "@/components/adminkit/bits";
import type { Column } from "@/components/adminkit/table";
import { LatencyBar } from "../charts";
import { auditFamily, auditSummary, auditWhen, FAMILY_LABEL, weightTone, type Service } from "../feeds";
import { toneOf } from "../hooks";
import { SEV_STYLE, TRIAGE_KIND_LABEL, type Severity, type TriageItem } from "../triage";

const SERVICE_HINT: Record<string, string> = {
  auth: "Sign-in and tokens",
  invite: "Invite codes",
  guilds: "Guild data and discovery",
  realtime: "Presence, chat, live updates",
  media: "Avatars, banners, uploads",
  chloe: "Assistant",
};

export const serviceColumns: Column<Service>[] = [
  {
    id: "name",
    header: "Service",
    sort: (s) => s.name,
    cell: (s) => (
      <div className="min-w-0 leading-tight">
        <div className="truncate font-medium capitalize text-fg">{s.name}</div>
        <div className={cn("truncate text-[11px]", toneOf(s.status) !== "ok" && s.note ? "text-warn" : "text-fg-3")}>{toneOf(s.status) !== "ok" && s.note ? s.note : (SERVICE_HINT[s.name] ?? "Service")}</div>
      </div>
    ),
  },
  { id: "status", header: "Status", width: 110, sort: (s) => s.status, cell: (s) => <StatusPill tone={toneOf(s.status) as KitTone}>{s.status || "unknown"}</StatusPill> },
  { id: "bar", header: "Latency (log, 1 s)", width: "22%", cell: (s) => <LatencyBar ms={s.latency} status={toneOf(s.status)} /> },
  { id: "ms", header: "ms", width: 72, align: "right", sort: (s) => s.latency ?? -1, cell: (s) => <span className="tabular">{s.latency !== null ? s.latency : "—"}</span> },
];

export const SEV_TONE: Record<Severity, KitTone> = { high: "bad", medium: "warn", low: "neutral" };

export function triageColumns(compact = false): Column<TriageItem>[] {
  const cols: Column<TriageItem>[] = [
    { id: "sev", header: "Severity", width: 96, sort: (i) => ({ high: 0, medium: 1, low: 2 })[i.severity], cell: (i) => <StatusPill tone={SEV_TONE[i.severity]}>{SEV_STYLE[i.severity].label}</StatusPill> },
    {
      id: "title",
      header: "Item",
      sort: (i) => i.title,
      cell: (i) => (
        <div className="min-w-0 leading-tight">
          <div className="truncate font-medium text-fg">{i.title}</div>
          <div className="truncate text-[11px] text-fg-3">{i.detail}</div>
        </div>
      ),
    },
  ];
  if (!compact) cols.push({ id: "kind", header: "Kind", width: 110, sort: (i) => i.kind, cell: (i) => <span className="text-fg-3">{TRIAGE_KIND_LABEL[i.kind]}</span> });
  cols.push({ id: "at", header: "Age", width: 92, sort: (i) => -(i.at ?? 0), cell: (i) => <RelTime at={i.at} className="text-fg-3" /> });
  return cols;
}

export const auditKey = (r: Rec, i = 0) => pickAdminString(r, ["id"], `${pickAdminString(r, ["action"], "")}-${pickAdminString(r, ["created_at", "ts"], "")}-${i}`);
export const actorName = (r: Rec) => pickAdminString(r, ["actor_name", "actor_handle", "actor_id"]);

export function auditColumns(compact = false): Column<Rec>[] {
  const cols: Column<Rec>[] = [
    { id: "when", header: "When", width: 96, sort: (r) => -(auditWhen(r) ?? 0), cell: (r) => <RelTime at={auditWhen(r)} className="text-fg-3" /> },
    {
      id: "action",
      header: "Action",
      width: compact ? 150 : 170,
      sort: (r) => pickAdminString(r, ["action"], ""),
      cell: (r) => {
        const a = pickAdminString(r, ["action"], "");
        return (
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("size-1.5 shrink-0 rounded-full", weightTone(a) === "bad" ? "bg-bad" : weightTone(a) === "info" ? "bg-info" : "bg-fg-4")} />
            <Mono className="truncate text-fg">{a}</Mono>
          </span>
        );
      },
    },
    { id: "summary", header: "Summary", cell: (r) => <span className="block truncate text-fg">{auditSummary(r)}</span> },
    { id: "actor", header: "Actor", width: compact ? 120 : 150, sort: (r) => actorName(r), cell: (r) => <span className="block truncate">{actorName(r)}</span> },
  ];
  if (!compact) {
    cols.push(
      { id: "target", header: "Target", width: 160, cell: (r) => <CopyId id={pickAdminString(r, ["target_name", "target_id", "target"], "")} short={14} /> },
      { id: "family", header: "Family", width: 110, sort: (r) => auditFamily(pickAdminString(r, ["action"], "")), cell: (r) => <StatusPill tone="neutral" dot={false}>{FAMILY_LABEL[auditFamily(pickAdminString(r, ["action"], ""))]}</StatusPill> },
    );
  }
  return cols;
}
