import { useEffect, useState } from "react";
import { Crown, Gamepad2, Shield, ShieldMinus, ShieldPlus, UserMinus, X } from "lucide-react";
import { Button, HoldButton, Spinner } from "@/components/ui/Button";
import { Avatar, Chip } from "@/components/ui/kit";
import { Drawer, Menu } from "@/components/ui/Overlay";
import type { Guild, GuildMember } from "@/data/types";
import { ago, compact, hours } from "@/lib/format";
import { isFresh, useActivity } from "@/stores/guildsActivity";
import { kickMember, loadRoles, memberStats, permsOf, rightsOf, setMemberRole, useManage, type GuildRole, type MemberStats } from "@/stores/guildsManage";
import { useServers } from "@/stores/servers";

/** The member's id as the server knows it (the preview uses member ids). */
export const memberKey = (m: GuildMember) => m.userId ?? m.id;

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink-2/60 px-3 py-2.5">
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">{label}</div>
      <div className="mt-0.5 text-[16px] font-semibold tabular">{value}</div>
    </div>
  );
}

/** Highest role rank the viewer holds (owner outranks everything), for "can I give this role?". */
function myRank(roles: GuildRole[], owner: boolean, mine: string[]): number {
  if (owner) return 1000;
  return Math.max(0, ...roles.filter((r) => mine.includes(r.name)).map((r) => r.rank));
}

/**
 * A member's guild stats (kills, deaths, playtime, advancements …) and, for
 * people with the rights, role changes and removing them from the guild.
 */
export function MemberSheet({ guild, member, onClose }: { guild: Guild; member: GuildMember | null; onClose: () => void }) {
  const perms = useManage((s) => permsOf(s, guild.id));
  const roles = useManage((s) => s.roles[guild.id]);
  const servers = useServers((s) => s.servers);
  const live = useActivity((s) => s.live);
  const rights = rightsOf(perms);
  const [stats, setStats] = useState<MemberStats | null | "loading">("loading");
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
  const assignable = (roles ?? []).filter((r) => r.name !== "@everyone" && (perms.owner || r.rank < top));
  const isSelf = !!member?.me;
  const isLeader = member?.role === "Leader";

  return (
    <Drawer open={!!member} onClose={onClose} label={member ? `${member.name} in ${guild.name}` : "Member"} width={420}>
      {member && (
        <>
          <div className="flex items-start gap-3 border-b border-line px-5 pb-4 pt-5">
            <Avatar name={member.name} hue={member.hue} src={member.avatar} size={52} presence={member.presence} square />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[17px] font-semibold">{member.name}</span>
                {isLeader ? <Crown className="size-4 text-accent" /> : member.role === "Officer" ? <Shield className="size-4 text-fg-2" /> : null}
              </div>
              <div className="mt-0.5 text-[12px] text-fg-3">
                {member.role} · joined {ago(member.joinedAt)}
              </div>
              {serverName && (
                <Chip tone="accent" className="mt-2 h-5" icon={<Gamepad2 className="size-3" />}>
                  Playing on {serverName}
                </Chip>
              )}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <section>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">Guild stats</div>
              {stats === "loading" ? (
                <div className="flex items-center gap-2 py-6 text-[12.5px] text-fg-3">
                  <Spinner className="size-3.5" /> Loading…
                </div>
              ) : stats ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <StatCell label="Playtime" value={hours(stats.playtimeMin)} />
                    <StatCell label="Kills" value={compact(stats.kills)} />
                    <StatCell label="Deaths" value={compact(stats.deaths)} />
                    <StatCell label="K/D" value={stats.kd.toFixed(2)} />
                    <StatCell label="Advancements" value={compact(stats.advancements)} />
                    <StatCell label="Mobs" value={compact(stats.mobsKilled)} />
                    <StatCell label="Mined" value={compact(stats.blocksBroken)} />
                    <StatCell label="Placed" value={compact(stats.blocksPlaced)} />
                    <StatCell label="Messages" value={compact(stats.messages)} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 text-[11.5px] text-fg-4">
                    <span>Level {stats.level}</span>
                    <span>{compact(Math.round(stats.distance))} blocks travelled</span>
                    {stats.reputation ? <span>Reputation {stats.reputation}</span> : null}
                    {stats.lastActive && <span>Last active {ago(stats.lastActive)}</span>}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-line px-3 py-4 text-[12.5px] text-fg-3">No stats yet. They appear once {member.name} plays on a guild server.</div>
              )}
            </section>

            {(rights.assign || rights.members) && !isSelf && (
              <section>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">Manage</div>
                {isLeader ? (
                  <p className="text-[12.5px] text-fg-3">The guild owner's roles can't be changed here, and the owner can't be removed.</p>
                ) : (
                  <div className="space-y-3">
                    {rights.assign && (
                      <div className="flex flex-wrap gap-2">
                        <Menu
                          align="start"
                          width={240}
                          trigger={({ toggle }) => (
                            <Button size="sm" variant="secondary" icon={<ShieldPlus className="size-3.5" />} onClick={toggle} disabled={!assignable.length}>
                              Give a role
                            </Button>
                          )}
                          items={assignable.map((r) => ({ label: r.name, hint: `rank ${r.rank}`, icon: <span className="size-2.5 rounded-full" style={{ background: r.color }} />, onSelect: () => void setMemberRole(guild.id, id, member.name, r, true) }))}
                        />
                        <Menu
                          align="start"
                          width={240}
                          trigger={({ toggle }) => (
                            <Button size="sm" variant="ghost" icon={<ShieldMinus className="size-3.5" />} onClick={toggle} disabled={!assignable.length}>
                              Take a role away
                            </Button>
                          )}
                          items={assignable.map((r) => ({ label: r.name, icon: <span className="size-2.5 rounded-full" style={{ background: r.color }} />, onSelect: () => void setMemberRole(guild.id, id, member.name, r, false) }))}
                        />
                      </div>
                    )}
                    {rights.assign && <p className="text-[11.5px] text-fg-4">You can hand out roles ranked below your own. The guild doesn't list a member's roles, so giving one they already have changes nothing.</p>}
                    {rights.members && (
                      <HoldButton
                        icon={<UserMinus className="size-4" />}
                        onConfirm={() => void kickMember(guild.id, id, member.name).then((ok) => ok && onClose())}
                        title="Hold to remove"
                      >
                        Hold to remove from {guild.tag}
                      </HoldButton>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        </>
      )}
    </Drawer>
  );
}
