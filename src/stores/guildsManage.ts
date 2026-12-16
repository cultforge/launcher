/**
 * Guild management and the guild extras the server offers beyond the hall:
 * roles + permission catalog, settings and branding, kicks, channels, guild
 * servers (+ icon/cover), news edit/pin/delete, event edit + attendees,
 * invites (revoke, pending, preview), leave, forms, hotfixes, member stats,
 * discovery and the server join flow (requirements + effective address).
 *
 * Every control is gated on the viewer's permissions from the guild manifest
 * (`viewer.permissions`, `viewer.is_owner`); the server enforces them again.
 * Request bodies follow `cultsdk/db/_schema.py` (Server.Expects.*) exactly.
 * Desktop calls go through the helper (`/send/{module}/{command}`); in the
 * browser preview they fail with "desktop only".
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { GuildPost, GuildRelease, Server } from "@/data/types";
import { AGENT_PLACEHOLDER, fallbackOf, isPlaceholder, joinAddressOf } from "@/lib/agentAddress";
import { time } from "@/lib/apiRows";
import { effectiveSides } from "@/lib/releaseDiff";
import { useApp } from "./app";
import { useGuilds } from "./guilds";
import { hydrateServers, refreshChannels, refreshMembers, refreshPosts } from "./guildsLive";
import { toast } from "./ui";

type Row = Record<string, unknown>;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* -------------------------------------------------------------------- types */

export interface GuildPerms {
  owner: boolean;
  list: string[];
  roles: string[];
}

export interface PermDef {
  id: string;
  group: string;
  description: string;
  /** Short plain name (API 2026-12-16; older catalogs only have the id). */
  label?: string;
}

export interface GuildRole {
  id: string;
  name: string;
  color: string;
  rank: number;
  permissions: string[];
}

export interface ChannelRec {
  id: string;
  name: string;
  description: string;
  type: "text" | "news" | "forum" | "guildhall";
  position: number;
  archived: boolean;
  /** role id -> {view, post}: true allows, false denies, missing = role default. */
  overwrites: Record<string, { view?: boolean; post?: boolean }>;
}

export interface GuildServerRec {
  id: string;
  name: string;
  description: string;
  address: string;
  port: number;
  requiredBuild: string;
  buildId?: string;
  themeColor: string;
  active: boolean;
  icon?: string;
  cover?: string;
  /** Where players connect now ("" = nowhere yet); `tunnel` when CultAgent supplied it. */
  effective: string;
  tunnel: boolean;
  /** When the agent last set or cleared its tunnel address. */
  tunnelAt?: number;
  /** The primary CultAgent node (set while one is bound). */
  node?: string;
}

export interface FormField {
  id: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox" | "number";
  required: boolean;
  options?: string[];
}

export interface GuildForm {
  id: string;
  guildId: string;
  title: string;
  description: string;
  fields: FormField[];
  open: boolean;
  submissions: number;
  mine?: string;
  at: number;
}

export interface FormSubmission {
  id: string;
  userId: string;
  name: string;
  answers: Record<string, unknown>;
  at: number;
}

export interface Hotfix {
  id: string;
  guildId: string;
  title: string;
  body: string;
  severity: "info" | "fix" | "critical";
  channel: "update" | "hotfix" | "announcement";
  versionMin?: string;
  versionMax?: string;
  published: boolean;
  at: number;
}

export interface MemberStats {
  userId: string;
  name: string;
  avatar?: string;
  kills: number;
  deaths: number;
  kd: number;
  playtimeMin: number;
  advancements: number;
  blocksBroken: number;
  blocksPlaced: number;
  mobsKilled: number;
  messages: number;
  reputation: number;
  xp: number;
  distance: number;
  level: number;
  lastActive?: number;
}

export interface Rsvp {
  userId: string;
  name: string;
  status: string;
  avatar?: string;
}

export interface DiscoverCard {
  id: string;
  name: string;
  description: string;
  icon?: string;
  banner?: string;
  members: number;
  servers: number;
  builds: number;
  tags: string[];
  featured: boolean;
  shareUrl: string;
}

export interface PendingInvite {
  code: string;
  guildId: string;
  guildName: string;
  icon?: string;
  expiresAt?: number;
  url: string;
}

export interface InvitePreview {
  code: string;
  guildId: string;
  name: string;
  description: string;
  icon?: string;
  banner?: string;
  valid: boolean;
  usesLeft?: number;
  expiresAt?: number;
}

export interface GuildSettings {
  name: string;
  description: string;
  discord: string;
  listed: boolean;
  tags: string[];
}

export interface JoinCheck {
  canJoin: boolean;
  requiredBuild: string;
  message: string;
  missing: string[];
  mismatched: string[];
  connect?: { address: string; port: number; name: string };
}

interface ManageState {
  perms: Record<string, GuildPerms>;
  catalog: PermDef[];
  /** Catalog group id -> section title. */
  groups: Record<string, string>;
  roles: Record<string, GuildRole[]>;
  channels: Record<string, ChannelRec[]>;
  servers: Record<string, GuildServerRec[]>;
  forms: Record<string, GuildForm[]>;
  hotfixes: Record<string, Hotfix[]>;
  stats: Record<string, MemberStats[]>;
  settings: Record<string, GuildSettings>;
  /** Invite codes made in this session, per guild (so they can be revoked). */
  invites: Record<string, { code: string; url: string; at: number }[]>;
  pending: PendingInvite[];
  /** Server join checks per Server.id. */
  checks: Record<string, JoinCheck>;
}

const EMPTY_PERMS: GuildPerms = { owner: false, list: [], roles: [] };

export const useManage = create<ManageState>()((): ManageState => ({
  perms: {},
  catalog: [],
  groups: {},
  roles: {},
  channels: {},
  servers: {},
  forms: {},
  hotfixes: {},
  stats: {},
  settings: {},
  invites: {},
  pending: [],
  checks: {},
}));

/* -------------------------------------------------------------- permissions */

export function setPerms(guildId: string, p: GuildPerms) {
  useManage.setState((s) => ({ perms: { ...s.perms, [guildId]: p } }));
}

export const permsOf = (s: ManageState, guildId: string) => s.perms[guildId] ?? EMPTY_PERMS;
const has = (p: GuildPerms, perm: string) => p.owner || p.list.includes(perm);

/** What the viewer may do in a guild (mirrors the server's checks). */
export function rightsOf(p: GuildPerms) {
  const editor = has(p, "guild.edit");
  return {
    owner: p.owner,
    /** News, events, servers, forms, hotfixes, settings (owner / guild.edit). */
    editor,
    channels: has(p, "channels.create"),
    members: has(p, "members.manage") || has(p, "members.kick"),
    roles: has(p, "roles.manage"),
    assign: has(p, "roles.manage") || has(p, "members.manage") || has(p, "members.roles"),
    invites: has(p, "invites.create") || editor,
    /** Full game-log view: console lines, coordinates. */
    staffView: editor || has(p, "agent.view") || has(p, "agent.manage"),
    /** Author guild missions (owner / guild.edit / guild.missions.publish). */
    missions: editor || has(p, "guild.missions.publish"),
    /** See every player's mission progress (authors + agent.view). */
    missionProgress: editor || has(p, "guild.missions.publish") || has(p, "agent.view"),
  };
}
export type Rights = ReturnType<typeof rightsOf>;
export const anyManage = (r: Rights) => r.editor || r.channels || r.members || r.roles;

/* ---------------------------------------------------------------- utilities */

function patchMap<K extends keyof ManageState>(key: K, guildId: string, value: ManageState[K] extends Record<string, infer V> ? V : never) {
  useManage.setState((s) => ({ [key]: { ...(s[key] as Record<string, unknown>), [guildId]: value } }) as Partial<ManageState>);
}

async function run<T>(label: string, fn: () => Promise<T>, ok?: string): Promise<T | null> {
  try {
    const r = await fn();
    if (ok) toast({ title: ok, tone: "ok" });
    return r;
  } catch (e) {
    toast({ title: label, body: errMsg(e), tone: "bad" });
    return null;
  }
}

/** File → base64 (no data: prefix) + content type, refusing oversized or odd files before upload. */
export async function readImage(file: File, maxBytes: number): Promise<{ base64: string; type: string }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Use a PNG, JPEG or WebP image.");
  if (file.size > maxBytes) throw new Error(`That image is ${(file.size / 1_048_576).toFixed(1)} MB; the limit is ${maxBytes / 1_048_576} MB.`);
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { base64: btoa(bin), type: file.type };
}

const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

/* -------------------------------------------------------------------- roles */

export async function loadCatalog() {
  if (!native || useManage.getState().catalog.length) return;
  const raw = await sc.send("guilds", "guild_role_permission_catalog").catch(() => null);
  const catalog = sc.listOf(raw).map((p): PermDef => ({ id: sc.str(p, "id"), group: sc.str(p, "group") || "guild", description: sc.str(p, "description"), label: sc.str(p, "label") || undefined })).filter((p) => p.id);
  const groups = Object.fromEntries(sc.listOf(sc.objOf(raw, []).groups ?? []).map((g) => [sc.str(g, "id"), sc.str(g, "label")]));
  useManage.setState({ catalog, groups });
}

const toRole = (o: Row): GuildRole => ({ id: sc.str(o, "id"), name: sc.str(o, "name"), color: sc.str(o, "color_hex") || "#B8B6CC", rank: num(o.rank), permissions: strs(o.permissions) });

export async function loadRoles(guildId: string) {
  if (!native) return;
  const raw = await sc.send("guilds", "list_guild_roles", { guild_id: guildId }).catch(() => null);
  patchMap("roles", guildId, sc.listOf(raw).map(toRole).filter((r) => r.id));
}

export async function saveRole(guildId: string, role: Omit<GuildRole, "id"> & { id?: string }) {
  const body = { guild_id: guildId, name: role.name.trim(), color_hex: role.color, permissions: role.permissions, rank: role.rank };
  const ok = await run(role.id ? "Couldn't save the role" : "Couldn't create the role", () =>
    role.id ? sc.mutate("guilds", "update_guild_role", { ...body, role_id: role.id }, "PATCH") : sc.mutate("guilds", "create_guild_role", body),
  role.id ? `Saved ${role.name}` : `Created ${role.name}`);
  if (ok) await loadRoles(guildId);
  return !!ok;
}

export async function setMemberRole(guildId: string, userId: string, name: string, role: GuildRole, give: boolean) {
  const ok = await run(give ? "Couldn't give the role" : "Couldn't remove the role", () =>
    give
      ? sc.mutate("guilds", "assign_role_to_member", { guild_id: guildId, target_user_id: userId, role_id: role.id })
      : sc.mutate("guilds", "revoke_role_from_member", { guild_id: guildId, target_user_id: userId, role_id: role.id }, "DELETE"),
  give ? `${name} is now ${role.name}` : `${role.name} removed from ${name}`);
  if (ok) void refreshMembers(guildId);
  return !!ok;
}

export async function kickMember(guildId: string, userId: string, name: string) {
  const drop = () => useGuilds.setState((s) => ({ members: s.members.filter((m) => !(m.guildId === guildId && (m.userId === userId || m.id === userId))), guilds: s.guilds.map((g) => (g.id === guildId ? { ...g, members: Math.max(0, g.members - 1) } : g)) }));
  const ok = await run(`Couldn't remove ${name}`, () => sc.mutate("guilds", "kick_guild_member", { guild_id: guildId, target_user_id: userId }, "DELETE"), `${name} was removed from the guild`);
  if (ok) drop();
  return !!ok;
}


/* ----------------------------------------------------------------- settings */

export async function loadSettings(guildId: string) {
  const g = useGuilds.getState().guilds.find((x) => x.id === guildId);
  const raw = await sc.send("guilds", "get_guild", { guild_id: guildId }).catch(() => null);
  const d = sc.objOf(raw, ["data"]);
  patchMap("settings", guildId, {
    name: sc.str(d, "name") || g?.name || "",
    description: sc.str(d, "description"),
    discord: sc.str(d, "discord_widget_source"),
    listed: d.is_listed === true,
    tags: strs(d.tags),
  });
}

export async function saveSettings(guildId: string, next: GuildSettings) {
  const prev = useManage.getState().settings[guildId];
  // GuildUpdateRequest: only send what changed (name has min 3 chars; description ≤ 400).
  const body: Row = { guild_id: guildId };
  if (!prev || next.name !== prev.name) body.name = next.name.trim();
  if (!prev || next.description !== prev.description) body.description = next.description.trim().slice(0, 400);
  if (!prev || next.discord !== prev.discord) body.discord_widget_source = next.discord.trim();
  if (!prev || next.listed !== prev.listed) body.is_listed = next.listed;
  if (!prev || next.tags.join() !== prev.tags.join()) body.tags = next.tags;
  const apply = () => {
    patchMap("settings", guildId, next);
    useGuilds.setState((s) => ({ guilds: s.guilds.map((g) => (g.id === guildId ? { ...g, name: next.name.trim(), motto: next.description.split("\n")[0] ?? "", discordSource: next.discord.trim() || undefined } : g)) }));
  };
  const ok = await run("Couldn't save the settings", () => sc.mutate("guilds", "update_guild", body, "PATCH"), "Guild settings saved");
  if (ok) apply();
  return !!ok;
}

/** Guild icon or banner (helper proxies `upload_guild_icon` / `upload_guild_banner` straight to the guilds API). */
export async function uploadBranding(guildId: string, kind: "icon" | "banner", file: File) {
  try {
    const img = await readImage(file, kind === "icon" ? 1_048_576 : 4 * 1_048_576);
    await sc.mutate("guilds", kind === "icon" ? "upload_guild_icon" : "upload_guild_banner", { guild_id: guildId, image_base64: img.base64, content_type: img.type });
    const url = sc.mediaUrl(`/media/guilds/${encodeURIComponent(guildId)}/${kind}?fresh=1&cb=${Date.now()}`);
    useGuilds.setState((s) => ({ guilds: s.guilds.map((g) => (g.id === guildId ? { ...g, [kind]: url } : g)) }));
    toast({ title: kind === "icon" ? "Guild icon updated" : "Guild banner updated", tone: "ok" });
  } catch (e) {
    toast({ title: kind === "icon" ? "Couldn't update the icon" : "Couldn't update the banner", body: errMsg(e), tone: "bad" });
  }
}

/** Leave a guild (the owner can't; the server says so). */
export async function leaveGuild(guildId: string) {
  const g = useGuilds.getState().guilds.find((x) => x.id === guildId);
  const drop = () =>
    useGuilds.setState((s) => {
      const guilds = s.guilds.filter((x) => x.id !== guildId);
      return { guilds, activeId: s.activeId === guildId ? (guilds[0]?.id ?? "") : s.activeId, posts: s.posts.filter((p) => p.guildId !== guildId), members: s.members.filter((m) => m.guildId !== guildId) };
    });
  const ok = await run("Couldn't leave the guild", () => sc.mutate("guilds", "leave_guild", { guild_id: guildId }), `You left ${g?.name ?? "the guild"}`);
  if (ok) {
    drop();
    void hydrateServers();
  }
  return !!ok;
}

/* ----------------------------------------------------------------- channels */

const toChannel = (o: Row): ChannelRec => ({
  id: sc.str(o, "id"),
  name: sc.str(o, "name"),
  description: sc.str(o, "description"),
  type: (["text", "news", "forum", "guildhall"].includes(sc.str(o, "channel_type")) ? sc.str(o, "channel_type") : "text") as ChannelRec["type"],
  position: num(o.position),
  archived: o.archived === true,
  overwrites: (o.overwrites && typeof o.overwrites === "object" ? o.overwrites : {}) as ChannelRec["overwrites"],
});

export async function loadChannels(guildId: string) {
  const raw = await sc.send("guilds", "list_guild_channels", { guild_id: guildId, include_archived: true }).catch(() => null);
  patchMap("channels", guildId, sc.listOf(raw, ["data", "channels", "items"]).map(toChannel).filter((c) => c.id).sort((a, b) => a.position - b.position));
}

export async function saveChannel(guildId: string, ch: { id?: string; name: string; description: string; type: ChannelRec["type"]; position?: number; archived?: boolean; overwrites?: ChannelRec["overwrites"] }) {
  const name = ch.name.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
  // Topics can be cleared (""), so send it as is; overwrites/archived only when set (older APIs ignore them).
  const body: Row = { guild_id: guildId, name, channel_type: ch.type, description: ch.id ? ch.description.trim() : ch.description.trim() || undefined, archived: ch.archived, overwrites: ch.overwrites };
  const ok = await run(ch.id ? "Couldn't save the channel" : "Couldn't create the channel", () =>
    ch.id ? sc.mutate("guilds", "update_guild_channel", { ...body, channel_id: ch.id, position: ch.position }, "PATCH") : sc.mutate("guilds", "create_guild_channel", body),
  ch.id ? `Saved #${name}` : `Created #${name}`);
  if (ok) await Promise.all([loadChannels(guildId), refreshChannels(guildId)]);
  return !!ok;
}

/** New channel order (ids top to bottom). */
export async function reorderChannels(guildId: string, ids: string[]) {
  const ok = await run("Couldn't reorder the channels", () => sc.mutate("guilds", "reorder_guild_channels", { guild_id: guildId, ids }));
  if (ok) await Promise.all([loadChannels(guildId), refreshChannels(guildId)]);
  return !!ok;
}

export async function deleteChannel(guildId: string, ch: ChannelRec) {
  const ok = await run(`Couldn't delete #${ch.name}`, () => sc.mutate("guilds", "delete_guild_channel", { guild_id: guildId, channel_id: ch.id }, "DELETE"), `Deleted #${ch.name}`);
  if (ok) await Promise.all([loadChannels(guildId), refreshChannels(guildId)]);
}

/* ------------------------------------------------------------ guild servers */

function toServerRec(o: Row): GuildServerRec {
  const join = joinAddressOf(o);
  return {
    id: sc.str(o, "id"),
    name: sc.str(o, "name"),
    description: sc.str(o, "description"),
    address: fallbackOf(sc.str(o, "configured_address", "server_address")),
    port: num(o.configured_port ?? o.port) || 25565,
    requiredBuild: sc.str(o, "required_build"),
    buildId: sc.str(o, "build_id") || undefined,
    themeColor: sc.str(o, "theme_color") || "#7A2CFF",
    active: o.is_active !== false,
    icon: sc.str(o, "icon_url") || undefined,
    cover: sc.str(o, "cover_url") || undefined,
    effective: join.address,
    tunnel: join.tunnel,
    tunnelAt: time(o.tunnel_updated_at),
    node: sc.str(o, "preferred_agent_node_id") || undefined,
  };
}

export async function loadServerRecs(guildId: string) {
  const raw = await sc.send("guilds", "list_guild_servers", { guild_id: guildId }).catch(() => null);
  if (raw === null && useManage.getState().servers[guildId]) return; // a failed refresh keeps the list
  patchMap("servers", guildId, sc.listOf(raw, ["data", "servers", "items"]).map(toServerRec).filter((s) => s.id));
}

export interface ServerDraft {
  id?: string;
  name: string;
  description: string;
  address: string;
  port: number;
  requiredBuild: string;
  buildId?: string;
  themeColor: string;
  active: boolean;
}

/** v2 keeps region/tags/status in a `<!-- cf … -->` trailer inside the description; keep it when editing. */
const trailerOf = (d: string) => d.match(/<!--\s*cf\s+[^>]*-->/i)?.[0] ?? "";
export const plainDescription = (d: string) => d.replace(/<!--\s*cf\s+[^>]*-->/gi, "").trim();

export async function saveServer(guildId: string, d: ServerDraft, before?: GuildServerRec) {
  const trailer = before ? trailerOf(before.description) : "";
  const description = [d.description.trim(), trailer].filter(Boolean).join("\n\n").slice(0, 1000);
  const body: Row = {
    guild_id: guildId,
    name: d.name.trim(),
    description: description || undefined,
    // An agent-hosted server may have no fallback; the API requires an address, so it gets the never-resolving placeholder.
    server_address: d.address.trim() || AGENT_PLACEHOLDER,
    port: d.port || 25565,
    required_build: d.requiredBuild.trim(),
    build_id: d.buildId || undefined,
    theme_color: d.themeColor,
    is_active: d.active,
  };
  const ok = await run(d.id ? "Couldn't save the server" : "Couldn't add the server", () =>
    d.id ? sc.mutate("guilds", "update_guild_server", { ...body, server_id: d.id }, "PATCH") : sc.mutate("guilds", "create_guild_server", body),
  d.id ? `Saved ${d.name}` : `Added ${d.name}`);
  if (!ok) return null;
  await Promise.all([loadServerRecs(guildId), hydrateServers()]);
  // The server's id (for binding a new one to its CultAgent node).
  return d.id ?? (sc.str(sc.objOf(ok, ["data", "server"]), "id") || null);
}

export async function deleteServer(guildId: string, s: GuildServerRec) {
  const ok = await run(`Couldn't remove ${s.name}`, () => sc.mutate("guilds", "delete_guild_server", { guild_id: guildId, server_id: s.id }, "DELETE"), `Removed ${s.name}`);
  if (ok) await Promise.all([loadServerRecs(guildId), hydrateServers()]);
}

/** Server card art (RX01): icon ≤ 1 MiB, cover ≤ 4 MiB. */
export async function uploadServerImage(guildId: string, s: GuildServerRec, kind: "icon" | "cover", file: File) {
  try {
    const img = await readImage(file, kind === "icon" ? 1_048_576 : 4 * 1_048_576);
    await sc.mutate("guilds", kind === "icon" ? "upload_or_set_server_icon" : "upload_or_set_server_cover_image", { guild_id: guildId, server_id: s.id, image_base64: img.base64, content_type: img.type });
    await loadServerRecs(guildId);
    toast({ title: `${s.name}: ${kind} updated`, tone: "ok" });
  } catch (e) {
    toast({ title: `Couldn't update the ${kind}`, body: errMsg(e), tone: "bad" });
  }
}

/** Image URL for a guild server's icon/cover (through the helper's media proxy). */
export function serverImage(guildId: string, rec: Pick<GuildServerRec, "id" | "icon" | "cover">, kind: "icon" | "cover"): string | undefined {
  const url = kind === "icon" ? rec.icon : rec.cover;
  if (!url) return undefined;
  if (!native) return url;
  return sc.mediaUrl(`/media/guilds/${encodeURIComponent(guildId)}/servers/${encodeURIComponent(rec.id)}/${kind}`);
}

/* --------------------------------------------------------------- news/events */

export async function updateNews(post: GuildPost, patch: { title?: string; body?: string; pinned?: boolean }) {
  const ok = await run("Couldn't update the post", async () => {
    if (patch.pinned !== undefined && patch.title === undefined && patch.body === undefined) {
      return sc.mutate("guilds", patch.pinned ? "pin_guild_news" : "unpin_guild_news", { guild_id: post.guildId, news_id: post.id });
    }
    const body: Row = { guild_id: post.guildId, news_id: post.id };
    if (patch.title !== undefined) body.title = patch.title.trim();
    if (patch.body !== undefined) {
      body.body = patch.body.trim();
      body.body_format = "markdown";
    }
    if (patch.pinned !== undefined) body.is_pinned = patch.pinned;
    return sc.mutate("guilds", "update_guild_news", body, "PATCH");
  }, patch.pinned === undefined ? "Post updated" : patch.pinned ? "Pinned to the hall" : "Unpinned");
  if (ok) await refreshPosts(post.guildId);
  return !!ok;
}

export async function deleteNews(post: GuildPost) {
  const drop = () => useGuilds.setState((s) => ({ posts: s.posts.filter((p) => p.id !== post.id) }));
  const ok = await run("Couldn't delete the post", () => sc.mutate("guilds", "delete_guild_news", { guild_id: post.guildId, news_id: post.id }, "DELETE"), "Post deleted");
  if (ok) drop();
}

export async function updateEvent(post: GuildPost, patch: { title: string; body: string; startsAt: number; location: string; maxParticipants?: number }) {
  const body: Row = {
    guild_id: post.guildId,
    event_id: post.id,
    title: patch.title.trim(),
    description: patch.body.trim(),
    body_format: "markdown",
    starts_at: new Date(patch.startsAt).toISOString(),
    location: patch.location.trim() || undefined,
  };
  if (patch.maxParticipants) body.max_participants = patch.maxParticipants;
  const ok = await run("Couldn't update the event", () => sc.mutate("guilds", "update_guild_event", body, "PATCH"), "Event updated");
  if (ok) await refreshPosts(post.guildId);
  return !!ok;
}

export async function loadRsvps(post: GuildPost): Promise<Rsvp[]> {
  const raw = await sc.send("guilds", "list_event_rsvps", { guild_id: post.guildId, event_id: post.id });
  return sc.listOf(raw).map((o) => ({
    userId: sc.str(o, "user_id"),
    name: sc.str(o, "handle_name", "username") || "Member",
    status: sc.str(o, "status") || "going",
    avatar: sc.avatarUrl(sc.str(o, "user_id")),
  }));
}

/* ------------------------------------------------------------------ invites */

export function rememberInvite(guildId: string, url: string) {
  const code = url.replace(/^https?:\/\/[^/]+\//, "").replace(/[/?#].*$/, "");
  if (!code) return;
  useManage.setState((s) => ({ invites: { ...s.invites, [guildId]: [{ code, url, at: Date.now() }, ...(s.invites[guildId] ?? []).filter((x) => x.code !== code)] } }));
}

export async function revokeInvite(guildId: string, codeOrUrl: string) {
  const code = codeOrUrl.trim().replace(/^https?:\/\/[^/]+\//i, "").replace(/[/?#].*$/, "");
  if (!code) return false;
  const drop = () => useManage.setState((s) => ({ invites: { ...s.invites, [guildId]: (s.invites[guildId] ?? []).filter((x) => x.code !== code) } }));
  const ok = await run("Couldn't revoke the invite", () => sc.mutate("invite", "revoke_invite", { code }, "DELETE"), `Invite ${code} revoked`);
  if (ok) drop();
  return !!ok;
}

export async function loadPendingInvites() {
  if (!native) return;
  const raw = await sc.send("invite", "pending_curated_invites_for_me").catch(() => null);
  const pending = sc.listOf(raw).map((o): PendingInvite => ({
    code: sc.str(o, "code"),
    guildId: sc.str(o, "guild_id"),
    guildName: sc.str(o, "guild_name") || "A guild",
    icon: guildMediaUrl(sc.str(o, "guild_icon_url")),
    expiresAt: sc.str(o, "expires_at") ? Date.parse(sc.str(o, "expires_at")) : undefined,
    url: sc.str(o, "invite_url"),
  }));
  useManage.setState({ pending: pending.filter((p) => p.code) });
}

/**
 * Invite preview before joining. Caveat: the helper's `invite/preview_invite`
 * id collides with the invite host's HTML landing page `GET /{code}`, which
 * answers HTML to the helper's "accept anything" header. When that happens there's no
 * preview (null) and joining still works.
 */
export async function previewInvite(input: string): Promise<InvitePreview | null> {
  const code = input.trim().replace(/^https?:\/\/[^/]+\//i, "").replace(/[/?#].*$/, "");
  if (!code) return null;
  try {
    const raw = await sc.send<Row>("invite", "preview_invite", { code });
    const d = sc.objOf(raw, ["data"]);
    if (!sc.str(d, "guild_name")) return null;
    return {
      code,
      guildId: sc.str(d, "guild_id"),
      name: sc.str(d, "guild_name"),
      description: sc.str(d, "guild_description"),
      icon: guildMediaUrl(sc.str(d, "guild_icon_url")),
      banner: guildMediaUrl(sc.str(d, "guild_banner_url")),
      valid: d.is_valid !== false,
      usesLeft: typeof d.uses_remaining === "number" ? d.uses_remaining : undefined,
      expiresAt: sc.str(d, "expires_at") ? Date.parse(sc.str(d, "expires_at")) : undefined,
    };
  } catch (e) {
    if (e instanceof sc.SidecarError && e.status === 404) return { code, guildId: "", name: "", description: "", valid: false };
    return null;
  }
}

/** guilds.cultforge.com images go through the helper (same rule as guildsLive.guildMedia). */
function guildMediaUrl(url: string): string | undefined {
  if (!url) return undefined;
  const m = url.match(/^https?:\/\/(?:www\.)?guilds\.cultforge\.com\/v1\/guilds\/(.+?)(?:\?.*)?$/i);
  return m ? sc.mediaUrl(`/media/guilds/${m[1]}`) : url;
}

/* ------------------------------------------------------------------ discover */

export async function discoverGuilds(query: string, sort: "featured" | "members" | "newest" | "name" = "members"): Promise<DiscoverCard[]> {
  // The helper's own /guilds/discover route proxies GET /v1/guilds/discover (no session needed).
  const raw = await sc.request<Row>("/guilds/discover", { query: { query: query.trim() || undefined, sort, limit: 40 } });
  const page = sc.objOf(raw, ["data"]);
  return sc.listOf(page, ["items", "data"]).map((o) => ({
    id: sc.str(o, "id"),
    name: sc.str(o, "name"),
    description: sc.str(o, "description"),
    icon: guildMediaUrl(sc.str(o, "icon_url")),
    banner: guildMediaUrl(sc.str(o, "banner_url")),
    members: num(o.member_count),
    servers: num(o.server_count),
    builds: num(o.build_count),
    tags: strs(o.tags),
    featured: o.is_featured === true,
    shareUrl: sc.str(o, "share_url"),
  }));
}

/* -------------------------------------------------------------------- forms */

const toField = (o: Row): FormField => ({
  id: sc.str(o, "id"),
  label: sc.str(o, "label"),
  type: (["text", "textarea", "select", "checkbox", "number"].includes(sc.str(o, "type")) ? sc.str(o, "type") : "text") as FormField["type"],
  required: o.required === true,
  options: Array.isArray(o.options) ? o.options.map(String) : undefined,
});

const toForm = (o: Row, guildId: string): GuildForm => ({
  id: sc.str(o, "id"),
  guildId,
  title: sc.str(o, "title"),
  description: sc.str(o, "description"),
  fields: (Array.isArray(o.fields) ? (o.fields as Row[]) : []).map(toField).filter((f) => f.id && f.label),
  open: o.is_open !== false,
  submissions: num(o.submission_count),
  mine: sc.str(o, "my_submission_id") || undefined,
  at: sc.when(o, "created_at"),
});

export async function loadForms(guildId: string) {
  if (!native) return;
  const raw = await sc.send("guilds", "list_guild_forms", { guild_id: guildId }).catch(() => null);
  patchMap("forms", guildId, sc.listOf(raw).map((o) => toForm(o, guildId)).filter((f) => f.id));
}

/** One form, fresh (fields may have changed since the list loaded). */
export async function getForm(form: GuildForm): Promise<GuildForm> {
  if (!native) return form;
  const raw = await sc.send("guilds", "get_guild_form", { guild_id: form.guildId, form_id: form.id }).catch(() => null);
  return raw ? toForm(sc.objOf(raw, ["data"]), form.guildId) : form;
}

export async function submitForm(form: GuildForm, answers: Record<string, unknown>) {
  const mark = (id: string) => patchMap("forms", form.guildId, (useManage.getState().forms[form.guildId] ?? []).map((f) => (f.id === form.id ? { ...f, mine: id, submissions: f.mine ? f.submissions : f.submissions + 1 } : f)));
  const raw = await run("Couldn't send your answers", () => sc.mutate<Row>("guilds", "submit_guild_form_answers", { guild_id: form.guildId, form_id: form.id, answers }), form.mine ? "Answers updated" : "Sent to the guild");
  if (raw) mark(sc.str(sc.objOf(raw, ["data"]), "id") || "sent");
  return !!raw;
}

export async function loadSubmissions(form: GuildForm): Promise<FormSubmission[]> {
  const raw = await sc.send("guilds", "list_form_submissions_(editors)", { guild_id: form.guildId, form_id: form.id });
  return sc.listOf(raw).map((o) => ({ id: sc.str(o, "id"), userId: sc.str(o, "user_id"), name: sc.str(o, "username") || "Member", answers: sc.objOf(o.answers ?? {}, []), at: sc.when(o, "updated_at", "created_at") }));
}

export async function saveForm(guildId: string, f: { id?: string; title: string; description: string; fields: FormField[]; open: boolean }) {
  const body: Row = { guild_id: guildId, title: f.title.trim(), description: f.description.trim() || undefined, fields: f.fields.map((x) => ({ ...x, options: x.type === "select" ? x.options ?? [] : undefined })), is_open: f.open };
  const ok = await run(f.id ? "Couldn't save the form" : "Couldn't create the form", () => (f.id ? sc.mutate("guilds", "update_guild_form", { ...body, form_id: f.id }, "PATCH") : sc.mutate("guilds", "create_guild_form", body)), f.id ? "Form saved" : "Form published");
  if (ok) await loadForms(guildId);
  return !!ok;
}

/* ------------------------------------------------------------------ hotfixes */

const toHotfix = (o: Row, guildId: string): Hotfix => ({
  id: sc.str(o, "id"),
  guildId,
  title: sc.str(o, "title"),
  body: sc.str(o, "body"),
  severity: (["info", "fix", "critical"].includes(sc.str(o, "severity")) ? sc.str(o, "severity") : "info") as Hotfix["severity"],
  channel: (["update", "hotfix", "announcement"].includes(sc.str(o, "channel")) ? sc.str(o, "channel") : "hotfix") as Hotfix["channel"],
  versionMin: sc.str(o, "version_min") || undefined,
  versionMax: sc.str(o, "version_max") || undefined,
  published: o.is_published !== false,
  at: sc.when(o, "published_at", "created_at"),
});

/**
 * The list route's manifest id contains a slash (`list_guild_hotfixes_/_hot_updates`).
 * `sidecar.send` encodes it and the helper's `/send/{module}/{command:path}` route
 * (MX04) accepts it. An older helper answers 404: the list then shows what was
 * published from this app.
 */
export async function loadHotfixes(guildId: string) {
  if (!native) return;
  const raw = await sc.send("guilds", "list_guild_hotfixes_/_hot_updates", { guild_id: guildId, limit: 30 }).catch(() => null);
  if (!raw) return;
  patchMap("hotfixes", guildId, sc.listOf(raw).map((o) => toHotfix(o, guildId)).filter((h) => h.id));
}

export async function saveHotfix(guildId: string, h: { id?: string; title: string; body: string; severity: Hotfix["severity"]; channel: Hotfix["channel"]; versionMin?: string; versionMax?: string; published: boolean }) {
  const body: Row = { guild_id: guildId, title: h.title.trim(), body: h.body.trim(), body_format: "markdown", severity: h.severity, channel: h.channel, version_min: h.versionMin?.trim() || undefined, version_max: h.versionMax?.trim() || undefined, is_published: h.published };
  const put = (rec: Hotfix) => {
    const list = useManage.getState().hotfixes[guildId] ?? [];
    patchMap("hotfixes", guildId, list.some((x) => x.id === rec.id) ? list.map((x) => (x.id === rec.id ? rec : x)) : [rec, ...list]);
  };
  const raw = await run(h.id ? "Couldn't update the hotfix" : "Couldn't publish the hotfix", () => (h.id ? sc.mutate<Row>("guilds", "update_guild_hotfix", { ...body, update_id: h.id }, "PATCH") : sc.mutate<Row>("guilds", "publish_guild_hotfix", body)), h.id ? "Hotfix updated" : "Hotfix published");
  if (raw) put(toHotfix(sc.objOf(raw, ["data"]), guildId));
  return !!raw;
}

/* --------------------------------------------------------------- member stats */

const toStats = (o: Row): MemberStats => ({
  userId: sc.str(o, "user_id"),
  name: sc.str(o, "nickname", "handle_name", "username") || "Member",
  avatar: sc.str(o, "user_id") ? sc.avatarUrl(sc.str(o, "user_id")) : undefined,
  kills: num(o.kills),
  deaths: num(o.deaths),
  kd: num(o.kd_ratio),
  playtimeMin: num(o.playtime_minutes),
  advancements: num(o.advancements),
  blocksBroken: num(o.blocks_broken),
  blocksPlaced: num(o.blocks_placed),
  mobsKilled: num(o.mobs_killed),
  messages: num(o.messages_sent),
  reputation: num(o.reputation_score),
  xp: num(o.xp_total),
  distance: num(o.distance_traveled),
  level: num(o.level_ingame) || 1,
  lastActive: sc.str(o, "last_active") ? Date.parse(sc.str(o, "last_active")) : undefined,
});

/** Everyone's guild stats (for the member list and the member sheet). */
export async function loadStats(guildId: string) {
  const raw = await sc.send("guilds", "list_guild_member_stats", { guild_id: guildId, limit: 200 }).catch(() => null);
  if (raw) patchMap("stats", guildId, sc.listOf(raw).map(toStats).filter((s) => s.userId));
}

/** One member's stats, fresh. */
export async function memberStats(guildId: string, userId: string): Promise<MemberStats | null> {
  const raw = await sc.send("guilds", "get_one_member's_guild_stats", { guild_id: guildId, target_user_id: userId }).catch(() => null);
  if (!raw) return null;
  const s = toStats(sc.objOf(raw, ["data"]));
  patchMap("stats", guildId, [...(useManage.getState().stats[guildId] ?? []).filter((x) => x.userId !== s.userId), s]);
  return s;
}

/* --------------------------------------------------------------- server join */

/**
 * Mods the installed build ships, as the server's requirements check wants them: project, version and,
 * for files installed from the guild release (verified on download), their hashes. The server compares
 * only what both sides must share.
 */
function installedMods(server: Server): Row[] {
  const out = new Map<string, Row>();
  const release = useGuilds.getState().releases.find((r) => r.id === server.releaseId);
  const build = useApp.getState().builds.find((b) => b.id === server.buildId);
  if (release && build && (!build.releaseVersion || build.releaseVersion === release.version)) {
    for (const c of release.content ?? []) {
      // Not installed on this PC when the client doesn't run it.
      if (c.kind !== "mod" || effectiveSides(c).client === "unsupported" || !(c.slug || c.projectId)) continue;
      out.set((c.projectId || c.slug)!.toLowerCase(), { slug: c.slug || c.projectId, project_id: c.projectId, name: c.name, version: c.version ?? "", sha512: c.sha512, sha256: c.sha256 });
    }
  }
  for (const c of useApp.getState().content) {
    if (c.buildId !== server.buildId || c.kind !== "mod" || !c.enabled) continue;
    const key = (c.projectId || c.name).toLowerCase();
    // Same version as the release entry: keep its hashes. A different one replaces it.
    if (out.get(key)?.version !== c.version) out.set(key, { slug: c.projectId || c.name, project_id: c.projectId, name: c.name, version: c.version });
  }
  return [...out.values()];
}

/** client_build only when the server is tied to the guild release we have (the server matches version or name). */
function clientBuild(server: Server, release?: GuildRelease): string | undefined {
  const build = useApp.getState().builds.find((b) => b.id === server.buildId);
  if (!build || !release) return undefined;
  return build.releaseVersion || release.version;
}

const toCheck = (raw: unknown): JoinCheck => {
  const d = sc.objOf(raw, ["data"]);
  const c = d.connect && typeof d.connect === "object" ? (d.connect as Row) : null;
  // Older servers send {slug, version}; current ones add name, expected and found.
  const slugs = (v: unknown) =>
    Array.isArray(v)
      ? (v as Row[])
          .map((m) => {
            const name = sc.str(m, "name", "slug");
            const [want, got] = [sc.str(m, "expected") || sc.str(m, "version"), sc.str(m, "found")];
            return got ? `${name} (server has ${want}, you have ${got})` : name + (want ? ` ${want}` : "");
          })
          .filter(Boolean)
      : [];
  return {
    canJoin: d.can_join === true,
    requiredBuild: sc.str(d, "required_build"),
    message: sc.str(d, "message"),
    missing: slugs(d.missing_mods),
    mismatched: slugs(d.mismatched_mods),
    connect: c && sc.str(c, "address") ? { address: sc.str(c, "address"), port: num(c.port) || 25565, name: sc.str(c, "name") } : undefined,
  };
};

/**
 * What it takes to join a guild server, from the server: GET when you don't
 * have the build (lists everything it needs), POST with your build's mods
 * when you do (says what's missing or mismatched).
 */
export async function checkServer(server: Server): Promise<JoinCheck | null> {
  if (server.scope !== "guild" || !server.guildId) return null;
  const release = useGuilds.getState().releases.find((r) => r.id === server.releaseId);
  const sid = server.id.replace(/^guild:/, "");
  const have = !!useApp.getState().builds.find((b) => b.id === server.buildId);
  try {
    const raw = have
      ? await sc.mutate("guilds", "validate_client_against_server_requirements", { guild_id: server.guildId, server_id: sid, client_build: clientBuild(server, release), installed_mods: installedMods(server) })
      : await sc.send("guilds", "check_server_join_requirements", { guild_id: server.guildId, server_id: sid });
    const check = toCheck(raw);
    useManage.setState((s) => ({ checks: { ...s.checks, [server.id]: check } }));
    return check;
  } catch {
    return null;
  }
}

export type JoinResult = { ok: true; address: string } | { ok: false; message: string; offline?: boolean };

/**
 * Ask the guild server to let us in: requirements check plus the connect
 * payload, whose address already prefers the CultAgent tunnel when the
 * server has one. Desktop only.
 */
export async function joinGuildServer(server: Server): Promise<JoinResult> {
  const sid = server.id.replace(/^guild:/, "");
  const release = useGuilds.getState().releases.find((r) => r.id === server.releaseId);
  try {
    const raw = await sc.mutate("guilds", "join_guild_game_server_(requirements_check_+_connect_payload)", { guild_id: server.guildId, server_id: sid, client_build: clientBuild(server, release), installed_mods: installedMods(server) });
    const check = toCheck(raw);
    useManage.setState((s) => ({ checks: { ...s.checks, [server.id]: check } }));
    if (!check.canJoin || !check.connect) return { ok: false, message: check.message || "Requirements not met." };
    const { address, port } = check.connect;
    if (isPlaceholder(address)) return { ok: false, message: "Its CultAgent node hasn't reported an address yet. Try again once the server is running." };
    return { ok: true, address: address.includes(":") || port === 25565 ? address : `${address}:${port}` };
  } catch (e) {
    if (e instanceof sc.SidecarError && (e.status === 0 || sc.isRemoteDown(e))) return { ok: false, message: errMsg(e), offline: true };
    return { ok: false, message: errMsg(e) };
  }
}
