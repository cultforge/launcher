/**
 * Guild lobbies and channel helpers that don't touch the helper: parse the API's lobby
 * records, fold realtime `guild.lobby.update` frames in, and tell a missing route
 * (an API without the 2026-12-16 guild update) from a real error.
 */

type Row = Record<string, unknown>;

export interface LobbySeat {
  userId: string;
  name: string;
  avatar?: string;
  ready: boolean;
  online: boolean;
  joinedAt: number;
}

export interface LobbyYou {
  inLobby: boolean;
  canJoin: boolean;
  canKick: boolean;
  canStart: boolean;
  canManage: boolean;
}

export interface LobbyLaunch {
  by: string;
  at: number;
  serverId: string;
  state: string;
}

export interface Lobby {
  id: string;
  guildId: string;
  name: string;
  isDefault: boolean;
  channelId: string;
  capacity: number;
  targetServerId?: string;
  targetName?: string;
  members: LobbySeat[];
  lastLaunch?: LobbyLaunch;
  /** Viewer rights; only on direct answers (frames carry no viewer flags). */
  you?: LobbyYou;
}

const s = (o: Row, k: string) => (typeof o[k] === "string" ? (o[k] as string) : o[k] == null ? "" : String(o[k]));
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const time = (v: unknown) => (typeof v === "string" && v ? Date.parse(v) || 0 : 0);

export function toLobby(raw: unknown): Lobby | null {
  const o = obj(raw);
  const id = s(o, "id");
  if (!id) return null;
  const target = obj(o.target);
  const launch = obj(o.last_launch);
  const you = o.you && typeof o.you === "object" ? obj(o.you) : null;
  return {
    id,
    guildId: s(o, "guild_id"),
    name: s(o, "name") || "Lobby",
    isDefault: o.default === true,
    channelId: s(o, "channel_id"),
    capacity: Number(o.capacity) || 0,
    targetServerId: s(o, "target_server_id") || undefined,
    targetName: s(target, "name") || undefined,
    members: (Array.isArray(o.members) ? o.members : []).map((m) => {
      const r = obj(m);
      return { userId: s(r, "user_id"), name: s(r, "name") || "Member", avatar: s(r, "avatar_url") || undefined, ready: r.ready === true, online: r.online !== false, joinedAt: time(r.joined_at) };
    }),
    lastLaunch: s(launch, "server_id") ? { by: s(launch, "by"), at: time(launch.at), serverId: s(launch, "server_id"), state: s(launch, "state") } : undefined,
    you: you ? { inLobby: you.in_lobby === true, canJoin: you.can_join === true, canKick: you.can_kick === true, canStart: you.can_start === true, canManage: you.can_manage === true } : undefined,
  };
}

/** Default lobby first, then oldest first (the server's order). */
export const sortLobbies = (list: Lobby[]) => [...list].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

/**
 * Fold one `guild.lobby.update` payload into a guild's lobby list. `me` re-derives
 * `you.inLobby` (frames carry no viewer flags; the rest of `you` is kept).
 */
export function applyLobbyEvent(list: Lobby[], payload: unknown, me: string): Lobby[] {
  const p = obj(payload);
  const event = s(p, "event");
  if (event === "delete") return list.filter((l) => l.id !== s(p, "lobby_id"));
  const next = toLobby(p.lobby);
  if (!next) return list;
  const prev = list.find((l) => l.id === next.id);
  const you = prev?.you ? { ...prev.you, inLobby: next.members.some((m) => m.userId === me) } : undefined;
  const merged = { ...next, you };
  return sortLobbies(prev ? list.map((l) => (l.id === next.id ? merged : l)) : [...list, merged]);
}

/**
 * True when the API (or the helper's manifest of it) has no such route: an API
 * without this update. "Guild not found." and friends are real answers, not this.
 */
export function isMissingRoute(status: number, message: string): boolean {
  if (/not found in (module|schema)/i.test(message)) return true;
  return status === 404 && /^not found\.?$/i.test(message.trim());
}

/** Badge for a channel: the server's unread count, or what arrived here since it was last read. */
export function channelBadge(server: { unread: number; mentions: number } | undefined, local: number, open: boolean): { count: number; mention: boolean } {
  if (open) return { count: 0, mention: false };
  return { count: Math.max(server?.unread ?? 0, local), mention: (server?.mentions ?? 0) > 0 };
}
