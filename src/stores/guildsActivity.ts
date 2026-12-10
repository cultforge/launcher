/**
 * Guild game activity (RX01): the game log and the live share of each guild
 * server, both reported by CultAgent on the server machine.
 *
 * - `GET /v1/guilds/{gid}/agents/events` (helper `api/list_recent_agent_gameplay_events_for_a_guild`):
 *   joins, leaves, deaths (cause, killer), advancements. Paged with `before`.
 * - `GET /v1/guilds/{gid}/agents/live?guild_server_id=` (manifest id
 *   `api/composed_aternos-style_live_share_(runtime_+_players_+_events)`; the
 *   helper alias `get_guild_server_live_share_snapshot` drops query params):
 *   runtime state, TPS, roster, recent events, and the `room` to subscribe to.
 * - Realtime: `{type:"live_share.join", payload:{room}}` up the helper socket,
 *   `live_share` frames back (always the public view). The helper doesn't
 *   re-join rooms when its own upstream socket reconnects, so rooms are joined
 *   again on `socket_open`, on the helper's "Presence connected" log and every
 *   few minutes (joins are idempotent on the server).
 *
 * Staff (owner, `agent.view`/`agent.manage`/`guild.edit`) get `visibility:"full"`:
 * console lines and coordinates. Everyone else gets the sanitised view.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { Server } from "@/data/types";
import { useGuilds } from "./guilds";
import { useServers } from "./servers";
import { useSocial } from "./social";

type Row = Record<string, unknown>;

export type GameEventKind = "death" | "advancement" | "join" | "leave" | "chat" | "server" | "other";
export type Visibility = "public" | "full";

export interface GameEvent {
  id: string;
  guildId: string;
  /** Raw guild server id (not the `guild:` prefixed Server.id). */
  serverId?: string;
  type: string;
  kind: GameEventKind;
  player: string;
  uuid?: string;
  at: number;
  cause?: string;
  killer?: string;
  title?: string;
  playtimeSec?: number;
  /** Staff view only: the raw console line. */
  line?: string;
}

export interface LivePlayer {
  name: string;
  uuid?: string;
  userId?: string;
  ping?: number;
  gamemode?: string;
  dimension?: string;
  health?: number;
  food?: number;
  /** Staff view only. */
  pos?: { x: number; y: number; z: number };
}

export interface LiveShare {
  guildId: string;
  serverId: string;
  state: string;
  status: Server["status"];
  version?: string;
  world?: string;
  tps?: number;
  mspt?: number;
  count: number;
  max: number;
  players: LivePlayer[];
  events: GameEvent[];
  at: number;
  room?: string;
  visibility: Visibility;
}

/** Filters the log can ask the server for (event_type is matched exactly, so each covers the spellings agents use). */
export const EVENT_FILTERS: { id: string; label: string; types: string }[] = [
  { id: "all", label: "Everything", types: "" },
  { id: "deaths", label: "Deaths", types: "player.died,player.death,player.killed,death" },
  { id: "advancements", label: "Advancements", types: "player.advancement,player.achievement,advancement" },
  { id: "sessions", label: "Joins & leaves", types: "player.joined,player.join,player.left,player.leave,player.quit,join,leave" },
];

export interface Feed {
  key: string;
  events: GameEvent[];
  visibility: Visibility;
  loading: boolean;
  more: boolean;
  error?: string;
}

interface ActivityState {
  /** Game log per `${guildId}|${serverId}|${filterId}`. */
  feeds: Record<string, Feed>;
  /** Live share per raw guild server id (null = the server has no live share). */
  live: Record<string, LiveShare | null>;
}

export const useActivity = create<ActivityState>()(() => ({ feeds: {}, live: native ? {} : previewLive() }));

export const feedKey = (guildId: string, serverId = "", filter = "all") => `${guildId}|${serverId}|${filter}`;
export const rawServerId = (id: string) => id.replace(/^guild:/, "");

/* ------------------------------------------------------------------ mapping */

function kindOf(type: string): GameEventKind {
  const t = type.toLowerCase();
  if (/die|death|killed/.test(t)) return "death";
  if (/advancement|achievement/.test(t)) return "advancement";
  if (/join/.test(t)) return "join";
  if (/leave|left|quit|disconnect/.test(t)) return "leave";
  if (/chat/.test(t)) return "chat";
  if (/server|start|stop|crash|restart/.test(t)) return "server";
  return "other";
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

function toEvent(o: Row, guildId: string, serverId?: string): GameEvent | null {
  const type = sc.str(o, "event_type", "type");
  if (!type) return null;
  const p = sc.objOf(o.payload ?? {}, []);
  const adv = p.advancement && typeof p.advancement === "object" ? (p.advancement as Row) : {};
  const killer = p.killer && typeof p.killer === "object" ? sc.str(p.killer as Row, "name", "display_name", "type") : sc.str(p, "killer", "killer_name", "attacker");
  const at = sc.when(o, "occurred_at", "created_at");
  const player = sc.str(o, "minecraft_name") || sc.str(p, "player", "name", "minecraft_name") || "";
  return {
    id: sc.str(o, "id") || `${type}:${player}:${at}`,
    guildId,
    serverId: sc.str(o, "guild_server_id") || serverId || undefined,
    type,
    kind: kindOf(type),
    player,
    uuid: sc.str(o, "minecraft_uuid") || undefined,
    at,
    cause: sc.str(p, "cause", "death_message", "message", "reason") || undefined,
    killer: killer || undefined,
    title: sc.str(p, "title", "advancement_title", "name") || sc.str(adv, "title", "name") || undefined,
    playtimeSec: num(p.playtime_seconds),
    line: sc.str(p, "line", "raw", "console_line") || undefined,
  };
}

function statusOf(state: string): Server["status"] {
  const s = state.toLowerCase();
  if (/start|boot|load|wait/.test(s)) return "starting";
  if (/stop|off|crash|down|dead|exit|error/.test(s)) return "offline";
  return "online";
}

function toPlayer(o: Row): LivePlayer | null {
  const name = sc.str(o, "minecraft_name", "name");
  if (!name) return null;
  const pos = o.position && typeof o.position === "object" ? (o.position as Row) : o;
  const x = num(pos.x ?? o.pos_x);
  const y = num(pos.y ?? o.pos_y);
  const z = num(pos.z ?? o.pos_z);
  return {
    name,
    uuid: sc.str(o, "minecraft_uuid") || undefined,
    userId: sc.str(o, "cultforge_user_id") || undefined,
    ping: num(o.ping_ms),
    gamemode: sc.str(o, "gamemode") || undefined,
    dimension: sc.str(o, "dimension").replace(/^minecraft:/, "") || undefined,
    health: num(o.health),
    food: num(o.food),
    pos: x !== undefined && y !== undefined && z !== undefined ? { x, y, z } : undefined,
  };
}

function toLive(raw: unknown, guildId: string, serverId: string): LiveShare | null {
  const d = sc.objOf(raw, ["data"]);
  const rt = sc.objOf(d.runtime ?? {}, []);
  if (!Object.keys(rt).length && !Array.isArray(d.players)) return null;
  const world = { ...sc.objOf(rt.world ?? {}, []), ...sc.objOf(d.world ?? {}, []) };
  const players = (Array.isArray(d.players) ? (d.players as Row[]) : []).map(toPlayer).filter((p): p is LivePlayer => !!p);
  const state = sc.str(rt, "reported_state") || "unknown";
  const sid = sc.str(d, "guild_server_id") || sc.str(rt, "guild_server_id") || serverId;
  return {
    guildId,
    serverId: sid,
    state,
    status: statusOf(state),
    version: sc.str(rt, "minecraft_version") || undefined,
    world: sc.str(world, "name", "level_name", "world") || undefined,
    tps: num(rt.tps),
    mspt: num(rt.mspt),
    count: num(rt.player_count) ?? players.length,
    max: num(rt.max_players) ?? 0,
    players,
    events: (Array.isArray(d.events) ? (d.events as Row[]) : []).map((e) => toEvent(e, guildId, sid)).filter((e): e is GameEvent => !!e),
    at: sc.when(d, "recorded_at") || sc.when(rt, "recorded_at"),
    room: sc.str(d, "room") || undefined,
    visibility: sc.str(d, "visibility") === "full" ? "full" : "public",
  };
}

/** Live data older than this no longer decides a server's status. */
const FRESH_MS = 10 * 60_000;
export const isFresh = (l: LiveShare | null | undefined, now = Date.now()): l is LiveShare => !!l && now - l.at < FRESH_MS;

/** The live share for a Server, if it's recent enough to trust over a ping. */
export function freshLive(server: Pick<Server, "id" | "scope">): LiveShare | null {
  if (server.scope !== "guild") return null;
  const l = useActivity.getState().live[rawServerId(server.id)];
  return isFresh(l) ? l : null;
}

/* ------------------------------------------------------------------ game log */

const PAGE = 40;

export async function loadFeed(guildId: string, serverId = "", filter = "all", older = false) {
  const key = feedKey(guildId, serverId, filter);
  const prev = useActivity.getState().feeds[key];
  if (prev?.loading) return;
  const set = (f: Partial<Feed>) =>
    useActivity.setState((s) => ({ feeds: { ...s.feeds, [key]: { ...(s.feeds[key] ?? { key, events: [], visibility: "public" as const, loading: false, more: false }), ...f } } }));
  if (!native) {
    if (!prev) set({ events: previewEvents(guildId).filter((e) => (!serverId || e.serverId === serverId) && matches(e, filter)), visibility: "full", more: false });
    return;
  }
  set({ loading: true, error: undefined });
  const before = older && prev?.events.length ? new Date(prev.events[prev.events.length - 1].at).toISOString() : undefined;
  const types = EVENT_FILTERS.find((f) => f.id === filter)?.types || undefined;
  try {
    const raw = await sc.send<Row>("api", "list_recent_agent_gameplay_events_for_a_guild", { guild_id: guildId, limit: PAGE, guild_server_id: serverId || undefined, event_type: types, before });
    const events = sc.listOf(raw, ["data", "events", "items"]).map((e) => toEvent(e, guildId)).filter((e): e is GameEvent => !!e);
    const merged = older ? dedupe([...(prev?.events ?? []), ...events]) : events;
    set({ events: merged, visibility: sc.str(raw ?? {}, "visibility") === "full" ? "full" : "public", loading: false, more: events.length >= PAGE });
  } catch (e) {
    set({ loading: false, error: e instanceof sc.SidecarError && e.status === 403 ? "Join this guild to see its server activity." : e instanceof Error ? e.message : String(e) });
  }
}

const dedupe = (list: GameEvent[]) => {
  const seen = new Set<string>();
  return list.filter((e) => !seen.has(e.id) && seen.add(e.id)).sort((a, b) => b.at - a.at);
};

function matches(e: GameEvent, filter: string): boolean {
  const types = EVENT_FILTERS.find((f) => f.id === filter)?.types;
  if (!types) return true;
  return types.split(",").includes(e.type) || (filter === "deaths" && e.kind === "death") || (filter === "advancements" && e.kind === "advancement") || (filter === "sessions" && (e.kind === "join" || e.kind === "leave"));
}

/** New events from a live frame go on top of the feeds they belong to. */
function pushEvents(guildId: string, serverId: string, events: GameEvent[]) {
  if (!events.length) return;
  useActivity.setState((s) => {
    const feeds = { ...s.feeds };
    let changed = false;
    for (const [key, f] of Object.entries(s.feeds)) {
      const [gid, sid, filter] = key.split("|");
      if (gid !== guildId || (sid && sid !== serverId)) continue;
      const add = events.filter((e) => matches(e, filter) && !f.events.some((x) => x.id === e.id));
      if (!add.length) continue;
      feeds[key] = { ...f, events: dedupe([...add, ...f.events]) };
      changed = true;
    }
    return changed ? { feeds } : s;
  });
}

/* ------------------------------------------------------------------ live share */

const rooms = new Set<string>();
let rejoinTimer = 0;

function joinRoom(room: string) {
  rooms.add(room);
  sc.sendFrame({ type: "live_share.join", payload: { room } });
  if (!rejoinTimer) rejoinTimer = window.setInterval(rejoinAll, 4 * 60_000);
}

function rejoinAll() {
  for (const room of rooms) sc.sendFrame({ type: "live_share.join", payload: { room } });
}

export function leaveAllRooms() {
  for (const room of rooms) sc.sendFrame({ type: "live_share.leave", payload: { room } });
  rooms.clear();
  window.clearInterval(rejoinTimer);
  rejoinTimer = 0;
  played.clear();
  useActivity.setState({ feeds: {}, live: {} });
}

/** Ask for one guild server's live share. 404 means the server has none (no CultAgent reporting). */
export async function loadLive(guildId: string, serverId: string): Promise<LiveShare | null> {
  if (!native) return useActivity.getState().live[serverId] ?? null;
  try {
    const raw = await sc.send("api", "composed_aternos-style_live_share_(runtime_+_players_+_events)", { guild_id: guildId, guild_server_id: serverId, events_limit: 15 });
    const live = toLive(raw, guildId, serverId);
    if (live && live.serverId !== serverId) live.serverId = serverId;
    applyLive(serverId, live);
    if (live?.room) joinRoom(live.room);
    return live;
  } catch (e) {
    if (e instanceof sc.SidecarError && (e.status === 404 || e.status === 403)) applyLive(serverId, null);
    return null;
  }
}

/** Every server of one guild (after hydration and on a slow timer for the open guild). */
export async function loadGuildLive(guildId: string) {
  const servers = useServers.getState().servers.filter((s) => s.guildId === guildId && s.scope === "guild");
  await Promise.all(servers.map((s) => loadLive(guildId, rawServerId(s.id))));
}

function applyLive(serverId: string, live: LiveShare | null) {
  useActivity.setState((s) => {
    const prev = s.live[serverId];
    // Frames are always the public view; a staff member keeps the full flag until the next poll.
    const next = live && prev?.visibility === "full" && live.visibility === "public" ? { ...live, visibility: "full" as const, players: mergePositions(live.players, prev.players) } : live;
    return { live: { ...s.live, [serverId]: next } };
  });
  if (live) {
    patchServer(live);
    markPlaying(live.guildId);
  }
}

const mergePositions = (now: LivePlayer[], before: LivePlayer[]) => now.map((p) => ({ ...p, pos: p.pos ?? before.find((b) => b.name === p.name)?.pos }));

/** A live share wins over the ping for status and players, as long as it's fresh. */
function patchServer(live: LiveShare) {
  if (!isFresh(live)) return;
  useServers.setState((st) => ({
    servers: st.servers.map((s) =>
      s.scope === "guild" && rawServerId(s.id) === live.serverId
        ? {
            ...s,
            status: live.status,
            players: live.status === "offline" ? 0 : live.count,
            max: live.max || s.max,
            history: [...s.history.slice(1), live.status === "offline" ? 0 : live.count],
          }
        : s,
    ),
  }));
}

/** Members seen on a guild server are "playing" (guild member presence isn't published otherwise). */
const played = new Map<string, Set<string>>();
function markPlaying(guildId: string) {
  const live = Object.values(useActivity.getState().live).filter((l): l is LiveShare => !!l && l.guildId === guildId && isFresh(l) && l.status !== "offline");
  const ids = new Set(live.flatMap((l) => l.players.map((p) => p.userId).filter((x): x is string => !!x)));
  const before = played.get(guildId) ?? new Set<string>();
  if (!ids.size && !before.size) return;
  played.set(guildId, ids);
  const friends = useSocial.getState().friends;
  const meId = useSocial.getState().me.id;
  useGuilds.setState((s) => {
    const members = s.members.map((m) => {
      if (m.guildId !== guildId || !m.userId) return m;
      if (ids.has(m.userId)) return m.presence === "playing" ? m : { ...m, presence: "playing" as const };
      if (before.has(m.userId)) return { ...m, presence: m.userId === meId ? "online" : (friends.find((f) => f.id === m.userId)?.presence ?? "offline") };
      return m;
    });
    const online = members.filter((m) => m.guildId === guildId && m.presence !== "offline").length;
    return { members, guilds: s.guilds.map((g) => (g.id === guildId ? { ...g, online } : g)) };
  });
}

/* ------------------------------------------------------------------ realtime */

export function handleActivityFrame(f: sc.Frame) {
  if (f.type === "socket_open") return rejoinAll();
  if (f.type === "log" && /presence connected/i.test(String(f.message ?? ""))) return rejoinAll();
  if (f.type === "room.error") {
    const room = sc.str(sc.objOf(f.payload ?? {}, []), "room");
    if (room) rooms.delete(room);
    return;
  }
  if (f.type !== "live_share") return;
  const body = sc.objOf(f.payload ?? f, []);
  const guildId = sc.str(body, "guild_id");
  const serverId = sc.str(body, "guild_server_id");
  if (!guildId || !serverId) return;
  const live = toLive(body, guildId, serverId);
  if (!live) return;
  const prev = useActivity.getState().live[serverId];
  applyLive(serverId, live);
  pushEvents(guildId, serverId, prev ? live.events.filter((e) => !prev.events.some((x) => x.id === e.id)) : live.events);
}

/* ------------------------------------------------------------------ preview */

function previewEvents(guildId: string): GameEvent[] {
  if (guildId !== "g-ash" && guildId !== "g-tide") return [];
  const now = Date.now();
  const M = 60_000;
  const rows: [number, string, string, string, Partial<GameEvent>][] = guildId === "g-tide"
    ? [
        [4, "s-tide", "player.joined", "Marin", {}],
        [30, "s-tide", "player.advancement", "Juno", { title: "Into the Ocean Monument" }],
        [75, "s-tide", "player.died", "Coral", { cause: "drowned", killer: "Drowned" }],
      ]
    : [
        [1, "s-ash", "player.joined", "Kairo", {}],
        [3, "s-hard", "player.died", "Bram", { cause: "was blown up by Creeper", killer: "Creeper", line: "[Server thread/INFO]: Bram was blown up by Creeper" }],
        [9, "s-ash", "player.advancement", "Mira", { title: "Diamonds!" }],
        [14, "s-hard", "player.advancement", "Rook", { title: "We Need to Go Deeper" }],
        [22, "s-ash", "player.left", "Nyx", { playtimeSec: 5_820 }],
        [38, "s-hard", "player.died", "Ilse", { cause: "was slain by Wither Skeleton", killer: "Wither Skeleton" }],
        [51, "s-ash", "player.joined", "Mira", {}],
        [64, "s-trial", "player.advancement", "Vex", { title: "Trial(s) Edition" }],
        [80, "s-hard", "player.died", "Vex", { cause: "fell from a high place" }],
        [95, "s-ash", "player.left", "Bram", { playtimeSec: 2_400 }],
        [130, "s-hard", "server.started", "", {}],
      ];
  return rows.map(([min, serverId, type, player, extra], i) => ({ id: `pe-${guildId}-${i}`, guildId, serverId, type, kind: kindOf(type), player, at: now - min * M, ...extra }));
}

function previewLive(): Record<string, LiveShare> {
  const now = Date.now();
  const pl = (names: string[], dim = "overworld"): LivePlayer[] =>
    names.map((name, i) => ({ name, ping: 30 + ((i * 17) % 60), gamemode: "survival", dimension: i % 3 === 2 ? "the_nether" : dim, health: 20 - (i % 4) * 3, food: 18, pos: { x: 120 + i * 37, y: 64 + i, z: -340 + i * 21 } }));
  const evs = previewEvents("g-ash");
  return {
    "s-ash": { guildId: "g-ash", serverId: "s-ash", state: "running", status: "online", version: "1.20.1", world: "ashen_s2", tps: 19.8, mspt: 21.4, count: 21, max: 80, players: pl(["Kairo", "Mira", "Bram", "Nyx", "Rook", "Ilse"]), events: evs.filter((e) => e.serverId === "s-ash"), at: now - 20_000, room: "guild:g-ash:live:s-ash", visibility: "full" },
    "s-hard": { guildId: "g-ash", serverId: "s-hard", state: "running", status: "online", version: "1.21.1", world: "hardcore_s3", tps: 17.2, mspt: 48.9, count: 9, max: 40, players: pl(["Rook", "Ilse", "Vex"]), events: evs.filter((e) => e.serverId === "s-hard"), at: now - 45_000, room: "guild:g-ash:live:s-hard", visibility: "full" },
    "s-tide": { guildId: "g-tide", serverId: "s-tide", state: "running", status: "online", version: "1.21.4", world: "reef", tps: 20, mspt: 9.1, count: 4, max: 30, players: pl(["Marin", "Juno"]), events: previewEvents("g-tide"), at: now - 30_000, room: "guild:g-tide:live:s-tide", visibility: "public" },
  };
}
