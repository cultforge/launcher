/**
 * Online party lobbies (api.py `/v1/lobbies*`, guilds.py
 * `/v1/guilds/{gid}/lobbies`). A host makes a friends or guild party, picks a
 * target server, invites people (they get a `lobby.invite` notification),
 * everyone readies up and the host starts: each launcher then joins the
 * target the same way Play on a server does.
 *
 * The server pushes nothing for lobbies, so the active lobby is polled
 * (every 4 s while forming) and invites come from unread `lobby.invite`
 * notifications. The LAN lobby (`stores/lobby.ts`) is separate and unchanged.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { Server } from "@/data/types";
import { playServer } from "@/lib/actions";
import { asRow, errText, hostPort, listOf, num, recordOf, statusOf, text, time, type Row } from "@/lib/apiRows";
import { onSession } from "./account";
import { useGuilds } from "./guilds";
import { guildInstanceId } from "./guildsLive";
import { useServers } from "./servers";
import { useSocial } from "./social";
import { toast } from "./ui";

export type PartyScope = "friends" | "guild";

export interface PartyMember {
  userId: string;
  name: string;
  avatar?: string;
  host: boolean;
  ready: boolean;
  joinedAt?: number;
}

export interface PartyTarget {
  kind: "guild" | "personal";
  serverId: string;
  guildId?: string;
  ownerId?: string;
  name: string;
  address: string;
  port?: number;
  buildId?: string;
  requiredBuild?: string;
}

export interface PartyLobby {
  id: string;
  hostId: string;
  guildId?: string;
  scope: PartyScope;
  /** forming · starting · in_game · cancelled · closed */
  status: string;
  capacity: number;
  inviteCode: string;
  targetKind?: string;
  targetId?: string;
  target?: PartyTarget;
  members: PartyMember[];
  createdAt?: number;
  startedAt?: number;
}

export interface PartyInvite {
  /** Notification id. */
  id: string;
  lobbyId: string;
  inviteCode: string;
  hostId: string;
  scope: PartyScope;
  guildId?: string;
  at: number;
  /** Filled in from GET /v1/lobbies/{id} when the viewer may peek. */
  lobby?: PartyLobby;
}

interface PartyState {
  lobby: PartyLobby | null;
  loaded: boolean;
  /** The action in flight ("create", "ready", "start"…). */
  busy: string | null;
  invites: PartyInvite[];
  /** Open guild parties you could join. */
  guildLobbies: PartyLobby[];
  /** Lobby ids this launcher already joined the target for. */
  launched: Record<string, true>;
}

export const SHARE_BASE = "https://api.cultforge.com/lobby/";
export const shareLink = (code: string) => `${SHARE_BASE}${code}`;

/** An invite code from a pasted share link or a bare code. */
export function codeFrom(input: string): string {
  const s = input.trim();
  const m = s.match(/\/lobby\/([A-Za-z0-9_-]+)/);
  return (m ? m[1] : s).replace(/[^A-Za-z0-9_-]/g, "");
}

/* ------------------------------------------------------------------ mapping */

function nameFor(userId: string, o: Row): string {
  const f = useSocial.getState().friends.find((x) => x.id === userId);
  return text(o, "handle_name", "username") || f?.name || "Player";
}

function toLobby(o: Row | null): PartyLobby | null {
  if (!o) return null;
  const id = text(o, "id");
  if (!id) return null;
  const hostId = text(o, "host_user_id");
  const t = asRow(o.target);
  const kind = text(t, "kind");
  const target: PartyTarget | undefined =
    (kind === "guild" || kind === "personal") && text(t, "server_id")
      ? {
          kind,
          serverId: text(t, "server_id"),
          guildId: text(t, "guild_id") || undefined,
          ownerId: text(t, "owner_id") || undefined,
          name: text(t, "name") || "Server",
          address: text(t, "address"),
          port: num(t.port),
          buildId: text(t, "build_id") || undefined,
          requiredBuild: text(t, "required_build") || undefined,
        }
      : undefined;
  const members = (Array.isArray(o.members) ? o.members : []).map((m): PartyMember => {
    const r = asRow(m);
    const userId = text(r, "user_id");
    return {
      userId,
      name: nameFor(userId, r),
      avatar: native ? sc.avatarUrl(userId) : undefined,
      host: text(r, "seat") === "host" || userId === hostId,
      ready: r.ready === true,
      joinedAt: time(r.joined_at),
    };
  });
  return {
    id,
    hostId,
    guildId: text(o, "guild_id") || undefined,
    scope: text(o, "scope") === "guild" ? "guild" : "friends",
    status: text(o, "status") || "forming",
    capacity: num(o.capacity) ?? 4,
    inviteCode: text(o, "invite_code"),
    targetKind: text(o, "target_server_kind") || undefined,
    targetId: text(o, "target_server_id") || undefined,
    target,
    members: members.sort((a, b) => Number(b.host) - Number(a.host) || (a.joinedAt ?? 0) - (b.joinedAt ?? 0)),
    createdAt: time(o.created_at),
    startedAt: time(o.started_at),
  };
}

/** FastAPI puts `{message, not_ready}` in `detail` for some 409s. */
function lobbyErr(e: unknown): string {
  const body = e && typeof e === "object" ? (e as { body?: unknown }).body : undefined;
  const detail = asRow(asRow(body).detail);
  const msg = text(detail, "message");
  if (msg) {
    const waiting = Array.isArray(detail.not_ready) ? detail.not_ready.length : 0;
    return waiting ? `${msg} ${waiting} still getting ready.` : msg;
  }
  return errText(e);
}

/* -------------------------------------------------------------- preview set */

const NOW = Date.now();
const MOCK_LOBBY: PartyLobby = {
  id: "pl-demo",
  hostId: "u-me",
  scope: "friends",
  status: "forming",
  capacity: 4,
  inviteCode: "ASH-7K2Q",
  targetKind: "guild",
  targetId: "s-ash",
  target: { kind: "guild", serverId: "s-ash", guildId: "g-ash", name: "Ashen SMP", address: "smp.ashenorder.gg", port: 25565, buildId: "gr-iron" },
  members: [
    { userId: "u-me", name: "Nova", host: true, ready: true, joinedAt: NOW - 6 * 60_000 },
    { userId: "f-kairo", name: "Kairo", host: false, ready: true, joinedAt: NOW - 4 * 60_000 },
    { userId: "f-mira", name: "Mira", host: false, ready: false, joinedAt: NOW - 60_000 },
  ],
  createdAt: NOW - 6 * 60_000,
};

const MOCK_INVITES: PartyInvite[] = [
  {
    id: "nt-1",
    lobbyId: "pl-sable",
    inviteCode: "SBL-44RT",
    hostId: "f-sable",
    scope: "friends",
    at: NOW - 3 * 60_000,
    lobby: { id: "pl-sable", hostId: "f-sable", scope: "friends", status: "forming", capacity: 6, inviteCode: "SBL-44RT", members: [{ userId: "f-sable", name: "Sable", host: true, ready: true }, { userId: "f-juno", name: "Juno", host: false, ready: false }], target: { kind: "personal", serverId: "s-sable", name: "Sable's Skyblock", address: "sable.cultforge.link" } },
  },
];

const MOCK_GUILD_LOBBIES: PartyLobby[] = [
  {
    id: "pl-rook",
    hostId: "u-rook",
    guildId: "g-ash",
    scope: "guild",
    status: "forming",
    capacity: 8,
    inviteCode: "RK-90AA",
    target: { kind: "guild", serverId: "s-hard", guildId: "g-ash", name: "Hardcore S3", address: "hc.ashenorder.gg" },
    members: [
      { userId: "u-rook", name: "Rook", host: true, ready: true },
      { userId: "u-ivy", name: "Ivy", host: false, ready: true },
      { userId: "u-tamsin", name: "Tamsin", host: false, ready: false },
    ],
  },
];

export const useParty = create<PartyState>()(() => ({
  lobby: native ? null : MOCK_LOBBY,
  loaded: !native,
  busy: null,
  invites: native ? [] : MOCK_INVITES,
  guildLobbies: native ? [] : MOCK_GUILD_LOBBIES,
  launched: {},
}));

/** People in your forming party plus open invites (the Party tab badge). */
export function usePartyCount(): number {
  const seated = useParty((s) => (s.lobby && s.lobby.status === "forming" ? s.lobby.members.length : 0));
  const invites = useParty((s) => s.invites.length);
  return seated + invites;
}

/* ------------------------------------------------------------------ polling */

let pollTimer = 0;

function schedule() {
  window.clearTimeout(pollTimer);
  if (!native) return;
  const l = useParty.getState().lobby;
  const ms = !l ? 60_000 : l.status === "forming" ? 4_000 : 15_000;
  pollTimer = window.setTimeout(() => void refresh(), ms);
}

function setLobby(lobby: PartyLobby | null) {
  const prev = useParty.getState().lobby;
  useParty.setState({ lobby, loaded: true });
  if (prev && !lobby && prev.status === "forming" && prev.hostId !== useSocial.getState().me.id) {
    toast({ title: "The party closed", body: "The host cancelled it or you were removed." });
  }
  if (lobby && lobby.status === "cancelled" && prev?.status === "forming") toast({ title: "The host closed the party" });
  if (lobby && (lobby.status === "starting" || lobby.status === "in_game") && !useParty.getState().launched[lobby.id]) {
    useParty.setState((s) => ({ launched: { ...s.launched, [lobby.id]: true } }));
    joinTarget(lobby);
  }
  schedule();
}

/** GET /v1/lobbies/me, plus invites. */
export async function refresh() {
  if (!native) return;
  try {
    setLobby(toLobby(recordOf(await sc.send("api", "my_active_party_lobby"))));
  } catch {
    schedule();
  }
  void loadInvites();
}

/* --------------------------------------------------------------- join flow */

/** The Gen3 server for a lobby target: a known one, or one made from the target's address. */
export function serverForTarget(t: PartyTarget): Server {
  const known = useServers.getState().servers.find((s) => s.id === `${t.kind}:${t.serverId}` || s.id === t.serverId);
  if (known) return { ...known, status: "online" };
  const release = t.buildId ? useGuilds.getState().releases.find((r) => r.id === t.buildId && (!t.guildId || r.guildId === t.guildId)) : undefined;
  return {
    id: `${t.kind}:${t.serverId}`,
    name: t.name,
    address: hostPort(t.address, t.port),
    scope: t.kind,
    guildId: t.guildId,
    region: "",
    ping: 0,
    players: 0,
    max: 0,
    status: "online",
    buildId: t.kind === "guild" && t.guildId && t.buildId ? guildInstanceId(t.guildId, t.buildId) : t.buildId,
    releaseId: release?.id,
    mc: release?.mc ?? t.requiredBuild ?? "",
    loader: release?.loader ?? "vanilla",
    tags: [],
    motd: "",
    favorite: false,
    history: [],
    hue: sc.hueFor(t.serverId),
  };
}

/** Same as Play on the target server: launch the matching build or offer to get it. */
export function joinTarget(lobby: PartyLobby) {
  if (!lobby.target) {
    toast({ title: "The party started", body: "Its server isn't available to you, so ask the host where to join.", tone: "warn" });
    return;
  }
  toast({ title: `Party started: joining ${lobby.target.name}`, tone: "ok" });
  playServer(serverForTarget(lobby.target));
}

/* ------------------------------------------------------------------ actions */

async function act(name: string, run: () => Promise<unknown>, failTitle: string): Promise<boolean> {
  useParty.setState({ busy: name });
  try {
    const raw = await run();
    const next = toLobby(recordOf(raw));
    if (next) setLobby(next.status === "cancelled" || next.status === "closed" ? null : next);
    return true;
  } catch (e) {
    toast({ title: failTitle, body: lobbyErr(e), tone: "bad" });
    return false;
  } finally {
    useParty.setState({ busy: null });
  }
}

const me = () => useSocial.getState().me.id;

/** A finished (started) lobby blocks creating or joining another: close or leave it first. */
async function clearStarted(): Promise<void> {
  const l = useParty.getState().lobby;
  if (!l || l.status === "forming") return;
  if (l.hostId === me()) await sc.mutate("api", "cancel_party_lobby_(host)", { lobby_id: l.id }).catch(() => {});
  else await sc.mutate("api", "leave_party_lobby", { lobby_id: l.id }).catch(() => {});
  useParty.setState({ lobby: null });
}

export interface CreateInput {
  scope: PartyScope;
  guildId?: string;
  capacity: number;
  target?: { kind: "guild" | "personal"; serverId: string };
}

export async function createParty(input: CreateInput) {
  if (!native) {
    useParty.setState({ lobby: { ...MOCK_LOBBY, id: `pl-${Date.now()}`, scope: input.scope, guildId: input.guildId, capacity: input.capacity, members: [MOCK_LOBBY.members[0]], status: "forming" } });
    return true;
  }
  await clearStarted();
  return act(
    "create",
    () =>
      sc.mutate("api", "create_party_lobby", {
        scope: input.scope,
        capacity: input.capacity,
        ...(input.scope === "guild" ? { guild_id: input.guildId } : {}),
        ...(input.target ? { target_server_kind: input.target.kind, target_server_id: input.target.serverId } : {}),
      }),
    "Couldn't start a party",
  );
}

function mockPatch(p: Partial<PartyLobby>) {
  useParty.setState((s) => (s.lobby ? { lobby: { ...s.lobby, ...p } } : s));
}

export function setTarget(target: { kind: "guild" | "personal"; serverId: string; name: string; guildId?: string; address: string }) {
  const l = useParty.getState().lobby;
  if (!l) return Promise.resolve(false);
  if (!native) {
    mockPatch({ targetKind: target.kind, targetId: target.serverId, target: { ...target } });
    return Promise.resolve(true);
  }
  return act("target", () => sc.mutate("api", "update_party_lobby_(host)", { lobby_id: l.id, target_server_kind: target.kind, target_server_id: target.serverId }, "PATCH"), "Couldn't change the server");
}

export function setCapacity(capacity: number) {
  const l = useParty.getState().lobby;
  if (!l) return Promise.resolve(false);
  if (!native) {
    mockPatch({ capacity });
    return Promise.resolve(true);
  }
  return act("capacity", () => sc.mutate("api", "update_party_lobby_(host)", { lobby_id: l.id, capacity }, "PATCH"), "Couldn't change the party size");
}

export async function inviteToParty(userIds: string[], names: string[]) {
  const l = useParty.getState().lobby;
  if (!l || !userIds.length) return false;
  if (!native) {
    toast({ title: `Invited ${names.join(", ")}`, tone: "ok" });
    return true;
  }
  const ok = await act("invite", () => sc.mutate("api", "invite_users_to_party_lobby", { lobby_id: l.id, user_ids: userIds }), "Couldn't send the invites");
  if (ok) toast({ title: `Invited ${names.join(", ")}`, body: "They'll see it in their notifications.", tone: "ok" });
  return ok;
}

export async function joinParty(by: { lobbyId?: string; code?: string }, inviteId?: string) {
  if (!native) {
    const inv = useParty.getState().invites.find((i) => i.id === inviteId || i.lobbyId === by.lobbyId);
    const base = inv?.lobby ?? useParty.getState().guildLobbies.find((g) => g.id === by.lobbyId);
    if (base) useParty.setState((s) => ({ lobby: { ...base, members: [...base.members, { userId: "u-me", name: "Nova", host: false, ready: false }] }, invites: s.invites.filter((i) => i.id !== inv?.id) }));
    else toast({ title: "No party with that code", tone: "warn" });
    return !!base;
  }
  await clearStarted();
  const body = by.lobbyId ? { lobby_id: by.lobbyId } : { invite_code: by.code };
  const ok = await act("join", () => sc.mutate("api", "join_party_lobby_by_id_or_invite_code", body), "Couldn't join the party");
  if (ok && inviteId) void dismissInvite(inviteId);
  return ok;
}

export function setReady(ready: boolean) {
  const l = useParty.getState().lobby;
  if (!l) return Promise.resolve(false);
  if (!native) {
    mockPatch({ members: l.members.map((m) => (m.userId === "u-me" ? { ...m, ready } : m)) });
    return Promise.resolve(true);
  }
  return act("ready", () => sc.mutate("api", "set_ready_state_in_party_lobby", { lobby_id: l.id, ready }), "Couldn't change your ready state");
}

export function startParty() {
  const l = useParty.getState().lobby;
  if (!l) return Promise.resolve(false);
  if (!native) {
    if (l.members.some((m) => !m.ready)) {
      toast({ title: "Not all members are ready.", tone: "bad" });
      return Promise.resolve(false);
    }
    setLobbyPreview({ ...l, status: "starting", startedAt: Date.now() });
    return Promise.resolve(true);
  }
  return act("start", () => sc.mutate("api", "start_party_lobby_(host)", { lobby_id: l.id }), "Couldn't start the party");
}

function setLobbyPreview(lobby: PartyLobby) {
  useParty.setState((s) => ({ lobby, launched: { ...s.launched, [lobby.id]: true } }));
  joinTarget(lobby);
}

export function kickFromParty(userId: string) {
  const l = useParty.getState().lobby;
  if (!l) return Promise.resolve(false);
  if (!native) {
    mockPatch({ members: l.members.filter((m) => m.userId !== userId) });
    return Promise.resolve(true);
  }
  return act("kick", () => sc.mutate("api", "kick_from_party_lobby", { lobby_id: l.id, user_id: userId }), "Couldn't remove them");
}

/** Leave (a host leaving cancels the party for everyone). */
export async function leaveParty() {
  const l = useParty.getState().lobby;
  if (!l) return false;
  if (!native) {
    useParty.setState({ lobby: null });
    return true;
  }
  useParty.setState({ busy: "leave" });
  try {
    await sc.mutate("api", l.hostId === me() ? "cancel_party_lobby_(host)" : "leave_party_lobby", { lobby_id: l.id });
    setLobby(null);
    return true;
  } catch (e) {
    if (statusOf(e) === 404) {
      setLobby(null);
      return true;
    }
    toast({ title: "Couldn't leave the party", body: lobbyErr(e), tone: "bad" });
    return false;
  } finally {
    useParty.setState({ busy: null });
  }
}

/* ------------------------------------------------------------------ invites */

export async function loadInvites() {
  if (!native) return;
  try {
    const raw = await sc.send("api", "list_my_notifications", { unread_only: true, limit: 50 });
    const current = useParty.getState().lobby?.id;
    const found = listOf(raw)
      .filter((n) => text(n, "kind") === "lobby.invite")
      .map((n): PartyInvite | null => {
        const p = asRow(n.payload);
        const lobbyId = text(p, "lobby_id");
        if (!lobbyId || lobbyId === current) return null;
        return { id: text(n, "id"), lobbyId, inviteCode: text(p, "invite_code"), hostId: text(p, "host_user_id"), scope: text(p, "scope") === "guild" ? "guild" : "friends", guildId: text(p, "guild_id") || undefined, at: time(n.created_at) ?? Date.now() };
      })
      .filter((x): x is PartyInvite => !!x)
      .slice(0, 6);
    // Peek at each lobby (GET /v1/lobbies/{id}); drop the ones that are no longer open.
    const known = new Map(useParty.getState().invites.map((i) => [i.id, i]));
    const withLobby = await Promise.all(
      found.map(async (inv): Promise<PartyInvite | null> => {
        try {
          const lobby = toLobby(recordOf(await sc.send("api", "get_party_lobby", { lobby_id: inv.lobbyId })));
          return { ...inv, lobby: lobby ?? undefined };
        } catch (e) {
          return statusOf(e) === 404 ? null : { ...inv, lobby: known.get(inv.id)?.lobby };
        }
      }),
    );
    useParty.setState({ invites: withLobby.filter((i): i is PartyInvite => !!i && (!i.lobby || i.lobby.status === "forming")) });
  } catch {
    /* invites are a nice-to-have */
  }
}

/** Mark the invite's notification read so it stops showing. */
export async function dismissInvite(inviteId: string) {
  useParty.setState((s) => ({ invites: s.invites.filter((i) => i.id !== inviteId) }));
  if (native) await sc.mutate("api", "mark_notification_read", { notification_id: inviteId }).catch(() => {});
}

/** Open guild parties (GET /v1/guilds/{gid}/lobbies) across your guilds. */
export async function loadGuildLobbies() {
  if (!native) return;
  const guilds = useGuilds.getState().guilds;
  const lists = await Promise.all(guilds.map((g) => sc.send("guilds", "list_open_guild-scoped_party_lobbies", { guild_id: g.id, limit: 10 }).catch(() => null)));
  const current = useParty.getState().lobby?.id;
  useParty.setState({ guildLobbies: lists.flatMap((raw) => listOf(raw).map(toLobby)).filter((l): l is PartyLobby => !!l && l.id !== current) });
}

/* -------------------------------------------------------------------- start */

let started = false;
export function startOnlineParty() {
  if (started || !native) return;
  started = true;
  onSession({
    signedIn: () => void refresh(),
    signedOut: () => {
      window.clearTimeout(pollTimer);
      useParty.setState({ lobby: null, loaded: false, invites: [], guildLobbies: [], launched: {} });
    },
  });
  // New notifications may be lobby invites.
  sc.onFrame((f) => {
    if (String(f.type ?? "").toLowerCase().includes("notification")) void loadInvites();
  });
}

startOnlineParty();
