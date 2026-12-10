/** Widgets shared by the command center and the pages behind it. */
import type { ReactNode } from "react";
import { Ban, Castle, FileChartColumn, KeyRound, Megaphone, ServerCog, ShieldUser, Ticket, Timer, UserCheck, Wrench } from "lucide-react";
import { cn } from "@/lib/cn";
import { relTime, pickAdminString, fullTime, type Rec } from "@/lib/adminParse";
import { useAdmin } from "@/stores/admin";
import { LatencyBar } from "./charts";
import { auditEntity, auditSummary, auditWhen, weightTone, type Service } from "./feeds";
import { toneOf } from "./hooks";
import { SEV_STYLE, type TriageItem, type TriageKind } from "./triage";
import { IconTile, StatusChip } from "./ui";

/* --------------------------------------------------------------- services */

const SERVICE_HINT: Record<string, string> = {
  auth: "Sign-in and tokens",
  invite: "Invite codes",
  guilds: "Guild data and discovery",
  realtime: "Presence, chat, live updates",
  media: "Avatars, banners, uploads",
  chloe: "Assistant",
};

export function ServiceBoard({ list, dense }: { list: Service[]; dense?: boolean }) {
  return (
    <ul className={cn("divide-y divide-line", dense ? "" : "-my-1")}>
      {list.map((s) => {
        const tone = toneOf(s.status);
        return (
          <li key={s.name} className={cn("grid grid-cols-[minmax(0,1fr)_minmax(80px,1.1fr)_52px] items-center gap-4", dense ? "py-2" : "py-2.5")}>
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={cn("size-2 shrink-0 rounded-full", tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : tone === "bad" ? "bg-bad" : "bg-fg-4")} />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[12.5px] font-medium capitalize text-fg">{s.name}</span>
                  {tone !== "ok" && <StatusChip tone={tone}>{s.status}</StatusChip>}
                </div>
                <div className={cn("truncate text-[11px]", tone !== "ok" && s.note ? "text-warn/90" : "text-fg-3")}>{tone !== "ok" && s.note ? s.note : (SERVICE_HINT[s.name] ?? "Service")}</div>
              </div>
            </div>
            <LatencyBar ms={s.latency} status={tone} />
            <span className="text-right text-[11.5px] text-fg-2 tabular">{s.latency !== null ? `${s.latency} ms` : "—"}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* --------------------------------------------------------------- activity */

function auditIcon(action: string): ReactNode {
  const a = action.toLowerCase();
  if (/unban/.test(a)) return <UserCheck />;
  if (/ban/.test(a)) return <Ban />;
  if (/(roles|admin)/.test(a)) return <ShieldUser />;
  if (/session|auth/.test(a)) return <KeyRound />;
  if (/^guild/.test(a)) return <Castle />;
  if (/^invite/.test(a)) return <Ticket />;
  if (/ratelimit/.test(a)) return <Timer />;
  if (/notification|mail/.test(a)) return <Megaphone />;
  if (/hotfix|update/.test(a)) return <Wrench />;
  if (/report/.test(a)) return <FileChartColumn />;
  return <ServerCog />;
}

export function AuditGlyph({ action, size }: { action: string; size?: number }) {
  return (
    <IconTile tone={weightTone(action)} size={size}>
      {auditIcon(action)}
    </IconTile>
  );
}

export function ActivityRow({ r, compact }: { r: Rec; compact?: boolean }) {
  const openEntity = useAdmin((s) => s.openEntity);
  const action = pickAdminString(r, ["action"], "");
  const entity = auditEntity(r);
  const when = auditWhen(r);
  const actor = pickAdminString(r, ["actor_name", "actor_handle", "actor_id", "actor"]);
  const actorId = pickAdminString(r, ["actor_id"], "");
  const Tag = entity ? "button" : "div";
  return (
    <Tag
      type={entity ? "button" : undefined}
      onClick={entity ? () => openEntity(entity) : undefined}
      className={cn("group flex w-full items-start gap-3 rounded-lg px-2 text-left", compact ? "py-1.5" : "py-2", entity && "hover:bg-white/[0.03]")}
    >
      <AuditGlyph action={action} size={compact ? 26 : 28} />
      <div className="min-w-0 flex-1">
        <div className={cn("text-fg", compact ? "truncate text-[12.5px]" : "line-clamp-2 text-[13px]")}>{auditSummary(r)}</div>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-fg-3">
          <span className="font-mono text-[10.5px] text-fg-4">{action}</span>
          <span>·</span>
          <span
            className={cn(actorId && "hover:text-fg")}
            onClick={
              actorId
                ? (e) => {
                    e.stopPropagation();
                    openEntity({ kind: "user", id: actorId, label: actor });
                  }
                : undefined
            }
          >
            by {actor}
          </span>
        </div>
      </div>
      <span className="shrink-0 pt-0.5 text-[11px] text-fg-3 tabular" title={fullTime(when)}>
        {when ? relTime(when) : ""}
      </span>
    </Tag>
  );
}

/* ----------------------------------------------------------------- triage */


function triageIcon(kind: TriageKind, id: string): ReactNode {
  if (kind === "reports") return <Castle />;
  if (kind === "accounts") return <Ban />;
  if (kind === "abuse") return <Timer />;
  if (kind === "invites") return <Ticket />;
  if (id.startsWith("chloe")) return <KeyRound />;
  if (id.startsWith("report")) return <FileChartColumn />;
  return <ServerCog />;
}

export function TriageRow({ item, active, onClick, right }: { item: TriageItem; active?: boolean; onClick: () => void; right?: ReactNode }) {
  const sev = SEV_STYLE[item.severity];
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", active ? "bg-white/[0.06]" : "hover:bg-white/[0.03]")}
    >
      <IconTile tone={item.severity === "high" ? "bad" : item.severity === "medium" ? "warn" : "neutral"}>{triageIcon(item.kind, item.id)}</IconTile>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium text-fg">{item.title}</div>
        <div className="truncate text-[11px] text-fg-3">{item.detail}</div>
      </div>
      {right ?? (
        <span className={cn("flex shrink-0 items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em]", sev.text)}>
          <span className={cn("size-1.5 rounded-full", sev.dot)} />
          {sev.label}
        </span>
      )}
    </button>
  );
}

/** Two-line metric used inside widgets. */
export function MiniStat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate text-[11px] text-fg-3">{label}</div>
      <div className="mt-0.5 truncate text-[18px] font-semibold tracking-tight text-fg tabular">{value}</div>
      {sub && <div className="truncate text-[11px] text-fg-3">{sub}</div>}
    </div>
  );
}

