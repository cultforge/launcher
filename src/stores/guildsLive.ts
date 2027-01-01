/**
 * Desktop guilds and servers: CultForge guild APIs through the helper, guild
 * build sync through the Rust backend, and live pings from the mping broker.
 * Contracts: v2 guildApi.ts, guildContent.ts, guildChat.ts, guildServersApi.ts,
 * personalServersApi.ts, guildBuildSync.ts, mping.ts.
 */
import * as sc from "@/backend/sidecar";
import { call } from "@/backend/tauri";
import { nb } from "@/backend/native";
import type { ChatMsg, Guild, GuildMember, GuildPost, GuildRelease, Loader, ReleaseRef, ReleaseRefKind, Server } from "@/data/types";
import { changelogLines, sideSetting } from "@/lib/releaseDiff";
import { joinAddressOf, shownPlayers } from "@/lib/agentAddress";
import { skipWhileBusy, withTimeout } from "@/lib/timeout";
import { onSession } from "./account";
import { useApp } from "./app";
import { getProject, resolveMissing } from "./catalog";
import { linkMinecraftIdentity } from "./guildMissions";
import { useGuilds, type ChannelInfo } from "./guilds";
import { freshLive, handleActivityFrame, leaveAllRooms, loadGuildLive } from "./guildsActivity";
import { rememberInvite, setPerms, type GuildPerms } from "./guildsManage";
import { installGuildBuild, type GuildFileList, type GuildSyncFile } from "./native";
import { useServers } from "./servers";
import { useSocial } from "./social";
import { notify } from "@/lib/notify";
import { toast, useUi } from "./ui";

type Row = Record<string, unknown>;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const LEADER = /^(guild ?master|admin|co-?admin|leader|owner)$/i;
const OFFICER = /^(officer|warden|moderator|mod|sentinel)$/i;
const STAFF_PERMS = ["guild.edit", "members.manage", "roles.manage"];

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

/* ------------------------------------------------------------------ mapping */

/**
 * Who may publish guild build releases: the owner, app admins, `guild.edit`, and
 * (since RX01) roles with `guild.builds.publish`, which may create, update and
 * release builds but not delete them or post guild news.
 */
export const PUBLISH_PERMS = ["guild.edit", "guild.builds.publish", "guild.builds.manage"];
function publishRights(viewer: Row, card: Row, manifest: Row): { canPublish: boolean; canPublishPublic: boolean } {
  const perms = Array.isArray(viewer.permissions) ? (viewer.permissions as unknown[]).map((p) => String(p).toLowerCase()) : [];
  const owner = viewer.is_owner === true || card.is_owner === true;
  const modules = Array.isArray(manifest.modules) ? (manifest.modules as Row[]) : [];
  const manage = modules.some((m) => sc.str(m, "id") === "manage" && m.enabled === true);
  return {
    canPublish: owner || perms.some((p) => PUBLISH_PERMS.includes(p)) || manage || card.can_manage === true,
    canPublishPublic: owner || perms.includes("build.publish_public"),
  };
}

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
  // GuildMemberRecord has no role names, only computed_permissions: managers count as officers.
  const perms = Array.isArray(o.computed_permissions) ? (o.computed_permissions as unknown[]).map(String) : [];
  const officer = roles.some((r) => OFFICER.test(r)) || perms.some((p) => STAFF_PERMS.includes(p));
  return {
    id: `${guildId}:${userId}`,
    guildId,
    userId,
    name: sc.str(o, "nickname") || sc.str(user, "handle_name", "username") || userId,
    hue: sc.hueFor(userId),
    avatar: sc.avatarUrl(userId),
    role: userId === ownerId || roles.some((r) => LEADER.test(r)) ? "Leader" : officer ? "Officer" : "Member",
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

function refsOf(list: unknown, listKind: ReleaseRefKind): ReleaseRef[] {
  return (Array.isArray(list) ? list : []).map((x): ReleaseRef => {
    if (typeof x === "string") return { kind: listKind, name: x, slug: x };
    const o = (x ?? {}) as Row;
    const env = sc.str(o, "env", "environment").toLowerCase();
    return {
      // An entry can say it is a data pack whatever list it sits in.
      kind: sc.str(o, "kind") === "datapack" ? "datapack" : sc.str(o, "kind") === "config" ? "config" : listKind,
      name: sc.str(o, "name", "title", "slug") || "Unnamed",
      slug: sc.str(o, "slug") || undefined,
      projectId: sc.str(o, "project_id") || undefined,
      versionId: sc.str(o, "version_id") || undefined,
      version: sc.str(o, "version", "version_number") || undefined,
      sha512: sc.str(o, "sha512") || undefined,
      sizeBytes: Number(o.size) || undefined,
      url: sc.str(o, "download_url") || undefined,
      env: env === "client" || env === "server" ? env : "both",
      clientSide: sc.str(o, "client_side") || undefined,
      serverSide: sc.str(o, "server_side") || undefined,
      client: sideSetting(o.client),
      server: sideSetting(o.server),
    };
  });
}

/** Build images: the record's URL, else the server's own image route through the helper (404 → the card falls back). */
function buildImage(o: Row, guildId: string, id: string, kind: "icon" | "cover"): string | undefined {
  const url = kind === "icon" ? sc.str(o, "icon_url", "iconUrl") : sc.str(o, "cover_url", "coverUrl", "banner_url");
  return guildMedia(url) ?? sc.mediaUrl(`/media/guilds/${encodeURIComponent(guildId)}/builds/${encodeURIComponent(id)}/${kind}`);
}

function toRelease(o: Row, guildId: string, installed: Set<string>, editor: boolean): GuildRelease | null {
  const id = sc.str(o, "id", "build_id");
  if (!id) return null;
  const draft = o.is_published === false;
  if (draft && !editor) return null;
  const inst = guildInstanceId(guildId, id);
  const mods = Array.isArray(o.required_mods) ? o.required_mods.filter((m) => !["datapack", "config"].includes(sc.str((m ?? {}) as Row, "kind"))).length : 0;
  const bytes = Number(o.download_bytes ?? o.total_download_bytes ?? o.size_bytes) || 0;
  return {
    id,
    guildId,
    buildId: installed.has(inst) ? inst : undefined,
    name: sc.str(o, "name", "title", "display_name") || "Guild build",
    version: sc.str(o, "version") || "1.0.0",
    mc: sc.str(o, "minecraft_version") || "1.20.1",
    loader: toLoader(sc.str(o, "loader")),
    // The record rarely has a size: it comes from the install manifest (loadReleaseSummaries).
    sizeMB: bytes / 1_048_576,
    sizeKnown: bytes > 0,
    installable: o.is_installable === false || o.has_install_manifest === false ? false : undefined,
    icon: buildImage(o, guildId, id, "icon"),
    banner: buildImage(o, guildId, id, "cover"),
    tagline: sc.str(o, "tagline") || undefined,
    draft: draft || undefined,
    content: [...refsOf(o.required_mods, "mod"), ...refsOf(o.shaders, "shader"), ...refsOf(o.resource_packs, "resourcepack")],
    publishedAt: sc.when(o, "updated_at", "created_at"),
    changelog: [sc.str(o, "tagline"), plain(sc.str(o, "description")).split("\n")[0]].filter(Boolean).slice(0, 3),
    mods,
    hues: [sc.hueFor(id), (sc.hueFor(id) + 70) % 360],
  };
}

/** Release notes live in guild news ("<build> <version>" posts from the Release studio). */
function withChangelogs(releases: GuildRelease[], posts: GuildPost[]): GuildRelease[] {
  return releases.map((r) => {
    const head = `${r.name} ${r.version}`.toLowerCase();
    const post = posts.find((p) => p.guildId === r.guildId && p.kind === "news" && p.title.toLowerCase().startsWith(head));
    const lines = post ? changelogLines(post.body) : [];
    return lines.length ? { ...r, changelog: lines.slice(0, 12) } : r;
  });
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
  // No address yet (an agent-hosted server whose tunnel isn't up and has no fallback): not joinable, so not listed.
  const address = joinAddressOf(o).address;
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
  channelIds.set(guildId, withLobbyChats(guildId, ids));
  setChannelInfo(guildId, channels);
  // Server order (position); the guild hall channel is #general since API 2026-12-16.
  const channelNames = [...ids.keys()];

  let news = sc.listOf(manifest.news ?? []);
  let events = sc.listOf(manifest.events ?? []);
  if (!manifest.news) news = sc.listOf(await sc.send("guilds", "list_guild_news", { guild_id: guildId }).catch(() => []), ["data", "news", "items"]);
  if (!manifest.events) events = sc.listOf(await sc.send("guilds", "list_guild_events", { guild_id: guildId }).catch(() => []), ["data", "events", "items"]);
  const posts = [...news.map((n) => toPost(n, guildId, "news", names)), ...events.map((e) => toPost(e, guildId, "event", names))].filter((p): p is GuildPost => !!p);

  const rights = publishRights(viewer, card, manifest);
  const perms: GuildPerms = {
    owner: viewer.is_owner === true || card.is_owner === true,
    list: Array.isArray(viewer.permissions) ? (viewer.permissions as unknown[]).map(String) : [],
    roles: Array.isArray(viewer.roles) ? (viewer.roles as unknown[]).map(String) : [],
  };
  const installed = new Set(useApp.getState().builds.filter((b) => b.kind === "guild").map((b) => b.id));
  const releases = sc
    .listOf(buildsRaw, ["data", "builds", "items"])
    .map((r) => toRelease(r, guildId, installed, rights.canPublish))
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
    ...rights,
  };
  return { guild, members, posts, releases, perms };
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
      releases: withChangelogs(ok.flatMap((x) => x.releases), ok.flatMap((x) => x.posts)),
      chat: [],
      activeId: ok.some((x) => x.guild.id === prev) ? prev : (ok[0]?.guild.id ?? ""),
    });
    for (const x of ok) setPerms(x.guild.id, x.perms);
    if (ok.length) void linkMinecraftIdentity(useSocial.getState().me.id);
    for (const x of ok) void loadRankings(x.guild.id);
    void loadReleaseSummaries(ok.flatMap((x) => x.releases));
    void checkGuildBuilds();
  } catch (e) {
    useGuilds.setState({ loading: false });
    toast({ title: "Couldn't load your guilds", body: errMsg(e), tone: "bad", action: { label: "Try again", run: () => void hydrateGuilds() } });
  }
  await hydrateServers();
  // Live shares (status, TPS, roster) from CultAgent, where a server reports one.
  await Promise.all(useGuilds.getState().guilds.map((g) => loadGuildLive(g.id)));
}

export function clearGuilds() {
  serversGen++;
  window.clearInterval(pingTimer);
  leaveAllRooms();
  channelIds.clear();
  useGuilds.setState({ guilds: [], members: [], posts: [], releases: [], chat: [], activeId: "" });
  useServers.setState({ servers: [] });
}

/* ------------------------------------------------------------------ servers */

let pingTimer = 0;
let mpingPort = 0;

/** Bumped on sign-out so a late poll answer can't bring the servers back. */
let serversGen = 0;

/** Guild and personal servers as the API lists them. `lenient`: a list that fails to load counts as empty. */
async function listServers(lenient: boolean): Promise<Server[]> {
  const get = (p: Promise<unknown>) => (lenient ? p.catch(() => []) : p);
  const releases = useGuilds.getState().releases;
  const guildServers = await Promise.all(
    useGuilds.getState().guilds.map(async (g) =>
      sc.listOf(await get(sc.send("guilds", "list_guild_servers", { guild_id: g.id })), ["data", "servers", "items"]).map((o) => toServer(o, "guild", g.id, releases)),
    ),
  );
  const personal = sc.listOf(await get(sc.send("api", "list_my_personal_servers")), ["data", "servers", "items"]).map((o) => toServer(o, "personal", undefined, releases));
  return [...guildServers.flat(), ...personal].filter((s): s is Server => !!s);
}

export async function hydrateServers() {
  const servers = await listServers(true);
  useServers.setState({ servers });
  await startPings(servers.map((s) => s.address));
}

/**
 * CultAgent tunnel addresses change while the launcher runs (playit, server
 * start/stop). Re-read the lists and take new addresses and newly joinable
 * servers, keeping ping and live-share stats. A failed round changes nothing.
 */
const followAddresses = skipWhileBusy(async () => {
  const gen = serversGen;
  const fresh = await withTimeout(30_000, () => listServers(false));
  const now = useServers.getState().servers;
  const key = (list: Server[]) => list.map((s) => `${s.id}@${s.address}`).sort().join();
  if (gen !== serversGen || key(fresh) === key(now)) return;
  const old = new Map(now.map((s) => [s.id, s]));
  const servers = fresh.map((s) => {
    const o = old.get(s.id);
    return o ? { ...o, address: s.address } : s;
  });
  useServers.setState({ servers });
  await startPings(servers.map((s) => s.address));
});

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
  let pingedOnce = false;
  const tick = skipWhileBusy(async () => {
    const servers = useServers.getState().servers;
    const results = await Promise.all(
      servers.map(async (s) => {
        const key = s.address.includes(":") ? s.address : `${s.address}:25565`;
        try {
          return await withTimeout(8000, async (signal) => {
            const r = await fetch(`http://127.0.0.1:${mpingPort}/query?server=${encodeURIComponent(key)}`, { signal });
            if (!r.ok) return null;
            return [s.id, (await r.json()) as Row] as const;
          });
        } catch {
          return null;
        }
      }),
    );
    const byId = new Map(results.filter((x): x is NonNullable<typeof x> => !!x));
    const before = new Map(useServers.getState().servers.map((s) => [s.id, s.status]));
    queueMicrotask(() => {
      if (!pingedOnce) return void (pingedOnce = true);
      for (const s of useServers.getState().servers)
        if ((s.favorite || s.scope === "guild") && before.get(s.id) === "offline" && s.status === "online") notify("servers", { title: `${s.name} is online`, body: s.players ? `${s.players} playing` : undefined }, `srv-${s.id}`);
    });
    useServers.setState((st) => ({
      servers: st.servers.map((s) => {
        const q = byId.get(s.id);
        if (!q) return s;
        const online = [q.online, q.status, q.reachable].find((v) => typeof v === "boolean") as boolean | undefined;
        if (online === undefined) return s;
        const players = Array.isArray(q.players) ? q.players.length : Number(q.players_online ?? q.playersOnline ?? q.players) || 0;
        const pingPlayers = online ? players : 0;
        // A fresh CultAgent live share decides status and players; the ping adds latency, and its count when the share undercounts.
        const live = freshLive(s);
        if (live) return { ...s, pingPlayers, ping: online ? Math.round(Number(q.latency ?? q.ping ?? q.ping_ms) || 0) : s.ping, players: live.status === "offline" ? s.players : shownPlayers(live.count, pingPlayers) };
        return {
          ...s,
          pingPlayers,
          status: online ? (s.status === "offline" ? "online" : s.status) : "offline",
          players: online ? players : 0,
          max: Number(q.max_players ?? q.maxPlayers) || s.max,
          ping: Math.round(Number(q.latency ?? q.ping ?? q.ping_ms) || 0),
          motd: sc.str(q, "motd") || s.motd,
          history: [...s.history.slice(1), online ? players : 0],
        };
      }),
    }));
  });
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

/** Per-channel server state (API 2026-12-16; older APIs send none of it, so badges stay client-side). */
function setChannelInfo(guildId: string, channels: Row[]) {
  const info: Record<string, ChannelInfo> = {};
  for (const c of channels) {
    info[`${guildId}/${sc.str(c, "name")}`] = {
      unread: Number(c.unread_count) || 0,
      mentions: Number(c.mention_count) || 0,
      canPost: c.can_post !== false,
      canManage: c.can_manage === true,
      fromServer: "unread_count" in c,
    };
  }
  useGuilds.setState((s) => ({ channelInfo: { ...Object.fromEntries(Object.entries(s.channelInfo).filter(([k]) => !k.startsWith(`${guildId}/`))), ...info } }));
}

/** Keep registered lobby chats when the channel list is re-read. */
function withLobbyChats(guildId: string, ids: Map<string, string>): Map<string, string> {
  const out = new Map(ids);
  for (const [k, v] of channelIds.get(guildId) ?? []) if (k.startsWith("lobby/")) out.set(k, v);
  return out;
}

/** A lobby's chat: a hidden channel the channel list never shows, opened by name "lobby/<id>". */
export const lobbyChannel = (lobbyId: string) => `lobby/${lobbyId}`;
export function registerLobbyChannel(guildId: string, lobbyId: string, channelId: string) {
  const ids = channelIds.get(guildId) ?? new Map<string, string>();
  ids.set(lobbyChannel(lobbyId), channelId);
  channelIds.set(guildId, withLobbyChats(guildId, ids));
}

const readTimers = new Map<string, number>();
/** Tell the server a channel is read (debounced; older APIs have no such route, so errors are ignored). */
export function markChannelRead(guildId: string, channel: string) {
  const key = `${guildId}/${channel}`;
  const info = useGuilds.getState().channelInfo[key];
  const channelId = channelIds.get(guildId)?.get(channel);
  if (!info?.fromServer || !channelId) return;
  if (info.unread || info.mentions) useGuilds.setState((s) => ({ channelInfo: { ...s.channelInfo, [key]: { ...info, unread: 0, mentions: 0 } } }));
  window.clearTimeout(readTimers.get(key));
  readTimers.set(key, window.setTimeout(() => void sc.mutate("guilds", "mark_channel_read", { channel_id: channelId }).catch(() => undefined), 1500));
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
    const url = sc.str(r, "invite_url") || (code ? `https://invite.cultforge.com/${code}` : null);
    if (url) rememberInvite(guildId, code ? `https://invite.cultforge.com/${code}` : url);
    return url;
  } catch (e) {
    toast({ title: "Couldn't create an invite", body: errMsg(e), tone: "bad" });
    return null;
  }
}

/* ------------------------------------------------------------ partial reloads */

/** Re-list one guild's channels (after create/edit/delete) without reloading the guild. */
export async function refreshChannels(guildId: string) {
  const raw = await sc.send("guilds", "list_guild_channels", { guild_id: guildId }).catch(() => null);
  if (!raw) return;
  const channels = sc
    .listOf(raw, ["data", "channels", "items"])
    .filter((c) => sc.str(c, "channel_type") !== "voice")
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  const ids = new Map(channels.map((c) => [sc.str(c, "name"), sc.str(c, "id")]));
  channelIds.set(guildId, withLobbyChats(guildId, ids));
  setChannelInfo(guildId, channels);
  const topics = Object.fromEntries(channels.map((c) => [sc.str(c, "name"), sc.str(c, "topic", "description")]).filter(([, t]) => t));
  const names = [...ids.keys()];
  useGuilds.setState((s) => ({ guilds: s.guilds.map((g) => (g.id === guildId ? { ...g, channels: names, topics } : g)) }));
}

/** Re-read one guild's news and events (after edit, pin or delete). */
export async function refreshPosts(guildId: string) {
  const fresh = await loadGuild({ id: guildId }).catch(() => null);
  if (!fresh) return;
  useGuilds.setState((s) => ({ posts: [...s.posts.filter((p) => p.guildId !== guildId), ...fresh.posts] }));
}

/** Re-read one guild's member list (after a role change). */
export async function refreshMembers(guildId: string) {
  const raw = await sc.send("guilds", "list_guild_members", { guild_id: guildId }).catch(() => null);
  if (!raw) return;
  const ownerId = useGuilds.getState().members.find((m) => m.guildId === guildId && m.role === "Leader")?.userId ?? "";
  const members = sc.listOf(raw, ["data", "members", "items"]).map((m) => toMember(m, guildId, ownerId)).filter((m): m is GuildMember => !!m);
  const before = new Map(useGuilds.getState().members.filter((m) => m.guildId === guildId).map((m) => [m.userId, m]));
  useGuilds.setState((s) => ({
    members: [...s.members.filter((m) => m.guildId !== guildId), ...members.map((m) => ({ ...m, xp: before.get(m.userId)?.xp ?? m.xp, presence: before.get(m.userId)?.presence ?? m.presence }))],
  }));
}

/* ------------------------------------------------------------- guild builds */

const firstHttps = (f: Row): string => {
  const lists = [f.urls, f.downloads, f.download_urls].filter(Array.isArray) as unknown[][];
  const all = [sc.str(f, "url", "download_url"), ...lists.flat().map((u) => (typeof u === "string" ? u : sc.str((u ?? {}) as Row, "url")))];
  return all.find((u) => /^https:\/\//i.test(u ?? "")) ?? all.find(Boolean) ?? "";
};

/**
 * Every manifest entry goes to Rust as-is: an entry without a hash, link or
 * path is reported there with the reason, never dropped here (v2 skipped them).
 */
function toSyncFile(f: Row): GuildSyncFile {
  const hashes = sc.objOf(f.hashes ?? {}, []);
  const path = sc.str(f, "path", "rel_path", "relative_path");
  return {
    path,
    name: sc.str(f, "name", "filename") || path.split("/").pop() || path,
    url: firstHttps(f),
    sizeBytes: Number(f.size_bytes ?? f.sizeBytes ?? f.size) || 0,
    sha512: sc.str(hashes, "sha512") || sc.str(f, "sha512", "sha_512"),
    sha256: sc.str(hashes, "sha256") || sc.str(f, "sha256", "sha_256"),
    environment: sc.str(f, "side", "environment", "env") || "both",
  };
}

const isServerOnly = (env: string) => /^(server|server[_-]?only|dedicated[_-]?server)$/i.test(env.trim());

export interface InstallManifest extends GuildFileList {
  sizeBytes: number;
}

/** The guild build's install manifest (one response, not paged). Throws a readable reason. */
export async function fetchInstallManifest(r: GuildRelease): Promise<InstallManifest> {
  let raw: unknown;
  try {
    raw = await sc.send("guilds", "get_guild_build_install_manifest", { guild_id: r.guildId, build_id: r.id });
  } catch (e) {
    const status = e instanceof sc.SidecarError ? e.status : 0;
    if (status === 409 || /409|no install manifest|not generated/i.test(errMsg(e))) {
      throw new Error("The guild hasn't generated a file list for this build yet. Someone who can publish can refresh it from the Release studio.");
    }
    if (status === 404) throw new Error("This build isn't published any more, or you can't see it.");
    throw new Error(`Couldn't load the file list: ${errMsg(e)}`);
  }
  const m = sc.objOf(raw, ["data", "manifest", "install_manifest"]);
  // Server-only entries the guild couldn't resolve don't concern this PC.
  const unavailable = (Array.isArray(m.unresolved) ? m.unresolved : []).filter((u) => !isServerOnly(sc.str((u ?? {}) as Row, "side", "env"))).map((u) => (typeof u === "string" ? u : sc.str((u ?? {}) as Row, "name", "slug", "ref") || sc.str(((u as Row)?.entry ?? {}) as Row, "name", "slug"))).filter(Boolean);
  const rows = sc.listOf(m, ["files", "items", "entries"]);
  const files = rows.map(toSyncFile);
  if (files.length) files.push(...(await missingDepFiles(r, m, rows, unavailable)));
  if (sc.str(m, "mode").toLowerCase() === "pending" || !files.length) {
    throw new Error(
      unavailable.length
        ? `The guild's file list isn't ready: ${unavailable.length} ${unavailable.length === 1 ? "mod" : "mods"} couldn't be found (${unavailable.slice(0, 3).join(", ")}).`
        : "The guild hasn't published any files for this build yet.",
    );
  }
  return {
    files,
    excludes: [...new Set([...(Array.isArray(m.excludes) ? (m.excludes as unknown[]).map(String) : []), "saves/**"])],
    manifestJson: JSON.stringify(m),
    generatedAt: sc.str(m, "generated_at", "manifest_generated_at") || new Date(r.publishedAt).toISOString(),
    unavailable,
    sizeBytes: files.filter((f) => !isServerOnly(f.environment)).reduce((a, f) => a + f.sizeBytes, 0),
  };
}

const DEP_DIR: Record<string, string> = { mod: "mods", shader: "shaderpacks", resourcepack: "resourcepacks" };

/**
 * The guild server only lists what the publisher listed; it flags required
 * dependencies nobody listed (`missing_dependencies`) but never ships them, so
 * the game crashed on start. Fetch those from Modrinth for this build's
 * Minecraft and loader (verified like every other file); what can't be found
 * goes to `unavailable` naming the mod that needs it.
 */
async function missingDepFiles(r: GuildRelease, m: Row, rows: Row[], unavailable: string[]): Promise<GuildSyncFile[]> {
  const missing = (Array.isArray(m.missing_dependencies) ? (m.missing_dependencies as Row[]) : []).filter(
    (d) => d && !d.optional && !isServerOnly(sc.str(d, "side")) && sc.str(d, "project_id"),
  );
  if (!missing.length) return [];
  const have = new Set(rows.map((f) => sc.str(f, "project_id")).filter(Boolean));
  const out: GuildSyncFile[] = [];
  for (const d of missing) {
    const id = sc.str(d, "project_id");
    const by = sc.str(d, "required_by") || "a mod in this build";
    if (have.has(id)) continue;
    try {
      for (const x of await resolveMissing([{ id, requiredBy: by }], r, have)) {
        have.add(x.project.id);
        const f = x.version?.file;
        if (!f?.sha512) throw new Error(`Modrinth has no hash for ${x.project.title}`);
        out.push({ path: `${DEP_DIR[x.project.kind] ?? "mods"}/${f.filename}`, name: `${x.project.title} (needed by ${x.requiredBy ?? by})`, url: f.url, sizeBytes: f.sizeBytes, sha512: f.sha512, sha256: "", environment: "client" });
      }
    } catch (e) {
      console.warn("guild build dependency", id, errMsg(e));
      unavailable.push(`${getProject(id)?.title ?? "A dependency"} (needed by ${by})`);
    }
  }
  return out;
}

/** Download size and file count for each release card (quietly; the card hides size until known). */
async function loadReleaseSummaries(releases: GuildRelease[]) {
  await Promise.all(
    releases.map(async (r) => {
      let patch: Partial<GuildRelease>;
      try {
        const m = await fetchInstallManifest(r);
        patch = { sizeMB: m.sizeBytes / 1_048_576, sizeKnown: m.sizeBytes > 0, files: m.files.length, installable: true };
      } catch {
        patch = { installable: false };
      }
      useGuilds.setState((s) => ({ releases: s.releases.map((x) => (x.id === r.id && x.guildId === r.guildId ? { ...x, ...patch } : x)) }));
    }),
  );
}

/** Install, update or check-and-repair a guild build. Returns the build id at once. */
export function installRelease(releaseId: string, opts: { reinstall?: boolean } = {}): string | null {
  const r = useGuilds.getState().releases.find((x) => x.id === releaseId);
  if (!r) return null;
  const instanceId = guildInstanceId(r.guildId, r.id);
  const setBuild = (buildId: string | undefined) => useGuilds.setState((s) => ({ releases: s.releases.map((x) => (x.id === r.id && x.guildId === r.guildId ? { ...x, buildId } : x)) }));
  setBuild(instanceId);
  void installGuildBuild({ instanceId, release: r, reinstall: opts.reinstall, load: () => fetchInstallManifest(r) }).then(() => {
    if (!useApp.getState().builds.some((b) => b.id === instanceId)) setBuild(undefined);
  });
  return instanceId;
}

/**
 * Compare every installed guild build with its guild release: a newer version,
 * or files missing/changed on this PC, flags the build so Play and Guilds offer
 * an Update. Read-only: nothing is downloaded here.
 */
export async function checkGuildBuilds(only?: string) {
  const { releases } = useGuilds.getState();
  const builds = useApp.getState().builds.filter((b) => b.kind === "guild" && b.location && b.status !== "installing" && b.status !== "syncing" && (!only || b.id === only));
  for (const b of builds) {
    const r = releases.find((x) => guildInstanceId(x.guildId, x.id) === b.id);
    if (!r) continue;
    try {
      const got = await fetchInstallManifest(r);
      const check = await call<{ synced: boolean; missing: string[]; mismatched: string[]; rejected?: unknown[] }>("check_guild_manifest_sync", {
        buildLocation: b.location,
        files: got.files,
        excludes: got.excludes,
        syncMode: "full",
      });
      const guildSync = { missing: check.missing.length, changed: check.mismatched.length, checkedAt: Date.now() };
      const wasReady = useApp.getState().builds.find((x) => x.id === b.id)?.status === "ready";
      if (wasReady && b.releaseVersion && b.releaseVersion !== r.version) notify("updates", { title: `${b.name} ${r.version} is out`, body: "Update it from Play or the guild." }, `gb-${b.id}`);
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

/* --------------------------------------------------------- release publishing */

/** Server mod-list entry (guild build `required_mods` / `shaders` / `resource_packs`; a data pack is a `required_mods` entry with `kind: "datapack"`). */
export function toServerRef(r: ReleaseRef): Row {
  const o: Row = { name: r.name, slug: r.slug || r.projectId || r.name, version: r.version || "latest", env: r.env ?? "both", required: true };
  if (r.kind === "datapack" || r.kind === "config") o.kind = r.kind;
  if (r.versionId) o.version_id = r.versionId;
  if (r.url) o.download_url = r.url;
  if (r.sha512) o.sha512 = r.sha512;
  if (r.sha256) o.sha256 = r.sha256;
  if (r.projectId) o.project_id = r.projectId;
  if (r.clientSide && r.serverSide) Object.assign(o, { client_side: r.clientSide, server_side: r.serverSide });
  if (r.client) o.client = r.client;
  if (r.server) o.server = r.server;
  if (r.sizeBytes) o.size = r.sizeBytes;
  return o;
}

export interface PublishInput {
  guildId: string;
  /** Existing build to update, or undefined to create one. */
  buildId?: string;
  name: string;
  version: string;
  mc: string;
  loader: Loader;
  tagline: string;
  refs: ReleaseRef[];
  published: boolean;
  publicCatalog?: boolean;
  icon?: { base64: string; type: string };
  banner?: { base64: string; type: string };
}

/** Create or update the guild build, then rebuild its install manifest. Returns the build id and what the server couldn't resolve. */
export async function publishBuild(p: PublishInput, step: (label: string, frac: number) => void): Promise<{ buildId: string; unresolved: string[] }> {
  const lists = {
    // Data packs are ordinary required_mods entries with kind "datapack" (API bundle 2026-12-15-datapacks).
    required_mods: p.refs.filter((r) => r.kind === "mod" || r.kind === "datapack" || r.kind === "config").map(toServerRef),
    shaders: p.refs.filter((r) => r.kind === "shader").map(toServerRef),
    resource_packs: p.refs.filter((r) => r.kind === "resourcepack").map(toServerRef),
  };
  const body: Row = { guild_id: p.guildId, name: p.name, version: p.version, minecraft_version: p.mc, loader: p.loader, tagline: p.tagline.slice(0, 300), is_published: p.published, ...lists };
  if (p.publicCatalog !== undefined) body.is_public_catalog = p.publicCatalog;
  step("Saving the release", 0.55);
  let buildId = p.buildId;
  if (buildId) {
    await sc.mutate("guilds", "update_guild_build", { ...body, build_id: buildId }, "PATCH");
  } else {
    const created = sc.objOf(await sc.mutate("guilds", "create_guild_build", body), ["data", "build"]);
    buildId = sc.str(created, "id", "build_id");
    if (!buildId) throw new Error("The server didn't return the new build's id");
  }
  for (const [kind, img] of [["icon", p.icon], ["cover", p.banner]] as const) {
    if (!img) continue;
    step(kind === "icon" ? "Uploading the icon" : "Uploading the banner", 0.68);
    await sc.mutate("guilds", kind === "icon" ? "upload_or_set_build_icon" : "upload_or_set_build_cover_image", { guild_id: p.guildId, build_id: buildId, image_base64: img.base64, content_type: img.type });
  }
  step("Building the members' file list", 0.78);
  let unresolved: string[] = [];
  try {
    const raw = sc.objOf(await sc.mutate("guilds", "refresh_guild_build_install_manifest", { guild_id: p.guildId, build_id: buildId }), ["data", "manifest"]);
    unresolved = (Array.isArray(raw.unresolved) ? raw.unresolved : []).map((u) => (typeof u === "string" ? u : sc.str((u ?? {}) as Row, "name", "slug"))).filter(Boolean);
  } catch {
    /* saving already regenerates it on current servers; the refresh is belt and braces */
  }
  return { buildId, unresolved };
}

/** Rebuild a build's install manifest (fixes "no file list yet"). */
export async function refreshManifest(guildId: string, buildId: string): Promise<void> {
  await sc.mutate("guilds", "refresh_guild_build_install_manifest", { guild_id: guildId, build_id: buildId });
}

/** Re-read one guild's builds after publishing. */
export async function reloadReleases(guildId: string) {
  const raw = await sc.send("guilds", "list_guild_builds", { guild_id: guildId }).catch(() => null);
  const g = useGuilds.getState().guilds.find((x) => x.id === guildId);
  const installed = new Set(useApp.getState().builds.filter((b) => b.kind === "guild").map((b) => b.id));
  const fresh = sc
    .listOf(raw, ["data", "builds", "items"])
    .map((o) => toRelease(o, guildId, installed, !!g?.canPublish))
    .filter((r): r is GuildRelease => !!r);
  useGuilds.setState((s) => ({ releases: [...s.releases.filter((r) => r.guildId !== guildId), ...withChangelogs(fresh, s.posts)] }));
  void loadReleaseSummaries(fresh);
}

/** Take a release off the guild for good. False when the server refused. */
export async function deleteRelease(guildId: string, buildId: string, name: string): Promise<boolean> {
  try {
    await sc.mutate("guilds", "delete_guild_build", { guild_id: guildId, build_id: buildId }, "DELETE");
  } catch (e) {
    toast({ title: `Couldn't delete ${name}`, body: errMsg(e), tone: "bad" });
    return false;
  }
  useGuilds.setState((s) => ({ releases: s.releases.filter((r) => r.id !== buildId) }));
  toast({ title: `${name} deleted`, tone: "ok" });
  return true;
}

/** Post the changelog as guild news so members see what changed. */
export async function announceRelease(guildId: string, title: string, body: string) {
  await sc.mutate("guilds", "create_guild_news", { guild_id: guildId, title, body, body_format: "markdown", is_published: true });
}

/** SHA-512 (to find it on Modrinth) and SHA-256 of a file in a local build; both go into the published build. */
export async function hashLocalFile(path: string): Promise<{ sha512: string; sha256: string }> {
  const h = await nb.hashFile(path);
  return { sha512: h.sha512.toLowerCase(), sha256: (h.sha256 ?? "").toLowerCase() };
}

/** Load guilds and servers whenever a session starts; clear them when it ends. Desktop only. */
export function startGuildsLive() {
  onSession({ signedIn: () => void hydrateGuilds(), signedOut: clearGuilds });
  // "Check guild builds for changes": every N minutes (0 = off), looked at once a minute.
  let lastCheck = Date.now();
  window.setInterval(() => {
    const every = useUi.getState().prefs.guildCheckMinutes;
    if (!every || Date.now() - lastCheck < every * 60_000) return;
    lastCheck = Date.now();
    if (useGuilds.getState().releases.length) void checkGuildBuilds();
  }, 60_000);
  sc.onFrame(handleGuildFrame);
  sc.onFrame(handleActivityFrame);
  // Agent-hosted servers: a new tunnel address reaches the lists (and Join) within a minute.
  window.setInterval(() => {
    if (!document.hidden && useServers.getState().servers.length + useGuilds.getState().guilds.length > 0) void followAddresses();
  }, 60_000);
  // Backstop for missed live_share frames: the open guild every 2 minutes.
  window.setInterval(() => {
    const id = useGuilds.getState().activeId;
    if (id && !document.hidden) void loadGuildLive(id);
  }, 2 * 60_000);
}
