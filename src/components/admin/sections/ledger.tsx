/** Invite and audit table columns shared by the guild, invite and person pages (the other sections keep theirs in columns.tsx). */
import { Copy, EyeOff } from "lucide-react";
import { copy } from "@/lib/actions";
import { pickAdminNumber, pickAdminString, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { Mono, RelTime, StatusPill, type KitTone } from "@/components/adminkit/bits";
import type { Column } from "@/components/adminkit/table";
import { revokeInvite } from "../actions";
import { inviteCode, inviteState, type InviteState } from "../feeds";
import { GuildLink } from "../ui";

export const INVITE_STATE: Record<InviteState, { label: string; tone: KitTone }> = {
  active: { label: "Active", tone: "ok" },
  open: { label: "No expiry", tone: "info" },
  expiring: { label: "Expires < 24h", tone: "warn" },
  expired: { label: "Expired", tone: "neutral" },
  full: { label: "Used up", tone: "neutral" },
};

/** Invite table columns, shared with a guild's page. */
export function inviteColumns(now: number, withGuild: boolean): Column<Rec>[] {
  return [
    {
      id: "code",
      header: "Code",
      width: 150,
      sort: (r) => inviteCode(r),
      cell: (r) => {
        const st = inviteState(r, now);
        return <Mono className={cn("text-[12px]", st === "expired" || st === "full" ? "text-fg-3 line-through decoration-fg-4" : "text-fg")}>{inviteCode(r)}</Mono>;
      },
    },
    ...(withGuild
      ? [{ id: "guild", header: "Guild", sort: (r: Rec) => pickAdminString(r, ["guild_name", "guild_id"], ""), cell: (r: Rec) => <GuildLink id={pickAdminString(r, ["guild_id"], "")} name={pickAdminString(r, ["guild_name", "guild_id"])} className="text-[12.5px]" /> }]
      : []),
    {
      id: "uses",
      header: "Uses",
      width: 96,
      align: "right",
      sort: (r) => pickAdminNumber(r, ["uses", "use_count", "used"]) ?? 0,
      cell: (r) => {
        const max = pickAdminNumber(r, ["max_uses", "maxUses"]);
        return (
          <span className="tabular">
            {pickAdminNumber(r, ["uses", "use_count", "used"]) ?? 0}
            <span className="text-fg-4">{max !== null ? ` / ${max}` : ""}</span>
          </span>
        );
      },
    },
    { id: "state", header: "State", width: 128, sort: (r) => inviteState(r, now), cell: (r) => <StatusPill tone={INVITE_STATE[inviteState(r, now)].tone}>{INVITE_STATE[inviteState(r, now)].label}</StatusPill> },
    { id: "expires", header: "Expires", width: 110, sort: (r) => toTime(r.expires_at ?? r.expires), cell: (r) => <RelTime at={toTime(r.expires_at ?? r.expires)} empty="Never" /> },
    { id: "by", header: "Created by", width: withGuild ? "16%" : undefined, sort: (r) => pickAdminString(r, ["created_by", "creator_name", "creator_id"], ""), cell: (r) => <span className="block truncate text-fg-3">{pickAdminString(r, ["created_by", "creator_name", "creator_id"])}</span> },
  ];
}

export const inviteMenu = (r: Rec) => [
  { label: "Copy code", icon: <Copy />, onSelect: () => copy(inviteCode(r), "Code copied") },
  "sep" as const,
  { label: "Revoke…", icon: <EyeOff />, danger: true, onSelect: () => revokeInvite(r) },
];

