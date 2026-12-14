/**
 * Guild lobbies: live rooms where members gather before playing (API 2026-12-16,
 * `/v1/guilds/{gid}/rooms`). One default lobby per guild, extra ones for those with
 * `lobby.create`. Presence = a heartbeat GET every 30 s while you're in one (the server
 * drops you after 5 min without it); joins, leaves, ready, kicks and launches arrive as
 * `guild.lobby.update` frames on the guilds socket. An API without the routes shows
 * "not available yet" (`unavailable`), never an error screen.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { applyLobbyEvent, isMissingRoute, sortLobbies, toLobby, type Lobby } from "@/lib/guildLobby";
import { skipWhileBusy } from "@/lib/timeout";
import { onSession } from "./account";
import { registerLobbyChannel } from "./guildsLive";
import { useServers } from "./servers";
import { useSocial } from "./social";
import { toast } from "./ui";
import { playServer } from "@/lib/actions";

interface RoomsState {
  lobbies: Record<string, Lobby[]>;
  /** Guilds whose API has no lobby routes yet. */
  unavailable: Record<string, boolean>;
  /** The lobby you're in (one at a time across guilds, like the server). */
  mine: { guildId: string; lobbyId: string } | null;
  busy: boolean;
  /** Why you're no longer in a lobby you were in (kicked / timed out / connection). */
  dropped: { guildId: string; lobbyId: string; reason: string } | null;
}

export const useRooms = create<RoomsState>(() => ({ lobbies: {}, unavailable: {}, mine: null, busy: false, dropped: null }));

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const missing = (e: unknown) => e instanceof sc.SidecarError && isMissingRoute(e.status, e.message);
const me = () => useSocial.getState().me.id;
const ids = (guildId: string, lobbyId: string) => ({ guild_id: guildId, room_id: lobbyId });
const subscribed = new Set<string>();

function put(guildId: string, list: Lobby[]) {
  for (const l of list) if (l.channelId) registerLobbyChannel(guildId, l.id, l.channelId);
  const mine = list.find((l) => l.you?.inLobby);
  useRooms.setState((s) => ({
    lobbies: { ...s.lobbies, [guildId]: sortLobbies(list) },
    unavailable: { ...s.unavailable, [guildId]: false },
    mine: mine ? { guildId, lobbyId: mine.id } : s.mine?.guildId === guildId ? null : s.mine,
  }));
  syncHeartbeat();
}

function putOne(guildId: string, rec: Lobby) {
  const list = useRooms.getState().lobbies[guildId] ?? [];
  put(guildId, list.some((l) => l.id === rec.id) ? list.map((l) => (l.id === rec.id ? rec : l)) : [...list, rec]);
}

/** Load a guild's lobbies and follow them live. Quietly marks the guild `unavailable` on an older API. */
export async function loadLobbies(guildId: string): Promise<void> {
  if (!native || !guildId) return;
  ensureStarted();
  try {
    const list = sc.listOf(await sc.send("guilds", "list_guild_lobbies", { guild_id: guildId }), ["data"]).map(toLobby).filter((l): l is Lobby => !!l);
    put(guildId, list);
    subscribe(guildId);
  } catch (e) {
    if (missing(e)) useRooms.setState((s) => ({ unavailable: { ...s.unavailable, [guildId]: true } }));
  }
}

function subscribe(guildId: string) {
  subscribed.add(guildId);
  sc.sendFrame({ type: "guild.lobby.subscribe", payload: { guild_id: guildId } });
}

async function act(label: string, guildId: string, fn: () => Promise<unknown>): Promise<Lobby | null> {
  if (useRooms.getState().busy) return null;
  useRooms.setState({ busy: true });
  try {
    const rec = toLobby(sc.objOf(await fn(), ["data"]));
    if (rec) putOne(guildId, rec);
    return rec;
  } catch (e) {
    if (missing(e)) useRooms.setState((s) => ({ unavailable: { ...s.unavailable, [guildId]: true } }));
    else toast({ title: label, body: errMsg(e), tone: "bad" });
    return null;
  } finally {
    useRooms.setState({ busy: false });
  }
}

/** Join a lobby (the guild's default one when no id is given). Leaves any other lobby, as the server does. */
export async function joinLobby(guildId: string, lobbyId?: string): Promise<boolean> {
  ensureStarted();
  let id = lobbyId;
  if (!id) {
    await loadLobbies(guildId);
    id = useRooms.getState().lobbies[guildId]?.find((l) => l.isDefault)?.id;
  }
  if (!id) {
    if (useRooms.getState().unavailable[guildId]) toast({ title: "Guild lobbies aren't available yet", body: "CultForge's servers haven't been updated for lobbies. Try again later.", tone: "warn" });
    return false;
  }
  const prev = useRooms.getState().mine;
  const rec = await act("Couldn't join the lobby", guildId, () => sc.mutate("guilds", "join_guild_lobby", ids(guildId, id)));
  if (!rec) return false;
  if (prev && prev.lobbyId !== rec.id) void loadLobbies(prev.guildId);
  useRooms.setState({ mine: { guildId, lobbyId: rec.id }, dropped: null });
  subscribe(guildId);
  syncHeartbeat();
  return true;
}

export async function leaveLobby(): Promise<void> {
  const mine = useRooms.getState().mine;
  if (!mine) return;
  useRooms.setState({ mine: null, dropped: null });
  syncHeartbeat();
  await act("Couldn't leave the lobby", mine.guildId, () => sc.mutate("guilds", "leave_guild_lobby", ids(mine.guildId, mine.lobbyId)));
}

export async function setReady(ready: boolean): Promise<void> {
  const mine = useRooms.getState().mine;
  if (mine) await act("Couldn't change ready", mine.guildId, () => sc.mutate("guilds", "set_guild_lobby_ready", { ...ids(mine.guildId, mine.lobbyId), ready }));
}

export async function kickFromLobby(guildId: string, lobbyId: string, userId: string): Promise<void> {
  await act("Couldn't remove them from the lobby", guildId, () => sc.mutate("guilds", "kick_from_guild_lobby", { ...ids(guildId, lobbyId), user_id: userId }));
}

export async function createLobby(guildId: string, name: string, targetServerId?: string): Promise<string | null> {
  const rec = await act("Couldn't create the lobby", guildId, () => sc.mutate("guilds", "create_guild_lobby", { guild_id: guildId, name, target_server_id: targetServerId }));
  return rec?.id ?? null;
}

export async function setLobbyServer(guildId: string, lobbyId: string, serverId: string | null): Promise<void> {
  await act("Couldn't change the lobby's server", guildId, () => sc.mutate("guilds", "update_guild_lobby", { ...ids(guildId, lobbyId), target_server_id: serverId }, "PATCH"));
}

export async function deleteLobby(guildId: string, lobbyId: string): Promise<void> {
  try {
    await sc.mutate("guilds", "delete_guild_lobby", ids(guildId, lobbyId), "DELETE");
    useRooms.setState((s) => ({ lobbies: { ...s.lobbies, [guildId]: (s.lobbies[guildId] ?? []).filter((l) => l.id !== lobbyId) } }));
  } catch (e) {
    toast({ title: "Couldn't delete the lobby", body: errMsg(e), tone: "bad" });
  }
}

/** Start the lobby's server (when an agent hosts it and it's off) and tell everyone in the lobby to join. */
export async function startFromLobby(serverId?: string): Promise<boolean> {
  const mine = useRooms.getState().mine;
  if (!mine || useRooms.getState().busy) return false;
  useRooms.setState({ busy: true });
  try {
    const d = sc.objOf(await sc.mutate("guilds", "start_guild_lobby_server", { ...ids(mine.guildId, mine.lobbyId), server_id: serverId }), ["data"]);
    const rec = toLobby(d.lobby);
    if (rec) putOne(mine.guildId, rec);
    return true;
  } catch (e) {
    const body = (e instanceof sc.SidecarError ? e.body : null) as Record<string, unknown> | null;
    const detail = body && typeof body.detail === "object" && body.detail ? (body.detail as Record<string, unknown>) : null;
    toast({ title: "Couldn't start from the lobby", body: (detail && sc.str(detail, "message")) || errMsg(e), tone: "warn" });
    return false;
  } finally {
    useRooms.setState({ busy: false });
  }
}

/* ---------------------------------------------------------------- presence */

let beat = 0;
const tick = skipWhileBusy(async () => {
  const mine = useRooms.getState().mine;
  if (!mine) return;
  try {
    const rec = toLobby(sc.objOf(await sc.send("guilds", "get_guild_lobby", ids(mine.guildId, mine.lobbyId)), ["data"]));
    if (!rec) return;
    putOne(mine.guildId, rec);
    if (!rec.you?.inLobby) drop(mine, "You were away too long and left the lobby.");
  } catch (e) {
    if (e instanceof sc.SidecarError && e.status === 404) drop(mine, "That lobby was closed.");
  }
});

function syncHeartbeat() {
  const on = !!useRooms.getState().mine;
  if (on && !beat) beat = window.setInterval(() => void tick(), 30_000);
  if (!on && beat) {
    window.clearInterval(beat);
    beat = 0;
  }
}

function drop(was: { guildId: string; lobbyId: string }, reason: string) {
  const mine = useRooms.getState().mine;
  if (!mine || mine.lobbyId !== was.lobbyId) return;
  useRooms.setState({ mine: null, dropped: { ...was, reason } });
  syncHeartbeat();
}

/* ---------------------------------------------------------------- realtime */

function onLobbyFrame(f: sc.Frame) {
  if (f.type === "socket_open" || (f.type === "log" && /guilds chat connected/i.test(String(f.message ?? "")))) {
    // A new socket has no subscriptions: subscribe again and catch up on what we missed.
    for (const g of subscribed) void loadLobbies(g);
    return;
  }
  if (f.type !== "guild.lobby.update") return;
  const p = sc.objOf(f.payload ?? {}, []);
  const guildId = sc.str(p, "guild_id");
  if (!guildId) return;
  const uid = me();
  const list = applyLobbyEvent(useRooms.getState().lobbies[guildId] ?? [], p, uid);
  useRooms.setState((s) => ({ lobbies: { ...s.lobbies, [guildId]: list } }));
  const mine = useRooms.getState().mine;
  const lobbyId = sc.str(sc.objOf(p.lobby ?? {}, []), "id") || sc.str(p, "lobby_id");
  if (!mine || mine.lobbyId !== lobbyId) return;
  const event = sc.str(p, "event");
  if (event === "kick" && sc.str(p, "user_id") === uid) {
    drop(mine, "You were removed from the lobby.");
    toast({ title: "Removed from the lobby", tone: "warn" });
  } else if (event === "delete") {
    drop(mine, "That lobby was closed.");
  } else if (event === "launch") {
    const sid = sc.str(sc.objOf(p.launch ?? {}, []), "server_id");
    const server = useServers.getState().servers.find((x) => x.id === `guild:${sid}` || x.id === sid);
    toast({
      title: sc.str(p, "user_id") === uid ? "Lobby is heading in" : "Your lobby is heading in",
      body: server ? `${server.name} is ${sc.str(sc.objOf(p.power ?? {}, []), "state") === "starting" ? "starting up" : "up"}. Join when you're ready.` : undefined,
      tone: "ok",
      ttl: 20_000,
      action: server ? { label: "Join", run: () => playServer(useServers.getState().servers.find((x) => x.id === server.id) ?? server) } : undefined,
    });
  }
}

let started = false;
/** Follow lobby frames and sign-outs from the first use on. */
function ensureStarted() {
  if (started) return;
  started = true;
  sc.onFrame(onLobbyFrame);
  onSession({
    signedIn: () => undefined,
    signedOut: () => {
      subscribed.clear();
      useRooms.setState({ lobbies: {}, unavailable: {}, mine: null, dropped: null });
      syncHeartbeat();
    },
  });
}
