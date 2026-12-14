/**
 * Personal servers beyond add/remove (me_game.py): settings, who may join
 * (visibility, join policy, allow/deny lists), kicking players through the
 * primary CultAgent, the live share (owner: /v1/me/servers/{id}/live, others:
 * /v1/servers/{id}/live, realtime `live_share` frames on room
 * `personal:{id}:live`) and discovery of other people's public servers
 * (/v1/servers/discover).
 */
import { useEffect } from "react";
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { Server } from "@/data/types";
import { asRow, dataOf, errText, listOf, num, rawServerId, recordOf, statusOf, strings, text, time, type Row } from "@/lib/apiRows";
import { onSession } from "./account";
import { hydrateServers } from "./guildsLive";
import { useSocial } from "./social";
import { toast } from "./ui";

export type Visibility = "private" | "unlisted" | "public";
export type JoinPolicy = "open" | "allowlist" | "friends" | "guild_members";

export interface PersonalServerDetail {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  address: string;
  port: number;
  /** Address players actually use (a tunnel when the agent set one). */
  effective: string;
  tunnel: boolean;
  requiredBuild: string;
  buildId?: string;
  themeColor: string;
  active: boolean;
  visibility: Visibility;
  joinPolicy: JoinPolicy;
  allowIds: string[];
  allowNames: string[];
  denyIds: string[];
  preferredNode?: string;
}

export interface LivePlayer {
  key: string;
  name: string;
  uuid?: string;
  ping?: number;
  gamemode?: string;
  dimension?: string;
  userId?: string;
}

export interface LiveEvent {
  id: string;
  type: string;
  player: string;
  at: number;
  text: string;
}

export interface LiveSnap {
  room?: string;
  visibility: "full" | "public";
  state?: string;
  version?: string;
  players: number;
  max?: number;
  tps?: number;
  mspt?: number;
  world?: string;
  roster: LivePlayer[];
  events: LiveEvent[];
  recordedAt?: number;
}

/** null = loaded, no live share yet; undefined = not loaded. */
type LiveEntry = LiveSnap | null;

interface PersonalState {
  details: Record<string, PersonalServerDetail>;
  live: Record<string, LiveEntry>;
  discovered: Server[];
  discoverLoaded: boolean;
  discoverLoading: boolean;
}

/* ------------------------------------------------------------------ mapping */

const VIS = new Set(["private", "unlisted", "public"]);
const POL = new Set(["open", "allowlist", "friends", "guild_members"]);

function effectiveOf(o: Row): { effective: string; tunnel: boolean } {
  const source = text(o, "address_source").toLowerCase();
  const eff = text(o, "effective_address", "tunnel_address");
  const effPort = num(o.effective_port ?? o.tunnel_port) ?? 25565;
  if (eff && source !== "configured") return { effective: eff.includes(":") ? eff : `${eff}:${effPort}`, tunnel: true };
  const cfg = text(o, "configured_address", "server_address");
  const port = num(o.configured_port ?? o.port) ?? 25565;
  return { effective: !cfg || cfg.includes(":") || port === 25565 ? cfg : `${cfg}:${port}`, tunnel: false };
}

function toDetail(o: Row | null): PersonalServerDetail | null {
  if (!o) return null;
  const id = text(o, "id");
  if (!id) return null;
  const vis = text(o, "visibility");
  const pol = text(o, "join_policy");
  return {
    id,
    ownerId: text(o, "owner_id"),
    name: text(o, "name"),
    description: text(o, "description"),
    address: text(o, "server_address"),
    port: num(o.port) ?? 25565,
    ...effectiveOf(o),
    requiredBuild: text(o, "required_build"),
    buildId: text(o, "build_id") || undefined,
    themeColor: text(o, "theme_color") || "#7A2CFF",
    active: o.is_active !== false,
    visibility: (VIS.has(vis) ? vis : "private") as Visibility,
    joinPolicy: (POL.has(pol) ? pol : "allowlist") as JoinPolicy,
    allowIds: strings(o.allowlist_user_ids),
    allowNames: strings(o.allowlist_usernames),
    denyIds: strings(o.denylist_user_ids),
    preferredNode: text(o, "preferred_agent_node_id") || undefined,
  };
}

function discoveredServer(o: Row): Server | null {
  const d = toDetail(o);
  if (!d || !d.effective) return null;
  return {
    id: `public:${d.id}`,
    name: d.name || d.effective,
    address: d.effective,
    scope: "public",
    region: d.tunnel ? "Tunnel" : "",
    ping: 0,
    players: 0,
    max: 0,
    status: d.active ? "online" : "offline",
    mc: d.requiredBuild,
    loader: "vanilla",
    tags: ["Community"],
    motd: d.description.split("\n")[0] ?? "",
    favorite: false,
    history: Array(24).fill(0),
    hue: sc.hueFor(d.id),
  };
}

function eventText(type: string, player: string, p: Row): string {
  const who = player || "Someone";
  switch (type) {
    case "join":
    case "player_join":
      return `${who} joined`;
    case "leave":
    case "quit":
    case "player_leave":
      return `${who} left`;
    case "death":
    case "player_death": {
      const killer = text(p, "killer");
      const cause = text(p, "cause", "message");
      return killer ? `${who} was killed by ${killer}` : cause ? `${who} died (${cause.replace(/_/g, " ")})` : `${who} died`;
    }
    case "advancement":
      return `${who} made the advancement ${text(p, "title", "advancement") || "?"}`;
    default:
      return `${who}: ${type.replace(/[._]/g, " ")}`;
  }
}

function toLive(o: Row | null): LiveSnap | null {
  if (!o) return null;
  const rt = asRow(o.runtime);
  const world = { ...asRow(rt.world), ...asRow(o.world) };
  const roster = (Array.isArray(o.players) ? o.players : []).map((x, i): LivePlayer => {
    const r = asRow(x);
    return {
      key: text(r, "minecraft_uuid", "id") || `p${i}`,
      name: text(r, "minecraft_name") || "Player",
      uuid: text(r, "minecraft_uuid") || undefined,
      ping: num(r.ping_ms),
      gamemode: text(r, "gamemode") || undefined,
      dimension: text(r, "dimension") || undefined,
      userId: text(r, "cultforge_user_id") || undefined,
    };
  });
  const events = (Array.isArray(o.events) ? o.events : []).map((x, i): LiveEvent => {
    const r = asRow(x);
    const type = text(r, "event_type").toLowerCase();
    const player = text(r, "minecraft_name");
    return { id: text(r, "id") || `e${i}`, type, player, at: time(r.occurred_at) ?? Date.now(), text: eventText(type, player, asRow(r.payload)) };
  });
  return {
    room: text(o, "room") || undefined,
    visibility: text(o, "visibility") === "public" ? "public" : "full",
    state: text(rt, "reported_state") || undefined,
    version: text(rt, "minecraft_version") || undefined,
    players: num(rt.player_count) ?? roster.length,
    max: num(rt.max_players),
    tps: num(rt.tps),
    mspt: num(rt.mspt),
    world: text(world, "name", "level_name", "world") || undefined,
    roster,
    events,
    recordedAt: time(o.recorded_at ?? rt.recorded_at),
  };
}

export const usePersonal = create<PersonalState>()(() => ({
  details: {},
  live: {},
  discovered: [],
  discoverLoaded: !native,
  discoverLoading: false,
}));

/* ------------------------------------------------------------------ loading */

export async function loadDetail(serverId: string): Promise<PersonalServerDetail | null> {
  const id = rawServerId(serverId);
  try {
    const d = toDetail(recordOf(await sc.send("api", "get_personal_server", { server_id: id })));
    if (d) usePersonal.setState((st) => ({ details: { ...st.details, [id]: d } }));
    return d;
  } catch (e) {
    toast({ title: "Couldn't load the server settings", body: errText(e), tone: "bad" });
    return null;
  }
}

export async function loadDiscover() {
  if (!native) return;
  usePersonal.setState({ discoverLoading: true });
  try {
    const me = useSocial.getState().me.id;
    const raw = await sc.send("api", "discover_public_personal_servers", { limit: 50 });
    const servers = listOf(raw)
      .filter((o) => text(o, "owner_id") !== me)
      .map(discoveredServer)
      .filter((s): s is Server => !!s);
    usePersonal.setState({ discovered: servers, discoverLoaded: true, discoverLoading: false });
  } catch {
    usePersonal.setState({ discoverLoaded: true, discoverLoading: false });
  }
}

/* ------------------------------------------------------------------ changes */

export interface ServerSettings {
  name?: string;
  server_address?: string;
  port?: number;
  description?: string;
  required_build?: string;
  is_active?: boolean;
  visibility?: Visibility;
  join_policy?: JoinPolicy;
  preferred_agent_node_id?: string;
}

export async function updateServer(serverId: string, fields: ServerSettings): Promise<boolean> {
  const id = rawServerId(serverId);
  try {
    const d = toDetail(recordOf(await sc.mutate("api", "update_personal_server", { server_id: id, ...fields }, "PATCH")));
    if (d) usePersonal.setState((s) => ({ details: { ...s.details, [id]: d } }));
    toast({ title: "Saved", tone: "ok" });
    void hydrateServers();
    return true;
  } catch (e) {
    toast({ title: "Couldn't save the server", body: errText(e), tone: "bad" });
    return false;
  }
}

export interface AclInput {
  allowlist_user_ids?: string[];
  allowlist_usernames?: string[];
  denylist_user_ids?: string[];
  remove_deny_user_id?: string;
}

export async function updateAcl(serverId: string, acl: AclInput): Promise<boolean> {
  const id = rawServerId(serverId);
  try {
    const d = toDetail(recordOf(await sc.mutate("api", "update_personal_server_acl", { server_id: id, ...acl })));
    if (d) usePersonal.setState((s) => ({ details: { ...s.details, [id]: d } }));
    return true;
  } catch (e) {
    toast({ title: "Couldn't update who can join", body: errText(e), tone: "bad" });
    return false;
  }
}

/** Kick (or ban: also adds their account to the deny list) through the server's primary node. */
export async function kickPlayer(serverId: string, p: { name: string; userId?: string; ban: boolean; reason?: string }): Promise<boolean> {
  const id = rawServerId(serverId);
  try {
    const out = asRow(dataOf(await sc.mutate("api", "kick_personal_server_player", { server_id: id, minecraft_name: p.name, user_id: p.userId, ban: p.ban, reason: p.reason })));
    const cmd = asRow(out.command);
    toast({ title: `${p.ban ? "Ban" : "Kick"} sent for ${p.name}`, body: text(cmd, "status") === "queued" ? "Your node will apply it within a few seconds." : undefined, tone: "ok" });
    if (p.ban) void loadDetail(serverId);
    return true;
  } catch (e) {
    toast({ title: `Couldn't ${p.ban ? "ban" : "kick"} ${p.name}`, body: errText(e), tone: "bad" });
    return false;
  }
}

/* --------------------------------------------------------------------- live */

export async function loadLive(serverId: string, owner: boolean): Promise<LiveEntry> {
  const id = rawServerId(serverId);
  if (!native) return usePersonal.getState().live[id] ?? null;
  try {
    const raw = owner ? await sc.send("api", "get_personal_server_live_share", { server_id: id }) : await sc.send("api", "get_personal_server_live_share_as_a_viewer", { server_id: id, events_limit: 20 });
    const snap = toLive(recordOf(raw));
    usePersonal.setState((s) => ({ live: { ...s.live, [id]: snap } }));
    return snap;
  } catch (e) {
    const code = statusOf(e);
    if (code === 404 || code === 403) {
      usePersonal.setState((s) => ({ live: { ...s.live, [id]: null } }));
      return null;
    }
    throw e;
  }
}

/** Joined live rooms → how many views use them. */
const rooms = new Map<string, number>();

function onLiveFrame(f: sc.Frame) {
  const type = String(f.type ?? "").toLowerCase();
  if (type === "socket_open") {
    for (const room of rooms.keys()) sc.sendFrame({ type: "live_share.join", payload: { room } });
    return;
  }
  if (type !== "live_share") return;
  const p = asRow(f.payload);
  const id = text(p, "personal_server_id");
  if (!id) return;
  const snap = toLive(p);
  if (!snap) return;
  usePersonal.setState((s) => {
    const prev = s.live[id];
    // Frames carry the public view; keep the owner's richer roster fields where the frame has none.
    return { live: { ...s.live, [id]: prev && prev.visibility === "full" ? { ...snap, visibility: "full" } : snap } };
  });
}

/** Load a personal server's live share and follow its room while mounted. */
export function usePersonalLive(serverId: string | undefined, owner: boolean, enabled = true) {
  useEffect(() => {
    if (!serverId || !enabled || !native) return;
    let room: string | undefined;
    let alive = true;
    const join = (snap: LiveEntry) => {
      if (!alive || !snap?.room || room) return;
      room = snap.room;
      rooms.set(room, (rooms.get(room) ?? 0) + 1);
      if (rooms.get(room) === 1) sc.sendFrame({ type: "live_share.join", payload: { room } });
    };
    void loadLive(serverId, owner).then(join, () => {});
    const t = window.setInterval(() => void loadLive(serverId, owner).then(join, () => {}), 60_000);
    return () => {
      alive = false;
      window.clearInterval(t);
      if (!room) return;
      const n = (rooms.get(room) ?? 1) - 1;
      if (n <= 0) {
        rooms.delete(room);
        sc.sendFrame({ type: "live_share.leave", payload: { room } });
      } else rooms.set(room, n);
    };
  }, [serverId, owner, enabled]);
}

/* -------------------------------------------------------------------- start */

let started = false;
function startPersonal() {
  if (started || !native) return;
  started = true;
  sc.onFrame(onLiveFrame);
  onSession({ signedIn: () => usePersonal.setState({ discoverLoaded: false }), signedOut: () => usePersonal.setState({ details: {}, live: {}, discovered: [], discoverLoaded: false }) });
}
startPersonal();

