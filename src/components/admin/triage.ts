/**
 * The moderation/triage queue, derived from existing staff reads (there is no
 * queue endpoint): guilds with open reports, recent bans, live throttles,
 * dead or full invites, failed reports, Chloe backlog and degraded services.
 */
import { useMemo } from "react";
import { pickAdminNumber, pickAdminString, rowId, toTime, userDisplayName, type Rec } from "@/lib/adminParse";
import type { AdminEntity, AdminSection } from "@/stores/admin";
import { guildName, inviteCode, inviteState, isBanned, limitEnds, openReports, useChloe, useGuilds, useInvites, useLimits, useReports, useServices, useUsers } from "./feeds";

export type TriageKind = "reports" | "accounts" | "abuse" | "invites" | "system";
export type Severity = "high" | "medium" | "low";

export const TRIAGE_KIND_LABEL: Record<TriageKind, string> = {
  reports: "Reports",
  accounts: "Accounts",
  abuse: "Abuse",
  invites: "Invites",
  system: "System",
};

export interface TriageItem {
  id: string;
  kind: TriageKind;
  severity: Severity;
  title: string;
  detail: string;
  /** When it started or happened (ms), for sorting and "age". */
  at: number | null;
  entity?: AdminEntity;
  section?: AdminSection;
  rec?: Rec;
}

export const SEV_STYLE: Record<Severity, { dot: string; label: string; text: string }> = {
  high: { dot: "bg-bad", label: "Urgent", text: "text-bad" },
  medium: { dot: "bg-warn", label: "Soon", text: "text-warn" },
  low: { dot: "bg-fg-4", label: "Review", text: "text-fg-3" },
};

const SEV_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function useTriage(now: number) {
  const guilds = useGuilds();
  const banned = useUsers("", "banned");
  const limits = useLimits();
  const invites = useInvites();
  const reports = useReports();
  const chloe = useChloe();
  const services = useServices(false);

  const items = useMemo(() => {
    const out: TriageItem[] = [];
    for (const g of guilds.data ?? []) {
      const n = openReports(g);
      if (n <= 0) continue;
      const id = rowId(g, "guild_id");
      out.push({
        id: `guild:${id}`,
        kind: "reports",
        severity: n >= 3 ? "high" : "medium",
        title: `${n} open report${n === 1 ? "" : "s"} on ${guildName(g)}`,
        detail: `${pickAdminNumber(g, ["member_count", "members"]) ?? "?"} members · owner ${pickAdminString(g, ["owner_name", "owner_handle", "owner_id"])}`,
        at: toTime(g.reported_at ?? g.last_report_at),
        entity: { kind: "guild", id, label: guildName(g) },
        rec: g,
      });
    }
    for (const u of banned.data?.rows ?? []) {
      if (!isBanned(u)) continue;
      const id = rowId(u, "user_id");
      out.push({
        id: `ban:${id}`,
        kind: "accounts",
        severity: "low",
        title: `Banned: ${userDisplayName(u)}`,
        detail: pickAdminString(u, ["ban_reason", "reason"], "No reason recorded"),
        at: toTime(u.banned_at ?? u.updated_at),
        entity: { kind: "user", id, label: userDisplayName(u) },
        rec: u,
      });
    }
    for (const r of limits.data ?? []) {
      const ends = limitEnds(r);
      if (ends !== null && ends <= now) continue;
      out.push({
        id: `limit:${pickAdminString(r, ["id", "key"], "")}`,
        kind: "abuse",
        severity: "medium",
        title: `Throttled ${pickAdminString(r, ["scope"], "")} ${pickAdminString(r, ["key", "name"])}`.replace(/\s+/g, " "),
        detail: pickAdminString(r, ["reason", "note"], "No reason recorded"),
        at: toTime(r.created_at),
        section: "limits",
        rec: r,
      });
    }
    for (const r of invites.data ?? []) {
      const st = inviteState(r, now);
      if (st !== "expired" && st !== "full") continue;
      out.push({
        id: `invite:${inviteCode(r)}`,
        kind: "invites",
        severity: "low",
        title: `${st === "expired" ? "Expired" : "Used up"} invite ${inviteCode(r)}`,
        detail: `${pickAdminString(r, ["guild_name", "guild_id"])} · still on record, safe to revoke`,
        at: st === "expired" ? toTime(r.expires_at) : toTime(r.created_at),
        section: "invites",
        rec: r,
      });
    }
    for (const r of reports.data ?? []) {
      if (!/fail|error/i.test(pickAdminString(r, ["status"], ""))) continue;
      out.push({
        id: `report:${rowId(r, "report_id")}`,
        kind: "system",
        severity: "low",
        title: `Report failed: ${pickAdminString(r, ["kind", "type"]).replace(/_/g, " ")}`,
        detail: pickAdminString(r, ["error", "message"], "No error recorded"),
        at: toTime(r.created_at),
        section: "reports",
        rec: r,
      });
    }
    const pending = chloe.data?.pending ?? 0;
    if (pending > 0) {
      out.push({ id: "chloe:pending", kind: "system", severity: pending > 20 ? "high" : "low", title: `${pending} Chloe action${pending === 1 ? "" : "s"} pending`, detail: "Expire anything stuck from the Chloe page.", at: null, section: "chloe" });
    }
    for (const s of services.data?.list ?? []) {
      if (/^(ok|up|healthy|operational)$/i.test(s.status)) continue;
      out.push({ id: `svc:${s.name}`, kind: "system", severity: /down|fail|outage/i.test(s.status) ? "high" : "medium", title: `${s.name} is ${s.status}`, detail: s.note || (s.latency !== null ? `${s.latency} ms` : "No detail"), at: null, section: "health" });
    }
    return out.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || (b.at ?? 0) - (a.at ?? 0));
  }, [guilds.data, banned.data, limits.data, invites.data, reports.data, chloe.data, services.data, now]);

  const loading = guilds.loading || banned.loading || limits.loading || invites.loading;
  const errors = [guilds.error, banned.error, limits.error, invites.error, reports.error, chloe.error, services.error].filter((e): e is string => !!e);
  const reload = () => {
    void guilds.reload();
    void banned.reload();
    void limits.reload();
    void invites.reload();
    void reports.reload();
    void chloe.reload();
    void services.reload();
  };
  return { items, loading, errors, reload };
}
