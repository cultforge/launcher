/**
 * What your guildmates are doing, from what the guild API already shows guild members: who is on
 * a guild server (the live share's `cultforge_user_id`), who sits in a guild lobby, and who is
 * online (friend presence). Pure. Only people who share a guild with you appear, and only with
 * activity from a guild you share: a player on guild A's server isn't shown to someone who
 * shares only guild B with them.
 */

export type MateStatus = "playing" | "lobby" | "online";

export interface MateInput {
  meId: string;
  guilds: { id: string; name: string }[];
  members: { guildId: string; userId?: string; name: string; hue: number; avatar?: string }[];
  /** Fresh live shares of servers that are up. */
  live: { guildId: string; serverId: string; at: number; players: { userId?: string; dimension?: string; gamemode?: string }[] }[];
  /** Guild lobbies by guild id. */
  lobbies: Record<string, { name: string; members: { userId: string; ready: boolean; online: boolean; joinedAt: number }[] }[]>;
  /** Guild servers by raw server id: display name and the build it runs. */
  servers: Record<string, { name: string; build?: string }>;
  /** CultForge user ids that are online (friend presence). */
  online: Set<string>;
}

export interface Mate {
  userId: string;
  name: string;
  hue: number;
  avatar?: string;
  /** Guilds you share with them. */
  guilds: string[];
  status: MateStatus;
  /** Server name (playing) or lobby name (lobby). */
  where?: string;
  build?: string;
  dimension?: string;
  ready?: boolean;
  since?: number;
}

const RANK: Record<MateStatus, number> = { playing: 0, lobby: 1, online: 2 };

export function guildmates(input: MateInput): Mate[] {
  const guildName = new Map(input.guilds.map((g) => [g.id, g.name]));
  const memberOf = new Map<string, Set<string>>(); // userId → guild ids shared with me
  const people = new Map<string, Mate>();
  for (const m of input.members) {
    if (!m.userId || m.userId === input.meId || !guildName.has(m.guildId)) continue;
    (memberOf.get(m.userId) ?? memberOf.set(m.userId, new Set()).get(m.userId)!).add(m.guildId);
    if (!people.has(m.userId)) people.set(m.userId, { userId: m.userId, name: m.name, hue: m.hue, avatar: m.avatar, guilds: [], status: "online" });
  }
  const shares = (userId: string | undefined, guildId: string) => !!userId && !!memberOf.get(userId)?.has(guildId);
  const found = new Map<string, Mate>();
  const offer = (m: Mate) => {
    const prev = found.get(m.userId);
    if (!prev || RANK[m.status] < RANK[prev.status]) found.set(m.userId, m);
  };

  for (const l of input.live) {
    for (const p of l.players) {
      if (!shares(p.userId, l.guildId)) continue;
      const s = input.servers[l.serverId];
      offer({ ...people.get(p.userId!)!, status: "playing", where: s?.name ?? "a guild server", build: s?.build, dimension: p.dimension, since: l.at });
    }
  }
  for (const [guildId, list] of Object.entries(input.lobbies)) {
    for (const lobby of list) {
      for (const seat of lobby.members) {
        if (!seat.online || !shares(seat.userId, guildId)) continue;
        offer({ ...people.get(seat.userId)!, status: "lobby", where: lobby.name, ready: seat.ready, since: seat.joinedAt || undefined });
      }
    }
  }
  for (const id of input.online) if (people.has(id)) offer(people.get(id)!);

  return [...found.values()]
    .map((m) => ({ ...m, guilds: [...(memberOf.get(m.userId) ?? [])].map((g) => guildName.get(g)!).sort() }))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || a.name.localeCompare(b.name));
}
