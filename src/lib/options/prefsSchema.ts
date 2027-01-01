/**
 * The launcher settings model: one typed Prefs object, its defaults, a
 * definition per option (label, group, control, range) used for rendering,
 * search and validation, and the migration from the 3.0 shape.
 * `sanitizePrefs` clamps numbers, refuses unknown choices and drops unknown
 * keys, so imports and old storage can't put bad values in.
 * Pure: imported by node tests (scripts/options.test.mjs).
 */
import { cleanValues } from "./gameOptions.ts";
import { DEFAULT_GAME, DEFAULT_SERVER, type GameModel, type InstanceOverrides, type KeyProfile, type PlayProfile, type ServerOverride } from "./profiles.ts";

export type Accent = "ember" | "volt" | "ion" | "bloom" | "aurum" | "custom";
export type StartPage = "home" | "play" | "store" | "cultstore" | "studio" | "guilds" | "servers" | "friends" | "last";

export interface Prefs {
  /* appearance */
  theme: "dark" | "light" | "system";
  surface: "oled" | "dim";
  accent: Accent;
  accentCustom: string;
  density: "compact" | "comfortable" | "spacious";
  uiScale: number;
  textScale: number;
  motion: "full" | "reduced" | "system";
  background: "none" | "aurora" | "grid" | "image";
  backgroundImage: string;
  backgroundBlur: number;
  backgroundDim: number;
  railSide: "left" | "right";
  railAlign: "center" | "top";
  startPage: StartPage;
  splash: boolean;
  tray: boolean;
  /* behaviour */
  startOnBoot: boolean;
  startMinimized: boolean;
  closeToTray: boolean;
  afterLaunch: "hide" | "minimize" | "keep";
  restoreAfterExit: boolean;
  confirmQuit: boolean;
  autoUpdate: boolean;
  /* downloads and storage */
  concurrentDownloads: number;
  bandwidthKBps: number;
  guildCheckMinutes: number;
  verifyBeforeLaunch: boolean;
  logRetentionDays: number;
  autoCleanLogs: boolean;
  weeklyBackups: boolean;
  /* notifications */
  notifyFriends: boolean;
  notifyMessages: boolean;
  notifyGuild: boolean;
  notifyServers: boolean;
  notifyUpdates: boolean;
  notifyDownloads: boolean;
  osNotifications: boolean;
  quietHours: boolean;
  quietStart: number;
  quietEnd: number;
  sounds: boolean;
  soundVolume: number;
  /* privacy */
  shareActivity: boolean;
  dmFrom: "everyone" | "friends";
  messagePreviews: boolean;
  /* accessibility */
  highContrast: boolean;
  largeText: boolean;
  focusRings: "keyboard" | "always";
  soundCaptions: boolean;
  reduceTransparency: boolean;
  /* game (global) */
  defaultMemoryMB: number;
  autoJava: boolean;
  javaPath: string;
  defaultJvmArgs: string;
  wrapper: string;
  defaultResolution: string;
  defaultFullscreen: boolean;
  crashOpenLog: boolean;
  crashSafeMode: boolean;
  screenshotNotice: boolean;
  /* advanced */
  consoleLevel: "all" | "warn";
  /* account extras */
  tenorKey: string;
  discordSource: string;
  /* game profiles */
  game: GameModel;
}

export const DEFAULT_PREFS: Prefs = {
  theme: "dark",
  surface: "oled",
  accent: "ember",
  accentCustom: "#7c5cff",
  density: "comfortable",
  uiScale: 100,
  textScale: 100,
  motion: "full",
  background: "none",
  backgroundImage: "",
  backgroundBlur: 12,
  backgroundDim: 60,
  railSide: "left",
  railAlign: "center",
  startPage: "home",
  splash: true,
  tray: true,
  startOnBoot: false,
  startMinimized: true,
  closeToTray: false,
  afterLaunch: "hide",
  restoreAfterExit: true,
  confirmQuit: true,
  autoUpdate: true,
  concurrentDownloads: 6,
  bandwidthKBps: 0,
  guildCheckMinutes: 10,
  verifyBeforeLaunch: true,
  logRetentionDays: 30,
  autoCleanLogs: false,
  weeklyBackups: false,
  notifyFriends: true,
  notifyMessages: true,
  notifyGuild: true,
  notifyServers: true,
  notifyUpdates: true,
  notifyDownloads: true,
  osNotifications: false,
  quietHours: false,
  quietStart: 23,
  quietEnd: 8,
  sounds: true,
  soundVolume: 50,
  shareActivity: true,
  dmFrom: "everyone",
  messagePreviews: true,
  highContrast: false,
  largeText: false,
  focusRings: "keyboard",
  soundCaptions: false,
  reduceTransparency: false,
  defaultMemoryMB: 6144,
  autoJava: true,
  javaPath: "",
  defaultJvmArgs: "-XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20",
  wrapper: "",
  defaultResolution: "1920x1080",
  defaultFullscreen: false,
  crashOpenLog: true,
  crashSafeMode: true,
  screenshotNotice: true,
  consoleLevel: "all",
  tenorKey: "",
  discordSource: "",
  game: DEFAULT_GAME,
};

/* -------------------------------------------------------------- definitions */

export type GroupId = "appearance" | "behaviour" | "downloads" | "notifications" | "privacy" | "accessibility" | "game" | "profiles" | "advanced";

export type Control =
  | { kind: "toggle" }
  | { kind: "choice"; options: { value: string | number; label: string }[] }
  | { kind: "range"; min: number; max: number; step: number; format?: (n: number) => string }
  | { kind: "text"; max: number; placeholder?: string }
  /** Drawn by the page itself (colour swatches, image, folders…); still searchable. */
  | { kind: "custom" };

export interface PrefDef {
  key: keyof Prefs;
  group: GroupId;
  label: string;
  hint?: string;
  keywords?: string;
  control: Control;
  /** Only does something in the desktop app. */
  desktop?: boolean;
  /** Hidden from the generic list (shown elsewhere), still validated. */
  hidden?: boolean;
}

const toggle = { kind: "toggle" } as const;
const custom = { kind: "custom" } as const;
const choice = (...o: [string | number, string][]) => ({ kind: "choice" as const, options: o.map(([value, label]) => ({ value, label })) });
const range = (min: number, max: number, step: number, format?: (n: number) => string) => ({ kind: "range" as const, min, max, step, format });
const pct = (n: number) => `${n}%`;
const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

export const PREF_DEFS: PrefDef[] = [
  /* appearance */
  { key: "theme", group: "appearance", label: "Theme", hint: "System follows your OS light or dark setting.", keywords: "dark light mode colour scheme", control: choice(["dark", "Dark"], ["light", "Light"], ["system", "System"]) },
  { key: "surface", group: "appearance", label: "Dark surfaces", hint: "Pure black turns pixels fully off on OLED displays.", keywords: "oled black dim", control: custom },
  { key: "accent", group: "appearance", label: "Accent colour", hint: "Used for Play, progress and anything you can act on.", keywords: "color highlight", control: custom },
  { key: "accentCustom", group: "appearance", label: "Custom accent", control: custom, hidden: true },
  { key: "density", group: "appearance", label: "Density", hint: "Spacing between and inside everything.", keywords: "compact spacing padding", control: choice(["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]) },
  { key: "uiScale", group: "appearance", label: "Interface scale", hint: "Zooms the whole launcher.", keywords: "zoom size dpi", control: range(80, 130, 5, pct) },
  { key: "textScale", group: "appearance", label: "Text size", hint: "Only text grows; layout stays put.", keywords: "font", control: choice([90, "Small"], [100, "Normal"], [110, "Large"], [120, "Larger"]) },
  { key: "motion", group: "appearance", label: "Motion", hint: "Reduced keeps fades and drops slides, springs and parallax. System follows your OS setting.", keywords: "animation reduce", control: choice(["full", "Full"], ["reduced", "Reduced"], ["system", "System"]) },
  { key: "background", group: "appearance", label: "Background", hint: "Behind every page.", keywords: "wallpaper image picture", control: custom },
  { key: "backgroundImage", group: "appearance", label: "Background image", control: custom, hidden: true },
  { key: "backgroundBlur", group: "appearance", label: "Background blur", keywords: "wallpaper", control: range(0, 40, 2, (n) => `${n}px`) },
  { key: "backgroundDim", group: "appearance", label: "Background dim", keywords: "wallpaper darken", control: range(0, 90, 5, pct) },
  { key: "railSide", group: "appearance", label: "Sidebar side", keywords: "rail navigation layout left right", control: choice(["left", "Left"], ["right", "Right"]) },
  { key: "railAlign", group: "appearance", label: "Sidebar icons", keywords: "rail navigation layout", control: choice(["center", "Centred"], ["top", "At the top"]) },
  { key: "startPage", group: "appearance", label: "Start page", hint: "Where CultForge opens.", keywords: "home landing", control: choice(["home", "Home"], ["play", "Play"], ["store", "Store"], ["cultstore", "CultStore"], ["studio", "Creator Studio"], ["guilds", "Guilds"], ["servers", "Servers"], ["friends", "Friends"], ["last", "Last visited"]) },
  { key: "splash", group: "appearance", label: "Splash screen", hint: "The CultForge intro while the launcher starts its services.", control: toggle },
  { key: "tray", group: "appearance", label: "Status tray", hint: "The small bar at the bottom right: connection, downloads, friends, Discord, memory.", control: toggle },

  /* behaviour */
  { key: "startOnBoot", group: "behaviour", label: "Start with the system", hint: "Opens CultForge when you sign in to your computer.", keywords: "autostart boot login windows", control: toggle, desktop: true },
  { key: "startMinimized", group: "behaviour", label: "Start hidden in the tray", hint: "When CultForge starts with the system.", keywords: "minimised minimized autostart", control: toggle, desktop: true },
  { key: "closeToTray", group: "behaviour", label: "Close button hides to the tray", hint: "Quit from the tray icon instead.", keywords: "minimise exit", control: toggle, desktop: true },
  { key: "afterLaunch", group: "behaviour", label: "When the game starts", hint: "Default for new builds; each build can change it.", keywords: "launch hide minimize", control: choice(["hide", "Hide to tray"], ["minimize", "Minimize"], ["keep", "Stay open"]) },
  { key: "restoreAfterExit", group: "behaviour", label: "Come back when the game closes", hint: "Show the launcher again after you quit Minecraft.", keywords: "restore exit", control: toggle, desktop: true },
  { key: "confirmQuit", group: "behaviour", label: "Ask before quitting while playing", hint: "Quitting CultForge also closes Minecraft.", keywords: "confirm dialog exit", control: toggle, desktop: true },
  { key: "autoUpdate", group: "behaviour", label: "Check for updates", hint: "On start and every few hours. A new version shows one toast; installing is up to you.", keywords: "update release", control: toggle, desktop: true },

  /* downloads */
  { key: "concurrentDownloads", group: "downloads", label: "Parallel downloads", hint: "Files fetched at once for guild builds and game assets.", keywords: "concurrent speed threads", control: range(1, 16, 1), desktop: true },
  { key: "bandwidthKBps", group: "downloads", label: "Bandwidth limit", hint: "Shared by every download.", keywords: "speed throttle cap", control: choice([0, "No limit"], [1024, "1 MB/s"], [2560, "2.5 MB/s"], [5120, "5 MB/s"], [10240, "10 MB/s"], [25600, "25 MB/s"]), desktop: true },
  { key: "guildCheckMinutes", group: "downloads", label: "Check guild builds for changes", hint: "Looks for missing or changed files in the background.", keywords: "verify sync", control: choice([0, "Off"], [5, "Every 5 min"], [10, "Every 10 min"], [30, "Every 30 min"], [60, "Hourly"]), desktop: true },
  { key: "verifyBeforeLaunch", group: "downloads", label: "Verify guild builds before playing", hint: "Checks every file against the guild's list and offers a repair.", keywords: "files hash check", control: toggle, desktop: true },
  { key: "autoCleanLogs", group: "downloads", label: "Clean old game logs on start", keywords: "cleanup storage", control: toggle, desktop: true },
  { key: "logRetentionDays", group: "downloads", label: "Keep game logs for", keywords: "cleanup storage", control: choice([7, "7 days"], [14, "14 days"], [30, "30 days"], [90, "90 days"]), desktop: true },
  { key: "weeklyBackups", group: "downloads", label: "Weekly world backups", hint: "Backs up worlds of builds played in the last week; keeps the last 5.", keywords: "backup saves", control: toggle, desktop: true },

  /* notifications */
  { key: "notifyFriends", group: "notifications", label: "Friends", hint: "Friend requests and friends coming online.", control: toggle },
  { key: "notifyMessages", group: "notifications", label: "Direct messages", control: toggle },
  { key: "notifyGuild", group: "notifications", label: "Guild news and events", control: toggle },
  { key: "notifyServers", group: "notifications", label: "Servers coming online", hint: "Your favourite and guild servers.", control: toggle },
  { key: "notifyUpdates", group: "notifications", label: "Updates", hint: "New CultForge releases and guild build updates.", control: toggle },
  { key: "notifyDownloads", group: "notifications", label: "Downloads finished", control: toggle },
  { key: "osNotifications", group: "notifications", label: "System notifications", hint: "Also show them while CultForge is hidden or in the background.", keywords: "windows toast desktop", control: toggle, desktop: true },
  { key: "quietHours", group: "notifications", label: "Quiet hours", hint: "No pop-ups or sounds; everything still lands in the inbox.", keywords: "do not disturb dnd", control: toggle },
  { key: "quietStart", group: "notifications", label: "Quiet from", control: range(0, 23, 1, hour) },
  { key: "quietEnd", group: "notifications", label: "Quiet until", control: range(0, 23, 1, hour) },
  { key: "sounds", group: "notifications", label: "Sounds", hint: "A short chime for each notification.", keywords: "audio chime", control: toggle },
  { key: "soundVolume", group: "notifications", label: "Volume", keywords: "sound audio", control: range(0, 100, 5, pct) },

  /* privacy */
  { key: "shareActivity", group: "privacy", label: "Share what you're playing", hint: "Shows your build on the LAN lobby to launchers on your network. Sharing goes both ways: with it off, your Space hides what guildmates are doing too.", keywords: "activity status presence", control: toggle },
  { key: "dmFrom", group: "privacy", label: "Show messages from", hint: "Messages from others are hidden on this PC (they can still send them).", keywords: "dm direct who", control: choice(["everyone", "Everyone"], ["friends", "Friends only"]) },
  { key: "messagePreviews", group: "privacy", label: "Message previews", hint: "Show the text of messages in notifications.", keywords: "dm notification", control: toggle },

  /* accessibility */
  { key: "highContrast", group: "accessibility", label: "High contrast", hint: "Brighter text and stronger borders.", control: toggle },
  { key: "largeText", group: "accessibility", label: "Larger text", hint: "At least 120% text, whatever the text size above.", keywords: "font zoom", control: toggle },
  { key: "focusRings", group: "accessibility", label: "Focus rings", hint: "Always draws the outline on the focused control, also for mouse clicks.", keywords: "keyboard outline", control: choice(["keyboard", "Keyboard only"], ["always", "Always"]) },
  { key: "soundCaptions", group: "accessibility", label: "Captions for sounds", hint: "Writes what each notification sound means on screen.", keywords: "deaf hearing subtitles", control: toggle },
  { key: "reduceTransparency", group: "accessibility", label: "Reduce transparency", hint: "Solid panels instead of frosted glass.", keywords: "blur glass", control: toggle },

  /* game */
  { key: "defaultMemoryMB", group: "game", label: "Memory for new builds", keywords: "ram xmx", control: custom },
  { key: "autoJava", group: "game", label: "Download Java when a build needs it", hint: "Off: use what's installed or the path below.", keywords: "temurin runtime", control: toggle, desktop: true },
  { key: "javaPath", group: "game", label: "Custom Java", hint: "Full path to java or javaw. Builds can set their own.", keywords: "runtime jdk jre path", control: custom, desktop: true },
  { key: "defaultJvmArgs", group: "game", label: "JVM arguments for new builds", keywords: "flags gc garbage collector aikar", control: custom },
  { key: "wrapper", group: "game", label: "Launch wrapper", hint: "Runs the game through a program, e.g. gamemoderun, prime-run or mangohud. Used when a build has none.", keywords: "gamemode prime mangohud", control: custom, desktop: true },
  { key: "defaultResolution", group: "game", label: "Window size for new builds", keywords: "resolution", control: custom },
  { key: "defaultFullscreen", group: "game", label: "Fullscreen for new builds", control: toggle },
  { key: "crashOpenLog", group: "game", label: "Open the log after a crash", keywords: "crash error", control: toggle },
  { key: "crashSafeMode", group: "game", label: "Offer a safe-mode relaunch after a crash", hint: "Starts once without your JVM arguments, wrapper and CPU pinning.", keywords: "crash recovery", control: toggle },
  { key: "screenshotNotice", group: "game", label: "Show new screenshots after playing", keywords: "screenshot gallery", control: toggle, desktop: true },

  /* advanced */
  { key: "consoleLevel", group: "advanced", label: "Game console shows", hint: "What the session log shows first.", keywords: "logs level", control: choice(["all", "Everything"], ["warn", "Warnings and errors"]) },

  { key: "tenorKey", group: "advanced", label: "Tenor key", control: custom, hidden: true },
  { key: "discordSource", group: "advanced", label: "Discord server", control: custom, hidden: true },
  { key: "game", group: "profiles", label: "Game profiles", control: custom, hidden: true },
];

export const DEF = new Map(PREF_DEFS.map((d) => [d.key, d]));

/* --------------------------------------------------------------- validation */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const HEX = /^#[0-9a-f]{6}$/i;
const RES = /^\d{3,5}x\d{3,5}$/;

/** One value: the clamped / accepted value, or the default. */
function cleanOne(key: keyof Prefs, raw: unknown): unknown {
  const def = DEFAULT_PREFS[key];
  const d = DEF.get(key);
  switch (key) {
    case "accent":
      return ["ember", "volt", "ion", "bloom", "aurum", "custom"].includes(raw as string) ? raw : def;
    case "surface":
      return raw === "oled" || raw === "dim" ? raw : def;
    case "background":
      return ["none", "aurora", "grid", "image"].includes(raw as string) ? raw : def;
    case "accentCustom":
      return typeof raw === "string" && HEX.test(raw) ? raw.toLowerCase() : def;
    case "backgroundImage":
      // A downscaled picture as a data URL (~1 MB at most), nothing else.
      return typeof raw === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(raw) && raw.length < 1_500_000 ? raw : "";
    case "defaultMemoryMB":
      return typeof raw === "number" && Number.isFinite(raw) ? Math.min(65536, Math.max(1024, Math.round(raw / 512) * 512)) : def;
    case "defaultResolution":
      return typeof raw === "string" && RES.test(raw) ? raw : def;
    case "javaPath":
    case "wrapper":
    case "defaultJvmArgs":
    case "tenorKey":
    case "discordSource":
      // eslint-disable-next-line no-control-regex
      return typeof raw === "string" && raw.length <= 4096 && !/[\u0000-\u001f]/.test(raw) ? raw : def;
    case "game":
      return cleanGame(raw);
  }
  if (!d) return def;
  const c = d.control;
  if (c.kind === "toggle") return typeof raw === "boolean" ? raw : def;
  if (c.kind === "choice") return c.options.some((o) => o.value === raw) ? raw : def;
  if (c.kind === "range") {
    if (typeof raw !== "number" || !Number.isFinite(raw)) return def;
    const snapped = Math.round((raw - c.min) / c.step) * c.step + c.min;
    return Math.min(c.max, Math.max(c.min, Number(snapped.toFixed(4))));
  }
  return def;
}

export function sanitizePrefs(raw: unknown): Prefs {
  const src = isObj(raw) ? raw : {};
  const out = { ...DEFAULT_PREFS } as Record<keyof Prefs, unknown>;
  for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) {
    if (k in src) out[k] = cleanOne(k, src[k]);
  }
  return out as unknown as Prefs;
}

/** Check one change before it's stored; returns the value to store. */
export function cleanPref<K extends keyof Prefs>(key: K, value: unknown): Prefs[K] {
  return cleanOne(key, value) as Prefs[K];
}

const POLICY = ["accept", "ask", "decline"];

function cleanProfile(raw: unknown, base: PlayProfile): PlayProfile {
  const r = isObj(raw) ? raw : {};
  const bool = (k: keyof PlayProfile) => (typeof r[k] === "boolean" ? (r[k] as boolean) : (base[k] as boolean));
  return {
    enabled: bool("enabled"),
    values: "values" in r ? cleanValues(r.values) : base.values,
    keyProfile: typeof r.keyProfile === "string" ? r.keyProfile.slice(0, 64) : base.keyProfile,
    renderCap: typeof r.renderCap === "number" && Number.isFinite(r.renderCap) ? Math.min(32, Math.max(0, Math.round(r.renderCap))) : base.renderCap,
    backupBeforePlay: bool("backupBeforePlay"),
    openLastWorld: bool("openLastWorld"),
    lite: bool("lite"),
    resourcePacks: POLICY.includes(r.resourcePacks as string) ? (r.resourcePacks as PlayProfile["resourcePacks"]) : base.resourcePacks,
    autoConnect: typeof r.autoConnect === "string" && /^[A-Za-z0-9.-]{0,253}(:\d{1,5})?$/.test(r.autoConnect.trim()) ? r.autoConnect.trim() : base.autoConnect,
    syncGuild: bool("syncGuild"),
  };
}

function cleanServer(raw: unknown): ServerOverride {
  const r = isObj(raw) ? raw : {};
  return {
    renderCap: typeof r.renderCap === "number" && Number.isFinite(r.renderCap) ? Math.min(32, Math.max(0, Math.round(r.renderCap))) : 0,
    resourcePacks: [...POLICY, "default"].includes(r.resourcePacks as string) ? (r.resourcePacks as ServerOverride["resourcePacks"]) : DEFAULT_SERVER.resourcePacks,
    chat: ["default", "0", "1", "2"].includes(r.chat as string) ? (r.chat as ServerOverride["chat"]) : "default",
    lite: ["default", "on", "off"].includes(r.lite as string) ? (r.lite as ServerOverride["lite"]) : "default",
  };
}

export function cleanKeyProfile(raw: unknown): KeyProfile | null {
  if (!isObj(raw) || typeof raw.name !== "string" || !isObj(raw.binds)) return null;
  const binds: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.binds)) {
    if (/^key_[\w.-]{1,120}$/.test(k) && typeof v === "string" && /^[\w.:-]{1,120}$/.test(v)) binds[k] = v;
  }
  const name = raw.name.trim().slice(0, 48);
  if (!name || !Object.keys(binds).length) return null;
  const id = typeof raw.id === "string" && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : `kp-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
  return { id, name, binds };
}

export function cleanGame(raw: unknown): GameModel {
  const r = isObj(raw) ? raw : {};
  const servers: Record<string, ServerOverride> = {};
  if (isObj(r.servers)) for (const [k, v] of Object.entries(r.servers).slice(0, 200)) if (/^[a-z0-9.:-]{1,260}$/.test(k)) servers[k] = cleanServer(v);
  const keyProfiles = (Array.isArray(r.keyProfiles) ? r.keyProfiles : [])
    .slice(0, 50)
    .map(cleanKeyProfile)
    .filter((k): k is KeyProfile => !!k)
    .filter((k, i, a) => a.findIndex((x) => x.id === k.id) === i);
  return {
    defaults: "defaults" in r ? cleanValues(r.defaults) : DEFAULT_GAME.defaults,
    offline: cleanProfile(r.offline, DEFAULT_GAME.offline),
    online: cleanProfile(r.online, DEFAULT_GAME.online),
    servers,
    keyProfiles,
  };
}

/** A build's overrides as stored in its config.json (`overrides`). */
export function cleanInstance(raw: unknown): InstanceOverrides {
  const r = isObj(raw) ? raw : {};
  // eslint-disable-next-line no-control-regex
  const javaPath = typeof r.javaPath === "string" && r.javaPath.length <= 1024 && !/[\u0000-\u001f]/.test(r.javaPath) ? r.javaPath.trim() : "";
  return {
    values: cleanValues(r.values),
    keyProfile: typeof r.keyProfile === "string" ? r.keyProfile.slice(0, 64) : "",
    javaPath,
    ignoreProfiles: r.ignoreProfiles === true,
  };
}

/* ---------------------------------------------------------------- migration */

export const PREFS_VERSION = 3;

/**
 * 3.0 stored `{ prefs }` with: motion full|reduced, concurrentDownloads 1–4,
 * defaultJava, music, telemetry (never did anything; dropped), notifyUpdates,
 * notifyFriends, notifyGuild. Everything else keeps its meaning.
 */
export function migratePrefs(raw: unknown, fromVersion: number): Prefs {
  const src = isObj(raw) ? { ...raw } : {};
  if (fromVersion < 2) {
    delete src.music;
    delete src.telemetry;
    delete src.defaultJava;
    // 3.0 defaulted to 3 parallel downloads but never used the value.
    if (src.concurrentDownloads === 3) delete src.concurrentDownloads;
    if ("weeklyBackups" in src && src.weeklyBackups === true) src.weeklyBackups = false; // was a dead default; opt in again
    if ("notifyFriends" in src) src.notifyMessages = src.notifyFriends;
  }
  // 3.0–3.1 shipped notification sounds off, so notifications were silent: on once in 3.1.1.
  if (fromVersion < 3 && src.sounds === false) src.sounds = true;
  return sanitizePrefs(src);
}
