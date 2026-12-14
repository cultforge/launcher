/**
 * Online / offline play profiles: which one a launch uses, and the options
 * it ends up writing. Layers, lowest first:
 *   global defaults → profile → lite mode → guild recommended (online) → server override → this build's overrides,
 * or, when a build ignores profiles, only global defaults → this build's overrides;
 * then caps (a server's or the profile's render distance cap) last.
 * Pure: imported by node tests (scripts/options.test.mjs).
 */
import { cleanValues, LITE_RENDER_CAP, LITE_VALUES, type GameValues } from "./gameOptions.ts";

export type LaunchContext = "offline" | "singleplayer" | "guild" | "server";
export type ProfileId = "offline" | "online";
export type PackPolicy = "accept" | "ask" | "decline";

export const CONTEXT_LABEL: Record<LaunchContext, string> = {
  offline: "Offline",
  singleplayer: "Singleplayer",
  guild: "Guild server",
  server: "Server",
};

export interface KeyProfile {
  id: string;
  name: string;
  /** `key_key.attack` → `key.mouse.left` (options.txt format). */
  binds: Record<string, string>;
}

export interface PlayProfile {
  /** Off: the profile adds nothing (defaults and build overrides still apply). */
  enabled: boolean;
  values: GameValues;
  /** Key bind profile id to apply, or "" for none. */
  keyProfile: string;
  /** Highest render distance (0 = no cap). */
  renderCap: number;
  /* offline only */
  backupBeforePlay: boolean;
  /** Open the most recently played world straight away (1.20+ Quick Play). */
  openLastWorld: boolean;
  /* online only */
  lite: boolean;
  resourcePacks: PackPolicy;
  /** Connect to this server when Play is pressed without one ("" = off). */
  autoConnect: string;
  /** Use options a guild server recommends, when it publishes some. */
  syncGuild: boolean;
}

export interface ServerOverride {
  renderCap: number;
  resourcePacks: PackPolicy | "default";
  /** chatVisibility for this server, or "default". */
  chat: "default" | "0" | "1" | "2";
  lite: "default" | "on" | "off";
}

export interface InstanceOverrides {
  values: GameValues;
  /** "" = use the profile's. */
  keyProfile: string;
  javaPath: string;
  /** Don't apply profiles or defaults to this build at all. */
  ignoreProfiles: boolean;
}

export interface GameModel {
  /** Global defaults for every build. */
  defaults: GameValues;
  offline: PlayProfile;
  online: PlayProfile;
  /** Keyed by normalised server address (see serverKey). */
  servers: Record<string, ServerOverride>;
  keyProfiles: KeyProfile[];
}

export const DEFAULT_PROFILE: PlayProfile = {
  enabled: true,
  values: {},
  keyProfile: "",
  renderCap: 0,
  backupBeforePlay: false,
  openLastWorld: false,
  lite: false,
  resourcePacks: "ask",
  autoConnect: "",
  syncGuild: true,
};

export const DEFAULT_SERVER: ServerOverride = { renderCap: 0, resourcePacks: "default", chat: "default", lite: "default" };
export const DEFAULT_INSTANCE: InstanceOverrides = { values: {}, keyProfile: "", javaPath: "", ignoreProfiles: false };

export const DEFAULT_GAME: GameModel = {
  defaults: {},
  offline: { ...DEFAULT_PROFILE, values: { renderDistance: "16" } },
  online: { ...DEFAULT_PROFILE, values: { renderDistance: "10" } },
  servers: {},
  keyProfiles: [],
};

/** "Play.Example.com:25565" → "play.example.com". */
export function serverKey(address: string): string {
  const a = address.trim().toLowerCase();
  return a.endsWith(":25565") ? a.slice(0, -6) : a;
}

export function pickContext(o: { address?: string | null; isGuildServer?: boolean; signedIn: boolean; online: boolean }): LaunchContext {
  if (o.address && o.address.trim()) return o.isGuildServer ? "guild" : "server";
  return o.signedIn && o.online ? "singleplayer" : "offline";
}

export const profileFor = (c: LaunchContext): ProfileId => (c === "offline" || c === "singleplayer" ? "offline" : "online");

export interface ResolvedLaunch {
  context: LaunchContext;
  profile: ProfileId | null;
  values: GameValues;
  caps: Record<string, number>;
  /** Which layer set which keys, lowest first (for the pre-launch notice). */
  layers: { label: string; keys: string[] }[];
  keyProfile: KeyProfile | null;
  resourcePacks: PackPolicy | null;
  backupBeforePlay: boolean;
  openLastWorld: boolean;
  lite: boolean;
}

export function resolveLaunch(
  game: GameModel,
  context: LaunchContext,
  address: string | null,
  inst: InstanceOverrides | null,
  guildRecommended: GameValues | null = null,
): ResolvedLaunch {
  const id = profileFor(context);
  const p = game[id];
  const values: GameValues = {};
  const layers: ResolvedLaunch["layers"] = [];
  const add = (label: string, v: GameValues) => {
    const keys = Object.keys(v);
    if (!keys.length) return;
    Object.assign(values, v);
    layers.push({ label, keys });
  };
  if (inst?.ignoreProfiles) {
    add("Defaults", game.defaults);
    add("This build", inst.values);
    return { context, profile: null, values, caps: {}, layers, keyProfile: pickKeys(game, inst.keyProfile), resourcePacks: null, backupBeforePlay: false, openLastWorld: false, lite: false };
  }
  add("Defaults", game.defaults);
  const server = address && id === "online" ? game.servers[serverKey(address)] : undefined;
  const on = p.enabled;
  if (on) add(id === "offline" ? "Offline profile" : "Online profile", p.values);
  const lite = on && id === "online" && (server?.lite === "on" || (server?.lite !== "off" && p.lite));
  if (lite) add("Lite mode", LITE_VALUES);
  // The guild build's own recommendations (config/cultforge-recommended.txt), for playing online.
  if (on && id === "online" && p.syncGuild && guildRecommended) add("Guild recommended", cleanValues(guildRecommended));
  if (server && server.chat !== "default") add("This server", { chatVisibility: server.chat });
  if (inst) add("This build", inst.values);

  const caps: Record<string, number> = {};
  const cap = Math.min(...[on ? p.renderCap : 0, server?.renderCap ?? 0, lite ? LITE_RENDER_CAP : 0].filter((n) => n > 0));
  if (Number.isFinite(cap)) caps.renderDistance = cap;

  const packs = id === "online" ? (server && server.resourcePacks !== "default" ? server.resourcePacks : on ? p.resourcePacks : null) : null;
  return {
    context,
    profile: on ? id : null,
    values,
    caps,
    layers,
    keyProfile: pickKeys(game, inst?.keyProfile || (on ? p.keyProfile : "")),
    resourcePacks: packs,
    backupBeforePlay: on && id === "offline" && p.backupBeforePlay,
    openLastWorld: on && id === "offline" && p.openLastWorld,
    lite,
  };
}

const pickKeys = (game: GameModel, id: string) => (id ? (game.keyProfiles.find((k) => k.id === id) ?? null) : null);

/** Values to merge into options.txt: options plus the key bind profile. */
export function launchValues(r: ResolvedLaunch): GameValues {
  return { ...r.values, ...(r.keyProfile?.binds ?? {}) };
}
