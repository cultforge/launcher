/**
 * Typed wrappers for the Rust commands ported from v2, plus mappers from v2's
 * records to Gen3's types. Argument names are camelCase (Tauri's default);
 * every command rejects with a BackendError carrying the Rust error string.
 */
import type { Backup, Build, ContentItem, ContentKind, JavaRuntime, Loader, World } from "@/data/types";
import { call, on } from "./tauri";

/* -------------------------------------------------------------------- types */

export interface LocalBuild {
  id: string;
  name: string;
  path: string;
  mc: string;
  loader: "NeoForge" | "Forge" | "Fabric" | "Quilt" | "OptiFine" | "Vanilla";
  createdMs: number | null;
  modifiedMs: number | null;
}

export interface ManagedInstance {
  instanceId: string;
  path: string;
  guildId: string;
  releaseId: string;
  name: string;
  mc: string;
  loader: string;
  java: string;
  version: string;
  created: string;
  syncStatus: "synced" | "syncing" | "drift" | "error" | "unknown";
}

export interface BuildConfig {
  memoryMinGb: number;
  memoryMaxGb: number;
  jvmArgs: string;
  wrapper: string;
  resolution: string;
  fullscreen: boolean;
  closeOnLaunch: boolean;
  dedicatedGpu: boolean;
  cpuPin?: boolean;
  playtimeMinutes?: number;
  lastPlayedMs?: number;
  /** Gen3 per-build option overrides (validated with cleanInstance). */
  overrides?: unknown;
}

export interface LocalFile {
  name: string;
  fileName: string;
  path: string;
  sizeMb: number;
  modifiedMs: number | null;
  enabled: boolean;
}

/** A world folder with what its level.dat says (null when it can't be read). */
export interface LocalWorld extends LocalFile {
  seed: string | null;
  gameType: number | null;
  hardcore: boolean;
  difficulty: number | null;
  version: string | null;
  levelName: string | null;
}

export interface LocalContent {
  root: string;
  mods: LocalFile[];
  resourcepacks: LocalFile[];
  shaderpacks: LocalFile[];
  datapacks: LocalFile[];
  worlds: LocalWorld[];
}

export interface BackupInfo {
  id: string;
  path: string;
  createdMs: number;
  sizeBytes: number;
}

export interface JavaInfo {
  path: string;
  version: string | null;
  major: number | null;
  source: "cultforge" | "system";
  managed: boolean;
}

export interface LaunchStatus {
  running: boolean;
  buildId: string | null;
  pid: number | null;
  startedMs: number | null;
  gameDir: string | null;
}

export interface InstallResult {
  versionId: string;
  instancePath: string;
  versionPath: string;
  javaMajor: number | null;
}

export interface LoaderVersion {
  version: string;
  stable: boolean;
  recommended: boolean;
  latest: boolean;
}

export interface InstallItem {
  projectId: string;
  versionId: string;
  name: string;
  filename: string;
  url: string;
  sizeBytes: number;
  sha512: string;
  destKind: "mods" | "resourcepacks" | "shaderpacks" | "datapacks";
  /** The mod that needs this one (dependency), for error messages. */
  requiredBy?: string;
}

export type DownloadPhase = "queued" | "downloading" | "verifying" | "installing" | "done" | "error" | "cancelled";

export interface DownloadProgress {
  jobId: string;
  /** "job" for job-level events; otherwise an item id (Modrinth version id, "package", "assets"). */
  itemId: string;
  name: string;
  phase: DownloadPhase;
  downloadedBytes: number;
  totalBytes: number;
  error?: string | null;
}

export interface MinecraftExit {
  buildId: string;
  gameDir: string;
  startedMs: number;
  exitCode: number | null;
  killed: boolean;
}

/* ----------------------------------------------------------------- commands */

export const nb = {
  listLocalBuilds: () => call<LocalBuild[]>("list_local_builds", { root: "" }),
  listManaged: () => call<ManagedInstance[]>("list_managed_instances"),
  ensureInstance: (buildId: string, loader: string) =>
    call<{ buildId: string; path: string; created: boolean; loader: string }>("ensure_build_instance", { buildId, loader }),
  readMeta: (buildId: string) => call<{ notes: string; config: BuildConfig }>("read_build_meta", { buildId }),
  readConfig: (buildId: string) => call<BuildConfig>("read_build_config", { buildId }),
  writeConfig: (buildId: string, config: BuildConfig) => call<void>("write_build_config", { buildId, config }),
  writeNotes: (buildId: string, notes: string) => call<void>("write_build_notes", { buildId, notes }),
  addPlaytime: (buildId: string, minutes: number) => call<BuildConfig>("add_build_playtime_minutes", { buildId, minutes }),
  touchLastPlayed: (buildId: string) => call<BuildConfig>("touch_build_last_played", { buildId }),

  listContent: (root: string) => call<LocalContent>("list_local_content", { root }),
  setModEnabled: (path: string, enabled: boolean, root: string) =>
    call<{ path: string; fileName: string; enabled: boolean }>("set_mod_enabled", { path, enabled, root }),
  openSubdir: (buildId: string, subdir: string) => call<void>("open_instance_subdir", { buildId, subdir }),
  openFolder: (path: string) => call<void>("open_instance_folder", { path }),

  startModrinthInstall: (plan: { jobId: string; buildId: string; buildLocation: string; cacheRoot: string; items: InstallItem[] }) =>
    call<string>("start_modrinth_install", { plan }),
  cancelDownload: (jobId: string) => call<void>("cancel_download", { jobId }),
  hashFile: (path: string) => call<{ sha1: string; sha512: string; sha256: string }>("content_hash_file", { path }),

  listBackups: (buildId: string) => call<BackupInfo[]>("list_build_backups", { buildId }),
  createBackup: (buildId: string, worldsOnly: boolean) => call<BackupInfo>("create_build_backup", { buildId, worldsOnly }),
  restoreBackup: (buildId: string, backupId: string) => call<void>("restore_build_backup", { buildId, backupId }),
  deleteBackup: (buildId: string, backupId: string) => call<void>("delete_build_backup", { buildId, backupId }),

  listJava: () => call<JavaInfo[]>("list_java_runtimes"),
  ensureJava: (javaHint: string) => call<JavaInfo>("ensure_java", { javaHint, downloadIfMissing: true }),

  listLoaderVersions: (loader: Loader, minecraftVersion: string) => call<LoaderVersion[]>("list_loader_versions", { loader, minecraftVersion }),
  installMojang: (versionId: string) => call<InstallResult>("install_mojang_version", { versionId }),
  installLoader: (minecraftVersion: string, loader: Loader, loaderVersion: string) =>
    call<InstallResult>("install_loader_build", { minecraftVersion, loader, loaderVersion }),

  deleteBuild: (buildId: string) => call<{ worldsKept: string | null }>("delete_build", { buildId }),
  /** Mint vouchers the WorldMint mod left in the builds' folders. */
  cultstoreVouchers: () => call<{ buildId: string; id: string; voucher: string }[]>("cultstore_vouchers"),
  cultstoreVoucherDone: (buildId: string, id: string) => call<void>("cultstore_voucher_done", { buildId, id }),
  cultstoreDeliver: (buildId: string, id: string, purchase: string) => call<void>("cultstore_deliver", { buildId, id, purchase }),
  minecraftRoot: () => call<string>("get_minecraft_root"),
  launchStatus: () => call<LaunchStatus>("get_launch_status"),
  launch: (args: Record<string, unknown>) => call<LaunchStatus>("launch_minecraft", { args }),
  stop: () => call<void>("stop_minecraft"),
  logTail: (gameDir: string, which: "latest" | "launch", maxBytes = 48_000) => call<string>("read_instance_log_tail", { gameDir, which, maxBytes }),
  minimizeToTray: () => call<void>("minimize_to_tray"),
  restoreFromTray: () => call<void>("restore_from_tray"),

  onDownload: (fn: (p: DownloadProgress) => void) => on<DownloadProgress>("download-progress", fn),
  onExit: (fn: (e: MinecraftExit) => void) => on<MinecraftExit>("minecraft-exit", fn),
};

/* ------------------------------------------------------------------ mappers */

const LOADERS: Record<string, Loader> = { fabric: "fabric", quilt: "quilt", forge: "forge", neoforge: "neoforge" };
export const toLoader = (s: string): Loader => LOADERS[s.trim().toLowerCase()] ?? "vanilla";
/** Rust expects the display casing ("Fabric", "NeoForge", "Vanilla"). */
export const fromLoader = (l: Loader) => ({ vanilla: "Vanilla", fabric: "Fabric", quilt: "Quilt", forge: "Forge", neoforge: "NeoForge" })[l];

/** Java major for a Minecraft release (same rule as v2). */
export function javaForMc(mc: string): number {
  const [, minor = 0, patch = 0] = mc.split(".").map(Number);
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 17) return 17;
  return 8;
}

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
export const hueOf = (s: string) => hash(s) % 360;

/** Loader version from a profile id: "1.20.1-forge-47.4.0", "fabric-loader-0.16.10-1.21.4". */
export function loaderVersionOf(id: string, loader: Loader): string {
  if (loader === "fabric" || loader === "quilt") return id.match(new RegExp(`${loader}-loader-([^-]+)`))?.[1] ?? "";
  if (loader === "forge" || loader === "neoforge") return id.match(new RegExp(`${loader}-(.+)$`))?.[1] ?? "";
  return "";
}

/** "fabric-loader-0.16.10-1.21.4" → "Fabric 1.21.4", "1.21.4" → "Minecraft 1.21.4". */
function displayName(id: string, mc: string, loader: Loader): string {
  if (id === mc) return `Minecraft ${mc}`;
  if (loader !== "vanilla") return `${fromLoader(loader)} ${mc}`;
  return id;
}

export interface LocalOverrides {
  name?: string;
  hues?: [number, number];
  favorite?: boolean;
  tags?: string[];
}

export function toBuild(
  src: { id: string; mc: string; loader: Loader; kind: "local" | "guild"; guildId?: string; createdMs?: number | null; versionPath?: string; location?: string; name?: string },
  config: BuildConfig | null,
  notes: string,
  extra: LocalOverrides | undefined,
  defaults: { afterLaunch: Build["afterLaunch"] },
): Build {
  const h = hueOf(src.id);
  const [rw, rh] = (config?.resolution ?? "1920x1080").split("x");
  return {
    id: src.id,
    name: extra?.name ?? src.name ?? displayName(src.id, src.mc, src.loader),
    mc: src.mc,
    loader: src.loader,
    loaderVersion: loaderVersionOf(src.id, src.loader),
    kind: src.kind,
    guildId: src.guildId,
    status: "ready",
    hues: extra?.hues ?? [h, (h + 70) % 360],
    sizeMB: 0,
    playtimeMin: Math.round(config?.playtimeMinutes ?? 0),
    lastPlayed: config?.lastPlayedMs ? config.lastPlayedMs : null,
    createdAt: src.createdMs ?? Date.now(),
    memoryMB: Math.round((config?.memoryMaxGb ?? 4) * 1024),
    java: javaForMc(src.mc),
    resolution: `${rw}x${rh}`,
    fullscreen: config?.fullscreen ?? false,
    jvmArgs: config?.jvmArgs ?? "",
    afterLaunch: config ? (config.closeOnLaunch ? "hide" : "keep") : defaults.afterLaunch,
    favorite: extra?.favorite ?? false,
    tags: extra?.tags ?? [],
    notes,
    options: {},
    location: src.location,
    versionPath: src.versionPath,
  };
}

const KIND_DIRS: [keyof LocalContent, ContentKind][] = [
  ["mods", "mod"],
  ["resourcepacks", "resourcepack"],
  ["shaderpacks", "shader"],
  ["datapacks", "datapack"],
];

/** "sodium-fabric-0.6.5+mc1.21.4" → { name: "sodium fabric", version: "0.6.5+mc1.21.4" } (best effort). */
function splitName(stem: string): { name: string; version: string } {
  const m = stem.match(/^(.*?)[-_ ]v?(\d+(?:\.\d+)+.*)$/);
  const raw = m ? m[1] : stem;
  const name = raw.replace(/[-_]+/g, " ").replace(/\s+(fabric|forge|neoforge|quilt|mc)$/i, "").trim() || stem;
  return { name: name.charAt(0).toUpperCase() + name.slice(1), version: m ? m[2] : "" };
}

const WORLD_MODES = ["Survival", "Creative", "Adventure"] as const;
const WORLD_DIFFICULTIES = ["Peaceful", "Easy", "Normal", "Hard"] as const;

export function toContent(buildId: string, lc: LocalContent): { content: ContentItem[]; worlds: World[] } {
  const content: ContentItem[] = [];
  for (const [dir, kind] of KIND_DIRS) {
    for (const f of lc[dir] as LocalFile[]) {
      const { name, version } = splitName(f.name);
      content.push({
        id: `${buildId}:${f.path}`,
        buildId,
        kind,
        name,
        author: f.fileName,
        version: version || "—",
        enabled: f.enabled,
        sizeKB: Math.round(f.sizeMb * 1024),
        hue: hueOf(name),
        path: f.path,
        fileName: f.fileName,
      });
    }
  }
  const worlds: World[] = lc.worlds.map((w) => ({
    id: `${buildId}:${w.path}`,
    buildId,
    name: w.levelName || w.name,
    mode: w.hardcore ? "Hardcore" : (WORLD_MODES[w.gameType ?? 0] ?? "Survival"),
    difficulty: WORLD_DIFFICULTIES[w.difficulty ?? 2] ?? "Normal",
    seed: w.seed ?? "",
    sizeMB: w.sizeMb,
    lastPlayed: w.modifiedMs ?? 0,
    version: w.version ?? "",
    hue: hueOf(w.name),
  }));
  return { content, worlds };
}

export const toBackup = (buildId: string, b: BackupInfo): Backup => ({
  id: b.id,
  buildId,
  createdAt: b.createdMs,
  sizeMB: b.sizeBytes / 1_048_576,
  scope: b.id.startsWith("worlds-") ? "worlds" : "full",
  label: b.id.startsWith("worlds-") ? "Worlds" : "Full backup",
});

export function toJava(list: JavaInfo[]): JavaRuntime[] {
  return list
    .filter((j) => j.major)
    .map((j) => ({ major: j.major!, version: j.version?.match(/"([^"]+)"/)?.[1] ?? j.version ?? "", path: j.path, managed: j.managed }))
    .sort((a, b) => b.major - a.major);
}

/** Merge a Gen3 settings patch into the on-disk config, keeping playtime. */
export function patchConfig(cfg: BuildConfig, b: Build): BuildConfig {
  return {
    ...cfg,
    memoryMinGb: Math.min(cfg.memoryMinGb, b.memoryMB / 1024),
    memoryMaxGb: b.memoryMB / 1024,
    jvmArgs: b.jvmArgs,
    resolution: b.resolution,
    fullscreen: b.fullscreen,
    closeOnLaunch: b.afterLaunch !== "keep",
  };
}
