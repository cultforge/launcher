/**
 * Desktop guilds and servers: CultForge guild APIs through the helper, guild
 * build sync through the Rust backend, and live pings from the mping broker.
 * Contracts: v2 guildApi.ts, guildContent.ts, guildChat.ts, guildServersApi.ts,
 * personalServersApi.ts, guildBuildSync.ts, mping.ts.
 */
import * as sc from "@/backend/sidecar";
import { call } from "@/backend/tauri";
import type { ChatMsg, Guild, GuildMember, GuildPost, GuildRelease, Loader, Server } from "@/data/types";
import { onSession } from "./account";
import { useApp } from "./app";
import { useGuilds } from "./guilds";
import { installGuildBuild, type GuildSyncFile } from "./native";
import { useServers } from "./servers";
import { useSocial } from "./social";
import { toast } from "./ui";

type Row = Record<string, unknown>;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const LEADER = /^(guild ?master|admin|co-?admin|leader|owner)$/i;
const OFFICER = /^(officer|warden|moderator|mod|sentinel)$/i;

/* ------------------------------------------------------------------- helpers */

/** guilds.cultforge.com media goes through the helper's cache (the CDN blocks the webview). */
export function guildMedia(url: unknown): string | undefined {
  if (typeof url !== "string" || !url.trim()) return undefined;
  const m = url.trim().match(/^https?:\/\/(?:www\.)?guilds\.cultforge\.com\/v1\/guilds\/(.+?)(?:\?.*)?$/i);
  if (!m) return url.trim();
  let path = m[1];
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep raw */
  }
  return sc.mediaUrl(`/media/guilds/${path.split("/").map(encodeURIComponent).join("/")}`);
}

const sanitize = (v: string) => v.trim().replace(/[^a-zA-Z0-9._+-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "unknown";
/** Folder id v2 uses for an installed guild build. */
export const guildInstanceId = (guildId: string, buildId: string) => `g_${sanitize(guildId)}_${sanitize(buildId)}`;

const toLoader = (v: string): Loader => {
  const l = v.toLowerCase();
  return l.includes("neoforge") ? "neoforge" : l.includes("forge") ? "forge" : l.includes("quilt") ? "quilt" : l.includes("fabric") ? "fabric" : "vanilla";
};

const tagOf = (name: string) => (name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3) || "CF").toUpperCase();

/** Strip markdown to plain text for cards. */
const plain = (md: string) =>
  md
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>~]/g, "")
    .trim();

/** v2 keeps server region/tags/status in a trailer inside the description. */
function serverExtras(desc: string) {
  const m = desc.match(/<!--\s*cf\s+([^>]*)-->/i);
  const out: { region?: string; tags: string[]; status?: string } = { tags: [] };
  if (m) {
    for (const part of m[1].trim().split(/\s+/)) {
      const [k, v = ""] = part.split("=");
      if (k === "region") out.region = decodeURIComponent(v);
      if (k === "tags") out.tags = v.split(",").filter(Boolean).map(decodeURIComponent);
      if (k === "status") out.status = v;
    }
  }
  return out;
}

function joinAddress(o: Row): string {
  const source = sc.str(o, "address_source").toLowerCase();
  const eff = sc.str(o, "effective_address", "tunnel_address");
  const effPort = Number(o.effective_port ?? o.tunnel_port) || 25565;
  if (eff && source !== "configured") return eff.includes(":") ? eff : `${eff}:${effPort}`;
  const cfg = sc.str(o, "configured_address", "server_address", "address");
  const port = Number(o.configured_port ?? o.port) || 25565;
  if (!cfg) return "";
  return cfg.includes(":") ? cfg : port === 25565 ? cfg : `${cfg}:${port}`;
}

/* ------------------------------------------------------------------ mapping */

function roleOf(viewer: Row, card: Row): Guild["role"] {
  if (viewer.is_owner === true || card.is_owner === true) return "Leader";
  const roles = Array.isArray(viewer.roles) ? (viewer.roles as unknown[]).map(String) : [];
  if (roles.some((r) => LEADER.test(r))) return "Leader";
  if (roles.some((r) => OFFICER.test(r))) return "Officer";
  const perms = Array.isArray(viewer.permissions) ? (viewer.permissions as unknown[]).map(String) : [];
  if (perms.includes("guild.edit") || card.can_manage === true) return "Officer";
  return "Member";
}

function toMember(o: Row, guildId: string, ownerId: string): GuildMember | null {
  const user = sc.objOf(o.user ?? {}, []);
  const userId = sc.str(o, "user_id") || sc.str(user, "user_id");
  if (!userId) return null;
  const me = useSocial.getState().me;
  const friend = useSocial.getState().friends.find((f) => f.id === userId);
  const roles = Array.isArray(o.roles) ? (o.roles as unknown[]).map(String) : [];
  return {
    id: `${guildId}:${userId}`,
    guildId,
    userId,
    name: sc.str(o, "nickname") || sc.str(user, "handle_name", "username") || userId,
    hue: sc.hueFor(userId),
    avatar: sc.avatarUrl(userId),
    role: userId === ownerId || roles.some((r) => LEADER.test(r)) ? "Leader" : roles.some((r) => OFFICER.test(r)) ? "Officer" : "Member",
    // Guild member presence isn't published; friends' presence is.
    presence: userId === me.id ? "online" : (friend?.presence ?? "offline"),
    xp: 0,
    joinedAt: sc.when(o, "joined_at"),
    me: userId === me.id || undefined,
  };
}

function toPost(o: Row, guildId: string, kind: GuildPost["kind"], names: Map<string, string>): GuildPost | null {
  const id = sc.str(o, "id");
  const title = sc.str(o, "title");
  if (!id || !title || o.is_published === false) return null;
  const author = names.get(sc.str(o, "author_id")) ?? "Guild staff";
  if (kind === "event") {
    const starts = Date.parse(sc.str(o, "starts_at", "startsAt"));
    if (!Number.isFinite(starts)) return null;
    return {
      id,
      guildId,
      kind,
      title,
      body: plain(sc.str(o, "description", "body", "tagline")),
      author,
      at: sc.when(o, "published_at", "created_at"),
      startsAt: starts,
      going: typeof o.rsvp_count === "number" ? o.rsvp_count : undefined,
      rsvp: o.my_rsvp === "going",
      tag: sc.str(o, "location") || undefined,
    };
  }
  return { id, guildId, kind, title, body: plain(sc.str(o, "body", "tagline")), author, at: sc.when(o, "published_at", "created_at"), pinned: Boolean(o.is_pinned ?? o.pinned) };
}

function toRelease(o: Row, guildId: string, installed: Set<string>): GuildRelease | null {
  const id = sc.str(o, "id", "build_id");
  if (!id || o.is_published === false) return null;
  const inst = guildInstanceId(guildId, id);
  const mods = Array.isArray(o.required_mods) ? o.required_mods.length : 0;
  const bytes = Number(o.download_bytes ?? o.total_download_bytes ?? o.size_bytes) || 0;
  return {
    id,
    guildId,
    buildId: installed.has(inst) ? inst : undefined,
    name: sc.str(o, "name", "title", "display_name") || "Guild build",
    version: sc.str(o, "version") || "1.0.0",
    mc: sc.str(o, "minecraft_version") || "1.20.1",
    loader: toLoader(sc.str(o, "loader")),
    sizeMB: Math.round(bytes / 1_048_576),
    publishedAt: sc.when(o, "updated_at", "created_at"),
    changelog: [sc.str(o, "tagline"), plain(sc.str(o, "description")).split("\n")[0]].filter(Boolean).slice(0, 3),
    mods,
    hues: [sc.hueFor(id), (sc.hueFor(id) + 70) % 360],
  };
}

const favKey = "cf-gen3-server-favs";
const favs = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(favKey) ?? "[]"));
  } catch {
    return new Set();
  }
};
export function saveFavorite(id: string, on: boolean) {
  const f = favs();
  if (on) f.add(id);
  else f.delete(id);
  localStorage.setItem(favKey, JSON.stringify([...f]));
}

function toServer(o: Row, scope: Server["scope"], guildId: string | undefined, releases: GuildRelease[]): Server | null {
  const id = sc.str(o, "id");
  const address = joinAddress(o);
  if (!id || !address) return null;
  const desc = sc.str(o, "description");
  const extra = serverExtras(desc);
  const buildKey = sc.str(o, "build_id");
  const release = releases.find((r) => r.id === buildKey && (!guildId || r.guildId === guildId));
  const status: Server["status"] = o.is_active === false || extra.status === "offline" ? "offline" : extra.status === "maintenance" ? "starting" : "online";
  return {
    id: `${scope}:${id}`,
    name: sc.str(o, "name") || address,
    address,
    scope,
    guildId,
    region: extra.region ?? "",
    ping: 0,
    players: 0,
    max: 0,
    status,
    buildId: guildId && buildKey ? guildInstanceId(guildId, buildKey) : buildKey || undefined,
    releaseId: release?.id,
    mc: release?.mc ?? sc.str(o, "required_build"),
    loader: release?.loader ?? "vanilla",
    tags: extra.tags,
    motd: plain(desc),
    favorite: favs().has(`${scope}:${id}`),
    history: Array(24).fill(0),
    hue: sc.hueFor(id),
  };
}

/* ------------------------------------------------------------------ loading */

/** Per guild: channel name → id (Gen3 shows names; the API needs ids). */
const channelIds = new Map<string, Map<string, string>>();

async function loadGuild(card: Row) {
  const guildId = sc.str(card, "id");
  const [manifestRaw, membersRaw, channelsRaw, buildsRaw] = await Promise.all([
    sc.send("guilds", "get_guild_manifest", { guild_id: guildId }).catch(() => null),
    sc.send("guilds", "list_guild_members", { guild_id: guildId }).catch(() => null),
    sc.send("guilds", "list_guild_channels", { guild_id: guildId }).catch(() => null),
    sc.send("guilds", "list_guild_builds", { guild_id: guildId }).catch(() => null),
  ]);
  const manifest = manifestRaw ? sc.objOf(manifestRaw, ["manifest", "data"]) : {};
  const info = sc.objOf(manifest.guild ?? {}, []);
  const viewer = sc.objOf(manifest.viewer ?? {}, []);
  const ownerId = sc.str(info, "owner_id");

  const members = sc
    .listOf(membersRaw, ["data", "members", "items"])
    .map((m) => toMember(m, guildId, ownerId))
    .filter((m): m is GuildMember => !!m);
  const names = new Map(members.map((m) => [m.userId!, m.name]));

  const channels = sc
    .listOf(channelsRaw, ["data", "channels", "items"])
    .filter((c) => sc.str(c, "channel_type") !== "voice")
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  const ids = new Map(channels.map((c) => [sc.str(c, "name"), sc.str(c, "id")]));
  const topics = Object.fromEntries(channels.map((c) => [sc.str(c, "name"), sc.str(c, "topic", "description")]).filter(([, t]) => t));
  channelIds.set(guildId, ids);
  const channelNames = [...ids.keys()].sort((a, b) => (a === "guildhall" ? -1 : b === "guildhall" ? 1 : a === "general" ? -1 : b === "general" ? 1 : 0));

  let news = sc.listOf(manifest.news ?? []);
  let events = sc.listOf(manifest.events ?? []);
  if (!manifest.news) news = sc.listOf(await sc.send("guilds", "list_guild_news", { guild_id: guildId }).catch(() => []), ["data", "news", "items"]);
  if (!manifest.events) events = sc.listOf(await sc.send("guilds", "list_guild_events", { guild_id: guildId }).catch(() => []), ["data", "events", "items"]);
  const posts = [...news.map((n) => toPost(n, guildId, "news", names)), ...events.map((e) => toPost(e, guildId, "event", names))].filter((p): p is GuildPost => !!p);

  const installed = new Set(useApp.getState().builds.filter((b) => b.kind === "guild").map((b) => b.id));
  const releases = sc
    .listOf(buildsRaw, ["data", "builds", "items"])
    .map((r) => toRelease(r, guildId, installed))
    .filter((r): r is GuildRelease => !!r);

  const name = sc.str(info, "name") || sc.str(card, "name") || "Guild";
  const guild: Guild = {
    id: guildId,
    name,
    tag: tagOf(name),
    motto: plain(sc.str(info, "description")).split("\n")[0] ?? "",
    level: 0,
    xp: 0,
    xpNext: 0,
    members: Number(info.member_count ?? card.member_count) || members.length,
    online: members.filter((m) => m.presence !== "offline").length,
    hues: [sc.hueFor(guildId), (sc.hueFor(guildId) + 60) % 360],
    role: roleOf(viewer, card),
    founded: sc.when(info, "created_at"),
    channels: channelNames,
    icon: guildMedia(sc.str(sc.objOf(info.branding ?? {}, []), "icon_url") || card.icon_url),
    banner: guildMedia(sc.str(sc.objOf(info.branding ?? {}, []), "banner_url") || card.banner_url),
    discordSource: sc.str(sc.objOf(manifest.discord ?? {}, []), "source") || sc.str(info, "discord_widget_source") || undefined,
    topics,
  };
  return { guild, members, posts, releases };
}

async function loadRankings(guildId: string) {
  const raw = await sc.send("guilds", "guild_leaderboard_rankings", { guild_id: guildId, board: "legacy", metric: "xp" }).catch(() => null);
  const scores = new Map(sc.listOf(raw, ["data", "rankings", "items"]).map((r) => [sc.str(r, "user_id"), Number(r.score) || 0]));
  if (!scores.size) return;
  useGuilds.setState((s) => ({ members: s.members.map((m) => (m.guildId === guildId && m.userId && scores.has(m.userId) ? { ...m, xp: scores.get(m.userId)! } : m)) }));
}

export async function hydrateGuilds() {
  useGuilds.setState({ loading: true });
  try {
    const cards = sc.listOf(await sc.send("guilds", "list_my_guild_manifests"), ["data", "items", "guilds", "manifests", "cards"]);
    const loaded = await Promise.all(cards.map((c) => loadGuild(c).catch(() => null)));
    const ok = loaded.filter((x): x is NonNullable<typeof x> => !!x);
    const prev = useGuilds.getState().activeId;
    useGuilds.setState({
      loading: false,
      guilds: ok.map((x) => x.guild),
      members: ok.flatMap((x) => x.members),
      posts: ok.flatMap((x) => x.posts),
      releases: ok.flatMap((x) => x.releases),
      chat: [],
      activeId: ok.some((x) => x.guild.id === prev) ? prev : (ok[0]?.guild.id ?? ""),
    });
    for (const x of ok) void loadRankings(x.guild.id);
    void checkGuildBuilds();
  } catch (e) {
    useGuilds.setState({ loading: false });
    toast({ title: "Couldn't load your guilds", body: errMsg(e), tone: "bad", action: { label: "Try again", run: () => void hydrateGuilds() } });
  }
  await hydrateServers();
}

export function clearGuilds() {
  window.clearInterval(pingTimer);
  channelIds.clear();
  useGuilds.setState({ guilds: [], members: [], posts: [], releases: [], chat: [], activeId: "" });
  useServers.setState({ servers: [] });
}

/* ------------------------------------------------------------------ servers */

let pingTimer = 0;
let mpingPort = 0;

export async function hydrateServers() {
  const releases = useGuilds.getState().releases;
  const guildServers = await Promise.all(
    useGuilds.getState().guilds.map(async (g) =>
      sc
        .listOf(await sc.send("guilds", "list_guild_servers", { guild_id: g.id }).catch(() => []), ["data", "servers", "items"])
        .map((o) => toServer(o, "guild", g.id, releases)),
    ),
  );
  const personal = sc
    .listOf(await sc.send("api", "list_my_personal_servers").catch(() => []), ["data", "servers", "items"])
    .map((o) => toServer(o, "personal", undefined, releases));
  const servers = [...guildServers.flat(), ...personal].filter((s): s is Server => !!s);
  useServers.setState({ servers });
  await startPings(servers.map((s) => s.address));
}

async function startPings(addresses: string[]) {
  window.clearInterval(pingTimer);
  if (!addresses.length) return;
  try {
    const list = [...new Set(addresses.map((a) => (a.includes(":") ? a : `${a}:25565`).toLowerCase()))];
    await call("write_mping_servers", { servers: list });
    await call("ensure_mping_broker").catch(() => {});
    mpingPort ||= await call<number>("get_mping_port");
  } catch {
    return; // pings are a nice-to-have
  }
  const tick = async () => {
    const servers = useServers.getState().servers;
    const results = await Promise.all(
      servers.map(async (s) => {
        const key = s.address.includes(":") ? s.address : `${s.address}:25565`;
        try {
          const r = await fetch(`http://127.0.0.1:${mpingPort}/query?server=${encodeURIComponent(key)}`);
          if (!r.ok) return null;
          return [s.id, (await r.json()) as Row] as const;
        } catch {
          return null;
        }
      }),
    );
    const byId = new Map(results.filter((x): x is NonNullable<typeof x> => !!x));
    useServers.setState((st) => ({
      servers: st.servers.map((s) => {
        const q = byId.get(s.id);
        if (!q) return s;
        const online = [q.online, q.status, q.reachable].find((v) => typeof v === "boolean") as boolean | undefined;
        if (online === undefined) return s;
        const players = Array.isArray(q.players) ? q.players.length : Number(q.players_online ?? q.playersOnline ?? q.players) || 0;
        return {
          ...s,
          status: online ? (s.status === "offline" ? "online" : s.status) : "offline",
          players: online ? players : 0,
          max: Number(q.max_players ?? q.maxPlayers) || s.max,
          ping: Math.round(Number(q.latency ?? q.ping ?? q.ping_ms) || 0),
          motd: sc.str(q, "motd") || s.motd,
          history: [...s.history.slice(1), online ? players : 0],
        };
      }),
    }));
  };
  void tick();
  pingTimer = window.setInterval(tick, 15_000);
}

export async function addPersonalServer(input: { name: string; address: string; buildId?: string }) {
  const [host, port] = input.address.trim().split(":");
  try {
    await sc.mutate("api", "create_personal_server", { name: input.name, server_address: host, port: port ? Number(port) : 25565, build_id: input.buildId });
    toast({ title: `Added ${input.name}`, tone: "ok" });
    await hydrateServers();
  } catch (e) {
    toast({ title: `Couldn't add ${input.name}`, body: errMsg(e), tone: "bad" });
  }
}

const pendingRemovals = new Map<string, number>();
export function removeServer(id: string) {
  const sv = useServers.getState().servers.find((x) => x.id === id);
  if (!sv) return;
  if (sv.scope !== "personal") {
    toast({ title: "Guild servers are managed by the guild", body: "Ask an officer to remove it." });
    return;
  }
  useServers.setState((s) => ({ servers: s.servers.filter((x) => x.id !== id) }));
  pendingRemovals.set(
    id,
    window.setTimeout(() => {
      pendingRemovals.delete(id);
      sc.mutate("api", "delete_personal_server", { server_id: id.replace(/^personal:/, "") }, "DELETE").catch((e) => {
        toast({ title: `Couldn't remove ${sv.name}`, body: errMsg(e), tone: "bad" });
        void hydrateServers();
      });
    }, 6000),
  );
  toast({
    title: `Removed ${sv.name}`,
    action: {
      label: "Undo",
      run: () => {
        window.clearTimeout(pendingRemovals.get(id));
        useServers.setState((s) => ({ servers: s.servers.some((x) => x.id === id) ? s.servers : [sv, ...s.servers] }));
      },
    },
  });
}

/** Servers to put in the game's Multiplayer list for a build (v2 resolveServersForBuild). */
export function serversForBuild(buildId: string): { name: string; ip: string }[] {
  const seen = new Set<string>();
  return useServers
    .getState()
    .servers.filter((s) => s.buildId === buildId)
    .sort((a, b) => (a.scope === "guild" ? 0 : 1) - (b.scope === "guild" ? 0 : 1))
    .filter((s) => !seen.has(s.address.toLowerCase()) && seen.add(s.address.toLowerCase()))
    .map((s) => ({ name: s.name, ip: s.address }));
}

/* ---------------------------------------------------------------- guild acts */

export async function openChannel(guildId: string, channel: string) {
  const channelId = channelIds.get(guildId)?.get(channel);
  if (!channelId) return;
  sc.sendFrame({ type: "guild.channel.join", payload: { guild_id: guildId, channel_id: channelId } });
  try {
    const raw = await sc.send("guilds", "channel_message_history", { channel_id: channelId, limit: 50 });
    const msgs = sc
      .listOf(raw, ["messages", "data", "items"])
      .map((m) => toChat(m, guildId, channel))
      .filter((m): m is ChatMsg => !!m)
      .sort((a, b) => a.at - b.at);
    useGuilds.setState((s) => ({ chat: [...s.chat.filter((m) => !(m.guildId === guildId && m.channel === channel)), ...msgs] }));
  } catch (e) {
    toast({ title: `Couldn't load #${channel}`, body: errMsg(e), tone: "bad" });
  }
}

function toChat(o: Row, guildId: string, channel: string): ChatMsg | null {
  const text = sc.str(o, "content");
  if (!text) return null;
  const authorId = sc.str(o, "author_id");
  const author = sc.objOf(o.author ?? {}, []);
  const member = useGuilds.getState().members.find((m) => m.guildId === guildId && m.userId === authorId);
  return {
    id: sc.str(o, "id") || `${authorId}:${sc.str(o, "created_at")}`,
    guildId,
    channel,
    author: member?.name ?? (sc.str(author, "handle_name", "username") || "Member"),
    hue: sc.hueFor(authorId),
    text,
    at: sc.when(o, "created_at"),
    mine: authorId === useSocial.getState().me.id || undefined,
  };
}

export async function sendChat(guildId: string, channel: string, text: string) {
  const body = text.trim();
  const channelId = channelIds.get(guildId)?.get(channel);
  if (!body || !channelId) return;
  const me = useSocial.getState().me;
  const tempId = `local-${Date.now()}`;
  useGuilds.setState((s) => ({ chat: [...s.chat, { id: tempId, guildId, channel, author: me.name, hue: me.hue, text: body, at: Date.now(), mine: true }] }));
  try {
    const raw = await sc.mutate<unknown>("guilds", "send_channel_message", { channel_id: channelId, content: body });
    const sent = toChat(sc.objOf(raw, ["message", "data"]), guildId, channel);
    useGuilds.setState((s) => ({
      chat: s.chat.some((m) => m.id === sent?.id) ? s.chat.filter((m) => m.id !== tempId) : s.chat.map((m) => (m.id === tempId && sent ? sent : m)),
    }));
  } catch (e) {
    useGuilds.setState((s) => ({ chat: s.chat.filter((m) => m.id !== tempId) }));
    toast({ title: "Message not sent", body: errMsg(e), tone: "bad" });
  }
}

export function handleGuildFrame(f: sc.Frame) {
  if (f.type !== "guild.chat.message") return;
  const body = sc.objOf(f.payload ?? f, []);
  const msg = sc.objOf(body.message ?? body, []);
  const channelId = sc.str(body, "channel_id") || sc.str(msg, "channel_id");
  for (const [guildId, ids] of channelIds) {
    const channel = [...ids].find(([, id]) => id === channelId)?.[0];
    if (!channel) continue;
    const m = toChat(msg, guildId, channel);
    if (!m) return;
    useGuilds.setState((s) => {
      if (s.chat.some((x) => x.id === m.id)) return s;
      // Our own message echoed back: replace the optimistic copy.
      const local = m.mine ? s.chat.find((x) => x.id.startsWith("local-") && x.guildId === guildId && x.channel === channel && x.text === m.text) : undefined;
      return { chat: local ? s.chat.map((x) => (x === local ? m : x)) : [...s.chat, m] };
    });
    return;
  }
}

export async function toggleRsvp(postId: string) {
  const p = useGuilds.getState().posts.find((x) => x.id === postId);
  if (!p) return;
  const going = !p.rsvp;
  useGuilds.setState((s) => ({ posts: s.posts.map((x) => (x.id === postId ? { ...x, rsvp: going, going: Math.max(0, (x.going ?? 0) + (going ? 1 : -1)) } : x)) }));
  try {
    if (going) await sc.mutate("guilds", "set_event_rsvp", { guild_id: p.guildId, event_id: p.id, status: "going" });
    else await sc.mutate("guilds", "clear_event_rsvp", { guild_id: p.guildId, event_id: p.id }, "DELETE");
  } catch (e) {
    useGuilds.setState((s) => ({ posts: s.posts.map((x) => (x.id === postId ? p : x)) }));
    toast({ title: "Couldn't update your RSVP", body: errMsg(e), tone: "bad" });
  }
}

export async function publish(guildId: string, post: Pick<GuildPost, "kind" | "title" | "body" | "startsAt" | "tag">) {
  try {
    if (post.kind === "event") {
      await sc.mutate("guilds", "create_guild_event", {
        guild_id: guildId,
        title: post.title,
        description: post.body,
        body_format: "markdown",
        starts_at: new Date(post.startsAt ?? Date.now()).toISOString(),
        is_published: true,
      });
    } else {
      await sc.mutate("guilds", "create_guild_news", { guild_id: guildId, title: post.title, body: post.body, body_format: "markdown", is_published: true });
    }
    toast({ title: post.kind === "event" ? "Event scheduled" : "Update posted", body: post.title, tone: "ok" });
    const card = { id: guildId };
    const fresh = await loadGuild(card);
    useGuilds.setState((s) => ({ posts: [...s.posts.filter((p) => p.guildId !== guildId), ...fresh.posts] }));
  } catch (e) {
    toast({ title: post.kind === "event" ? "Couldn't schedule the event" : "Couldn't post the update", body: errMsg(e), tone: "bad" });
  }
}

export async function joinWithCode(input: string) {
  const code = input.trim().replace(/^https?:\/\/invite\.cultforge\.com\//i, "").replace(/[/?#].*$/, "");
  try {
    const r = sc.objOf(await sc.mutate("invite", "accept_invite", { code }), ["data", "result"]);
    await hydrateGuilds();
    const gid = sc.str(r, "guild_id");
    const g = useGuilds.getState().guilds.find((x) => x.id === gid) ?? useGuilds.getState().guilds.at(-1);
    if (g) useGuilds.setState({ activeId: g.id });
    toast({ title: g ? `Welcome to ${g.name}` : "Invite accepted", tone: "ok" });
  } catch (e) {
    toast({ title: "That invite didn't work", body: errMsg(e), tone: "bad" });
  }
}

export async function createInvite(guildId: string): Promise<string | null> {
  try {
    const r = sc.objOf(await sc.mutate("invite", "create_guild_invite", { guild_id: guildId, is_global: true }), ["data", "invite"]);
    const code = sc.str(r, "code");
    return sc.str(r, "invite_url") || (code ? `https://invite.cultforge.com/${code}` : null);
  } catch (e) {
    toast({ title: "Couldn't create an invite", body: errMsg(e), tone: "bad" });
    return null;
  }
}

/* ------------------------------------------------------------- guild builds */

/** The guild build's file list, ready for the Rust sync/check (null when the guild hasn't published one). */
async function fetchInstallFiles(r: GuildRelease): Promise<{ files: GuildSyncFile[]; excludes: string[]; m: Row } | null> {
  let raw: unknown;
  try {
    raw = await sc.send("guilds", "get_guild_build_install_manifest", { guild_id: r.guildId, build_id: r.id });
  } catch {
    raw = await sc.send("api", "get_build_manifest", { release_id: r.id }).catch(() => null);
  }
  const m = raw ? sc.objOf(raw, ["data", "manifest", "install_manifest"]) : {};
  const files: GuildSyncFile[] = [];
  for (const f of sc.listOf(m, ["files", "items", "entries"])) {
    const hashes = sc.objOf(f.hashes ?? {}, []);
    const sha512 = sc.str(hashes, "sha512") || sc.str(f, "sha512");
    const urls = (Array.isArray(f.downloads) ? f.downloads : Array.isArray(f.urls) ? f.urls : Array.isArray(f.download_urls) ? f.download_urls : []) as unknown[];
    const url = [...urls.map((u) => (typeof u === "string" ? u : sc.str((u ?? {}) as Row, "url"))), sc.str(f, "url", "download_url")].find((u) => /^https?:\/\//.test(u ?? ""));
    const path = sc.str(f, "path", "rel_path", "relative_path");
    if (!sha512 || !url || !path) continue;
    files.push({ path, name: path.split("/").pop() ?? path, url, sizeBytes: Number(f.size_bytes ?? f.size) || 0, sha512, environment: sc.str(f, "environment") || "both" });
  }
  if (!files.length) return null;
  const excludes = [...new Set([...(Array.isArray(m.excludes) ? (m.excludes as unknown[]).map(String) : []), "saves/**"])];
  return { files, excludes, m };
}

/** Fetch the guild build's file manifest and hand it to the Rust sync. */
export function installRelease(releaseId: string): string | null {
  const r = useGuilds.getState().releases.find((x) => x.id === releaseId);
  if (!r) return null;
  const instanceId = guildInstanceId(r.guildId, r.id);
  void (async () => {
    const got = await fetchInstallFiles(r);
    if (!got) {
      toast({ title: `${r.name} can't be installed yet`, body: "The guild hasn't published a file list for this build. Ask an officer to refresh it.", tone: "warn" });
      useApp.setState((s) => ({ builds: s.builds.filter((b) => !(b.id === instanceId && b.status === "installing")) }));
      return;
    }
    await installGuildBuild({
      instanceId,
      release: r,
      files: got.files,
      excludes: got.excludes,
      manifestJson: JSON.stringify(got.m),
      generatedAt: sc.str(got.m, "generated_at") || new Date().toISOString(),
    });
    useGuilds.setState((s) => ({ releases: s.releases.map((x) => (x.id === r.id ? { ...x, buildId: instanceId } : x)) }));
  })();
  return instanceId;
}

/**
 * Compare every installed guild build with its guild release: a newer version,
 * or files missing/changed on this PC, flags the build so Play and Guilds offer
 * an Update. Read-only: nothing is downloaded here.
 */
export async function checkGuildBuilds() {
  const { releases } = useGuilds.getState();
  const builds = useApp.getState().builds.filter((b) => b.kind === "guild" && b.location && b.status !== "installing" && b.status !== "syncing");
  for (const b of builds) {
    const r = releases.find((x) => guildInstanceId(x.guildId, x.id) === b.id);
    if (!r) continue;
    try {
      const got = await fetchInstallFiles(r);
      if (!got) continue;
      const check = await call<{ synced: boolean; missing: string[]; mismatched: string[] }>("check_guild_manifest_sync", {
        buildLocation: b.location,
        files: got.files,
        excludes: got.excludes,
        syncMode: "full",
      });
      const guildSync = { missing: check.missing.length, changed: check.mismatched.length, checkedAt: Date.now() };
      useApp.setState((s) => ({
        builds: s.builds.map((x) =>
          x.id === b.id ? { ...x, guildSync, status: x.status === "ready" && (guildSync.missing || guildSync.changed || (x.releaseVersion && x.releaseVersion !== r.version)) ? "update" : x.status } : x,
        ),
      }));
    } catch {
      /* a failed check just leaves the build as it was */
    }
  }
}

/** Load guilds and servers whenever a session starts; clear them when it ends. Desktop only. */
export function startGuildsLive() {
  onSession({ signedIn: () => void hydrateGuilds(), signedOut: clearGuilds });
  window.setInterval(() => {
    if (useGuilds.getState().releases.length) void checkGuildBuilds();
  }, 10 * 60_000);
  sc.onFrame(handleGuildFrame);
}
