import { useEffect, useState } from "react";
import { Crown, ShieldMinus, ShieldPlus, UserMinus } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import type { Guild, GuildMember } from "@/data/types";
import { compact, hours } from "@/lib/format";
import { isFresh, useActivity } from "@/stores/guildsActivity";
import { kickMember, loadRoles, memberStats, permsOf, rightsOf, setMemberRole, useManage, type GuildRole, type MemberStats } from "@/stores/guildsManage";
import { useServers } from "@/stores/servers";
import { exactTime, Reason, RelTime, RoleChip, StatusPill, type KitTone } from "@/components/adminkit/bits";
import { confirmAction } from "@/components/adminkit/confirm";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { DangerRow, DangerZone } from "@/components/adminkit/forms";
import { Tabs } from "@/components/adminkit/shell";

/** The member's id as the server knows it (the preview uses member ids). */
export const memberKey = (m: GuildMember) => m.userId ?? m.id;

/** Highest role rank the viewer holds (owner outranks everything), for "can I give this role?". */
export function myRank(roles: GuildRole[], owner: boolean, mine: string[]): number {
  if (owner) return 1000;
  return Math.max(0, ...roles.filter((r) => mine.includes(r.name)).map((r) => r.rank));
}

export const PRESENCE: Record<GuildMember["presence"], { label: string; tone: KitTone }> = {
  playing: { label: "Playing", tone: "accent" },
  online: { label: "Online", tone: "ok" },
  away: { label: "Away", tone: "warn" },
  offline: { label: "Offline", tone: "neutral" },
};

/** Colour of the guild role behind a member's coarse role (Leader → GuildMaster). */
export function roleColor(roles: GuildRole[] | undefined, role: GuildMember["role"]): string | undefined {
  const want = role === "Leader" ? "guildmaster" : role.toLowerCase();
  return roles?.find((r) => r.name.toLowerCase() === want)?.color;
}

/** Ask, then remove someone from the guild. */
export function askKick(guild: Guild, member: GuildMember, after?: () => void) {
  confirmAction({
    title: "Remove from guild",
    target: member.name,
    targetSub: memberKey(member),
    effects: [`${member.name} leaves ${guild.name} and loses its channels, builds and servers.`, "They can come back with a new invite."],
    confirmLabel: `Remove ${member.name}`,
    danger: true,
    run: async () => {
      const ok = await kickMember(guild.id, memberKey(member), member.name);
      if (ok) after?.();
      return ok;
    },
  });
}

type Tab = "overview" | "access";

/**
 * A member's details drawer: profile and guild stats, and for people with the
 * rights, role changes and removing them from the guild. Docks inside the
 * guild admin shell; floats over the Members page elsewhere.
 */
export function MemberSheet({ guild, member, onClose }: { guild: Guild; member: GuildMember | null; onClose: () => void }) {
  const perms = useManage((s) => permsOf(s, guild.id));
  const roles = useManage((s) => s.roles[guild.id]);
  const servers = useServers((s) => s.servers);
  const live = useActivity((s) => s.live);
  const rights = rightsOf(perms);
  const [stats, setStats] = useState<MemberStats | null | "loading">("loading");
  const [tab, setTab] = useState<Tab>("overview");
  const id = member ? memberKey(member) : "";

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setStats("loading");
    void memberStats(guild.id, id).then((s) => alive && setStats(s));
    if (rights.assign) void loadRoles(guild.id);
    return () => {
      alive = false;
    };
  }, [guild.id, id, rights.assign]);

  const onServer = member?.userId
    ? Object.values(live).find((l) => l && isFresh(l) && l.guildId === guild.id && l.players.some((p) => p.userId === member.userId))
    : undefined;
  const serverName = onServer ? servers.find((s) => s.id.replace(/^guild:/, "") === onServer.serverId)?.name : undefined;
  const top = myRank(roles ?? [], perms.owner, perms.roles);
  const assignable = (roles ?? []).filter((r) => r.name !== "@everyone").sort((a, b) => b.rank - a.rank);
  const isSelf = !!member?.me;
  const isLeader = member?.role === "Leader";
  const canManage = (rights.assign || rights.members) && !isSelf;
  const shownTab: Tab = canManage ? tab : "overview";
  const s = stats !== "loading" ? stats : null;

  return (
    <DetailDrawer
      open={!!member}
      onClose={onClose}
      label={member ? `${member.name} in ${guild.name}` : "Member"}
      header={
        member && (
          <EntityHeader
            lead={<Avatar name={member.name} hue={member.hue} src={member.avatar} size={40} presence={member.presence} square />}
            title={
              <span className="flex items-center gap-1.5">
                {member.name}
                {isLeader && <Crown className="size-3.5 text-accent" />}
                {isSelf && <span className="text-[12px] font-normal text-fg-3">(you)</span>}
              </span>
            }
            status={<StatusPill tone={PRESENCE[member.presence].tone}>{serverName ? `Playing on ${serverName}` : PRESENCE[member.presence].label}</StatusPill>}
            id={id}
            sub={<RoleChip name={member.role} color={roleColor(roles, member.role)} />}
          />
        )
      }
      tabs={canManage ? <Tabs tabs={[{ id: "overview", label: "Overview" }, { id: "access", label: "Roles & access" }]} value={shownTab} onChange={setTab} /> : undefined}
    >
      {member && shownTab === "overview" && (
        <>
          <SubHeading>Membership</SubHeading>
          <PropertyList
            items={[
              ["Role", <RoleChip key="r" name={member.role} color={roleColor(roles, member.role)} />],
              ["Joined", <span key="j" title={exactTime(member.joinedAt)}>{new Date(member.joinedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</span>],
              ["Status", PRESENCE[member.presence].label],
              ["Playing on", serverName ?? ""],
              ["Last active", member.presence !== "offline" ? "Now" : s?.lastActive ? <RelTime key="l" at={s.lastActive} /> : ""],
              ["Guild XP", member.xp.toLocaleString()],
            ]}
          />
          <SubHeading right={stats === "loading" ? <Spinner className="size-3.5 text-fg-3" /> : undefined}>Guild stats</SubHeading>
          {stats === "loading" ? null : s ? (
            <PropertyList
              items={[
                ["Playtime", hours(s.playtimeMin)],
                ["Level", String(s.level)],
                ["Kills / deaths", `${compact(s.kills)} / ${compact(s.deaths)} · K/D ${s.kd.toFixed(2)}`],
                ["Advancements", compact(s.advancements)],
                ["Mobs killed", compact(s.mobsKilled)],
                ["Blocks mined", compact(s.blocksBroken)],
                ["Blocks placed", compact(s.blocksPlaced)],
                ["Distance", `${compact(Math.round(s.distance))} blocks`],
                ["Messages", compact(s.messages)],
                s.reputation ? ["Reputation", String(s.reputation)] : null,
              ]}
            />
          ) : (
            <p className="rounded-md border border-line px-3 py-3 text-[12px] text-fg-3">No stats yet. They appear once {member.name} plays on a guild server.</p>
          )}
        </>
      )}

      {member && shownTab === "access" && (
        <>
          {isLeader ? (
            <p className="rounded-md border border-line px-3 py-3 text-[12px] text-fg-3">The guild owner's roles can't be changed here, and the owner can't be removed.</p>
          ) : (
            <>
              {rights.assign && (
                <>
                  <SubHeading>Roles</SubHeading>
                  <ul className="divide-y divide-line rounded-md border border-line">
                    {assignable.map((r) => {
                      const locked = !perms.owner && r.rank >= top ? `${r.name} is ranked at or above your own role` : null;
                      return (
                        <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                          <RoleChip name={r.name} color={r.color} />
                          <span className="text-[11px] text-fg-4 tabular">rank {r.rank}</span>
                          <div className="flex-1" />
                          <Reason why={locked}>
                            <Button size="xs" variant="ghost" icon={<ShieldMinus className="size-3" />} disabled={!!locked} onClick={() => void setMemberRole(guild.id, id, member.name, r, false)}>
                              Remove
                            </Button>
                          </Reason>
                          <Reason why={locked}>
                            <Button size="xs" variant="secondary" icon={<ShieldPlus className="size-3" />} disabled={!!locked} onClick={() => void setMemberRole(guild.id, id, member.name, r, true)}>
                              Give
                            </Button>
                          </Reason>
                        </li>
                      );
                    })}
                    {!assignable.length && <li className="px-3 py-3 text-[12px] text-fg-3">{roles ? "No roles to hand out yet." : "Loading roles…"}</li>}
                  </ul>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-fg-4">You can hand out roles ranked below your own. The guild doesn't list a member's roles, so giving one they already have changes nothing.</p>
                </>
              )}
              {rights.members && (
                <DangerZone className="mt-6">
                  <DangerRow
                    title={`Remove from ${guild.tag}`}
                    desc="They leave the guild and lose access to its channels, builds and servers."
                    action={
                      <Button size="sm" variant="danger" icon={<UserMinus className="size-3.5" />} onClick={() => askKick(guild, member, onClose)}>
                        Remove…
                      </Button>
                    }
                  />
                </DangerZone>
              )}
            </>
          )}
        </>
      )}
    </DetailDrawer>
  );
}
