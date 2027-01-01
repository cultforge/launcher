export type Loader = "vanilla" | "fabric" | "forge" | "neoforge" | "quilt";
export type BuildStatus = "ready" | "syncing" | "drift" | "update" | "installing";
export type ContentKind = "mod" | "resourcepack" | "shader" | "datapack";
export type ProjectKind = ContentKind | "modpack";

export interface Build {
  id: string;
  name: string;
  mc: string;
  loader: Loader;
  loaderVersion: string;
  kind: "local" | "guild";
  guildId?: string;
  status: BuildStatus;
  hues: [number, number];
  sizeMB: number;
  playtimeMin: number;
  lastPlayed: number | null;
  createdAt: number;
  memoryMB: number;
  java: number;
  resolution: string;
  fullscreen: boolean;
  jvmArgs: string;
  afterLaunch: "hide" | "minimize" | "keep";
  favorite: boolean;
  tags: string[];
  notes: string;
  description?: string;
  options: Record<string, string>;
  /** Desktop only: instance folder (%APPDATA%/CultForge/instances/{id}). */
  location?: string;
  /** Desktop only: Minecraft version profile folder (.minecraft/versions/{id}). */
  versionPath?: string;
  /** Guild builds: the guild release version that is installed. */
  releaseVersion?: string;
  /** Guild builds: what the last file check against the guild release found. */
  guildSync?: { missing: number; changed: number; checkedAt: number };
  /** Guild builds: what the last install/repair did (kept until the next one). */
  guildReport?: GuildSyncReport;
}

/** One guild-build file that isn't installed and verified, and why. */
export interface FileIssue {
  path: string;
  name: string;
  reason: string;
}

/** Result of a guild build install or repair. Every file is counted once. */
export interface GuildSyncReport {
  at: number;
  total: number;
  inPlace: number;
  added: number;
  repaired: number;
  removed: number;
  downloadedBytes: number;
  failed: FileIssue[];
  /** Mods the guild lists but its server couldn't resolve to a download. */
  unavailable: string[];
}

export interface ContentItem {
  id: string;
  buildId: string;
  projectId?: string;
  kind: ContentKind;
  name: string;
  author: string;
  version: string;
  enabled: boolean;
  update?: string;
  sizeKB: number;
  hue: number;
  /** Desktop only: file on disk. */
  path?: string;
  fileName?: string;
}

export interface World {
  id: string;
  buildId: string;
  name: string;
  mode: "Survival" | "Creative" | "Hardcore" | "Adventure";
  difficulty: "Peaceful" | "Easy" | "Normal" | "Hard";
  seed: string;
  sizeMB: number;
  lastPlayed: number;
  version: string;
  hue: number;
}

export interface Backup {
  id: string;
  buildId: string;
  createdAt: number;
  sizeMB: number;
  scope: "full" | "worlds";
  label: string;
}

export interface Session {
  id: string;
  buildId: string;
  startedAt: number;
  minutes: number;
  server?: string;
}

export type JobKind = "install" | "sync" | "java" | "update" | "backup" | "create" | "restore" | "launcher" | "publish";
export type JobState = "queued" | "running" | "paused" | "done" | "failed";

export type JobEffect =
  | { type: "build-ready"; buildId: string }
  | { type: "content-installed"; buildId: string; items: NewContent[] }
  | { type: "content-updated"; itemIds: string[] }
  | { type: "backup-created"; buildId: string; scope: "full" | "worlds" }
  | { type: "java-installed"; major: number };

export interface Job {
  id: string;
  kind: JobKind;
  title: string;
  detail: string;
  progress: number;
  state: JobState;
  totalMB: number;
  /** progress fraction per second */
  rate: number;
  startedAt: number;
  finishedAt?: number;
  buildId?: string;
  error?: string;
  effect?: JobEffect;
  doneMsg?: string;
  failAt?: number;
  failError?: string;
  /** Progress comes from the desktop backend, not the simulated engine. */
  external?: boolean;
  /** Backend job id, for cancel_download. */
  nativeId?: string;
  /** Progress is unknown (no byte counts): show an indeterminate bar. */
  indeterminate?: boolean;
}

export interface VersionFile {
  url: string;
  filename: string;
  sizeBytes: number;
  sha512?: string;
}

export interface ProjectVersion {
  id: string;
  name: string;
  mc: string[];
  loaders: Loader[];
  date: number;
  channel: "release" | "beta";
  sizeKB: number;
  /** Primary download (live catalog only). */
  file?: VersionFile;
  /** Project ids this version requires ("v:<version id>" when Modrinth names only a version). */
  deps?: string[];
  /** Project ids this version is marked incompatible with. */
  conflicts?: string[];
  /** A data pack build (Modrinth loader `datapack`): goes in a world's datapacks, never in mods/. */
  datapack?: boolean;
}

export interface StoreProject {
  id: string;
  title: string;
  author: string;
  summary: string;
  body: string[];
  kind: ProjectKind;
  downloads: number;
  follows: number;
  loaders: Loader[];
  mc: string[];
  categories: string[];
  updatedAt: number;
  hue: number;
  deps: string[];
  versions: ProjectVersion[];
  featured?: boolean;
  /** "modrinth" for live results. */
  source?: "modrinth";
  slug?: string;
  iconUrl?: string;
  bannerUrl?: string;
  /** Body and versions have been fetched. */
  detailed?: boolean;
  links?: { label: string; url: string }[];
  license?: string;
}

/** One line of an install plan: the project and the exact version that fits the build. */
export interface PlanItem {
  project: StoreProject;
  version?: ProjectVersion;
  /** Pulled in because another item in the plan requires it. */
  requiredBy?: string;
  /** Project ids this version requires. */
  needs?: string[];
}

/** Content to add to a build once an install finishes. */
export type NewContent = Omit<ContentItem, "id" | "buildId" | "enabled">;

export type Presence = "playing" | "online" | "away" | "offline";

export interface Me {
  id: string;
  name: string;
  handle: string;
  hue: number;
  avatar?: string;
  email?: string;
}

export interface Friend {
  id: string;
  name: string;
  handle: string;
  presence: Presence;
  hue: number;
  activity?: { buildName: string; server?: string; serverId?: string; since: number };
  lastSeen?: number;
  guildTag?: string;
  avatar?: string;
}

export interface FriendRequest {
  id: string;
  name: string;
  handle: string;
  hue: number;
  direction: "in" | "out";
  at: number;
  mutual?: number;
  avatar?: string;
  /** The other person's user id (desktop). */
  peerId?: string;
}

export interface NoticeCta {
  label: string;
  action: "open-guilds" | "open-build" | "join-friend" | "review-updates" | "open-activity";
  target?: string;
}

export interface Notice {
  id: string;
  kind: "invite" | "update" | "social" | "system";
  title: string;
  body: string;
  at: number;
  read: boolean;
  cta?: NoticeCta;
}

export interface DmMessage {
  id: string;
  from: "me" | "them";
  text: string;
  at: number;
  /** Shown before the server confirms it. */
  pending?: boolean;
}

export interface DmThread {
  id: string;
  friendId: string;
  messages: DmMessage[];
  unread: number;
  typing?: boolean;
}

export interface Guild {
  id: string;
  name: string;
  tag: string;
  motto: string;
  level: number;
  xp: number;
  xpNext: number;
  members: number;
  online: number;
  hues: [number, number];
  role: "Leader" | "Officer" | "Member";
  founded: number;
  channels: string[];
  /** Guild icon/banner images (desktop; proxied through the helper). */
  icon?: string;
  banner?: string;
  /** Discord server linked by the guild (id or widget link). */
  discordSource?: string;
  /** Channel topics, by channel name. */
  topics?: Record<string, string>;
  /** May publish guild build releases (owner, guild.edit, or a guild.builds.publish role permission). */
  canPublish?: boolean;
  /** May also list a build in the public catalog (owner or build.publish_public). */
  canPublishPublic?: boolean;
}

export interface GuildPost {
  id: string;
  guildId: string;
  kind: "news" | "event";
  title: string;
  body: string;
  author: string;
  at: number;
  pinned?: boolean;
  startsAt?: number;
  going?: number;
  rsvp?: boolean;
  tag?: string;
}

export interface GuildMember {
  id: string;
  guildId: string;
  name: string;
  hue: number;
  role: "Leader" | "Officer" | "Member";
  presence: Presence;
  xp: number;
  joinedAt: number;
  me?: boolean;
  avatar?: string;
  userId?: string;
}

export interface ChatMsg {
  id: string;
  guildId: string;
  channel: string;
  author: string;
  hue: number;
  text: string;
  at: number;
  mine?: boolean;
}

export interface GuildRelease {
  id: string;
  guildId: string;
  buildId?: string;
  name: string;
  version: string;
  mc: string;
  loader: Loader;
  sizeMB: number;
  publishedAt: number;
  changelog: string[];
  mods: number;
  hues: [number, number];
  /** Build icon and banner (the server calls the banner "cover"). Optional; images can fail to load. */
  icon?: string;
  banner?: string;
  tagline?: string;
  /** Unpublished: only people who can publish see it. */
  draft?: boolean;
  /** From the install manifest, once loaded: download size is known, files counted. */
  sizeKnown?: boolean;
  files?: number;
  /** The server couldn't make a file list (nothing installable yet). */
  installable?: boolean;
  /** What the release ships, for the release studio's diff. */
  content?: ReleaseRef[];
}

export type ReleaseRefKind = "mod" | "shader" | "resourcepack" | "datapack" | "config";

/** One project in a guild build release (server: required_mods / shaders / resource_packs entries; data packs are required_mods entries with kind "datapack"). */
export interface ReleaseRef {
  kind: ReleaseRefKind;
  name: string;
  /** Modrinth slug or project id; the diff key. */
  slug?: string;
  projectId?: string;
  versionId?: string;
  version?: string;
  sha512?: string;
  sha256?: string;
  sizeBytes?: number;
  url?: string;
  env?: "client" | "server" | "both";
  /** Modrinth's per-side support (required / optional / unsupported), when known. */
  clientSide?: string;
  serverSide?: string;
  /** The publisher's override per side; unset = auto (Modrinth, else env). */
  client?: SideSetting;
  server?: SideSetting;
  /** Studio only (never sent): added because this mod needs it. */
  requiredBy?: string;
  /** Studio only (never sent): project ids this version requires, when known. */
  needs?: string[];
}

/** Modrinth's words for whether a side runs a file. */
export type SideSetting = "required" | "optional" | "unsupported";

export interface Server {
  id: string;
  name: string;
  address: string;
  scope: "guild" | "personal" | "public";
  guildId?: string;
  region: string;
  ping: number;
  players: number;
  max: number;
  status: "online" | "offline" | "starting";
  buildId?: string;
  releaseId?: string;
  mc: string;
  loader: Loader;
  tags: string[];
  motd: string;
  favorite: boolean;
  history: number[];
  hue: number;
  /** Players the last ping saw (kept beside a live share, which may undercount). */
  pingPlayers?: number;
}

export interface JavaRuntime {
  major: number;
  version: string;
  path: string;
  managed: boolean;
}
