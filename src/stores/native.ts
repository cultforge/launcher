/**
 * Desktop mode: keeps the stores in sync with the Rust backend (v2's
 * src-tauri). Only loaded paths run when `native` is true; the browser preview
 * never calls into this file's backend functions.
 */
import {
  fromLoader,
  javaForMc,
  nb,
  patchConfig,
  toBackup,
  toBuild,
  toContent,
  toJava,
  toLoader,
  type DownloadProgress,
  type InstallItem,
  type LocalBuild,
} from "@/backend/native";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { call, native } from "@/backend/tauri";
import { instanceFiles } from "@/backend/instanceFiles";
import { opts } from "@/backend/options";
import { checkJavaPath, checkJvmArgs, checkWrapper, splitArgs } from "@/lib/options/args";
import { cleanValues, type GameValues } from "@/lib/options/gameOptions";
import { mergeOptions, optionValues } from "@/lib/options/optionsTxt";
import { cleanInstance } from "@/lib/options/prefsSchema";
import { CONTEXT_LABEL, launchValues, pickContext, resolveLaunch, serverKey, type GameModel, type InstanceOverrides, type ResolvedLaunch } from "@/lib/options/profiles";
import { useAccount } from "./account";
import { loadFile, useGameSettings } from "./gameSettings";
import { syncPackState, togglePack } from "./packs";
import { useServers } from "./servers";
import type { Build, FileIssue, GuildRelease, GuildSyncReport, Job, Loader, PlanItem } from "@/data/types";
import { LOADER_LABEL, plural } from "@/lib/format";
import { reportLine } from "@/lib/guildBuild";
import { uid } from "@/lib/rng";
import { skipWhileBusy } from "@/lib/timeout";
import { gameName } from "@/lib/gameName";
import { useApp } from "./app";
import { useGuilds } from "./guilds";
import { checkGuildBuilds, serversForBuild } from "./guildsLive";
import { retryHandlers, useJobs } from "./jobs";
import { useLocal } from "./local";
import { useNav } from "./nav";
import { useSession, type LogLine } from "./session";
import { useSocial } from "./social";
import { toast, useUi } from "./ui";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* -------------------------------------------------------------- hydration */

let localBuilds: LocalBuild[] = [];
/** Guild builds synced in this session since the last reload (their old check results are stale). */
const syncedNow = new Set<string>();

/** Read every build, its content, worlds and backups, and the Java runtimes from disk. */
export async function hydrate(): Promise<void> {
  if (!native) return;
  useApp.setState({ loading: true });
  try {
    const overrides = useLocal.getState().overrides;
    const afterLaunch = useUi.getState().prefs.afterLaunch;
    // Everything independent starts at once: this used to be one IPC round trip after another per build,
    // and the splash (and Play) waited for all of it. Java (java -version per runtime) no longer blocks the list.
    const managedP = nb.listManaged().catch(() => []);
    void nb
      .listJava()
      .then((list) => toJava(list))
      .then((java) => java.length && useApp.setState({ java }))
      .catch(() => {});
    localBuilds = await nb.listLocalBuilds();

    const builds: Build[] = await Promise.all(
      localBuilds.map(async (l) => {
        const loader = toLoader(l.loader);
        const [location, meta] = await Promise.all([
          // Still list it on failure; launching will surface the error.
          nb.ensureInstance(l.id, l.loader).then((r) => r.path as string | undefined, () => undefined),
          nb.readMeta(l.id).catch(() => null),
        ]);
        return toBuild(
          { id: l.id, mc: l.mc, loader, kind: "local", createdMs: l.createdMs, versionPath: l.path, location },
          meta?.config ?? null,
          meta?.notes ?? "",
          overrides[l.id],
          { afterLaunch },
        );
      }),
    );

    const managed = await managedP;
    const managedMeta = await Promise.all(managed.map((m) => nb.readMeta(m.instanceId).catch(() => null)));
    for (const [mi, m] of managed.entries()) {
      const meta = managedMeta[mi];
      const b = toBuild(
        { id: m.instanceId, mc: m.mc, loader: toLoader(m.loader), kind: "guild", guildId: m.guildId, location: m.path, name: m.name },
        meta?.config ?? null,
        meta?.notes ?? "",
        overrides[m.instanceId],
        { afterLaunch },
      );
      // "partial" (some files failed) and an interrupted "syncing" both need a repair.
      b.status = m.syncStatus === "synced" ? "ready" : "drift";
      b.releaseVersion = m.version || undefined;
      // Keep the last file check and report across reloads; a finished sync clears the check.
      const prev = useApp.getState().builds.find((x) => x.id === m.instanceId);
      if (prev?.guildSync && !syncedNow.has(m.instanceId)) b.guildSync = prev.guildSync;
      if (prev?.guildReport) b.guildReport = prev.guildReport;
      // A sync running right now owns the status until it settles.
      if (activeGuildJob(m.instanceId) && (prev?.status === "syncing" || prev?.status === "installing")) b.status = prev.status;
      b.tags = [...new Set([...b.tags, "Guild"])];
      builds.push(b);
    }

    // Guild builds still downloading their first files aren't on disk yet: keep their placeholders.
    for (const b of useApp.getState().builds) {
      if (b.kind === "guild" && b.status === "installing" && activeGuildJob(b.id) && !builds.some((x) => x.id === b.id)) builds.unshift(b);
    }

    const [scans, backups] = await Promise.all([
      Promise.all(builds.map((b) => (b.location ? nb.listContent(b.location).then((lc) => toContent(b.id, lc)).catch(() => null) : null))),
      Promise.all(builds.map((b) => nb.listBackups(b.id).then((list) => list.map((x) => toBackup(b.id, x))).catch(() => []))),
    ]);
    scans.forEach((scan, i) => {
      if (!scan) return;
      builds[i].sizeMB = Math.round(scan.content.reduce((a, c) => a + c.sizeKB / 1024, 0) + scan.worlds.reduce((a, w) => a + w.sizeMB, 0));
    });
    const prev = useApp.getState().selectedId;
    const recent = [...builds].sort((a, b) => (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt))[0];
    useApp.setState({
      source: "disk",
      loading: false,
      builds,
      content: scans.flatMap((s) => s?.content ?? []),
      worlds: scans.flatMap((s) => s?.worlds ?? []),
      backups: backups.flat(),
      sessions: [],
      selectedId: builds.some((b) => b.id === prev) ? prev : (recent?.id ?? ""),
    });
    if (useGuilds.getState().releases.length) void checkGuildBuilds();
    for (const b of builds) if (b.location) void syncPackState(b.id);
  } catch (e) {
    useApp.setState({ loading: false, source: "disk", builds: [], content: [], worlds: [], backups: [], sessions: [] });
    toast({ title: "Couldn't read your builds", body: errMsg(e), tone: "bad", action: { label: "Try again", run: () => void hydrate() } });
  }
}

export async function refreshContent(buildId: string) {
  const b = useApp.getState().builds.find((x) => x.id === buildId);
  if (!b?.location) return;
  const { content, worlds } = toContent(buildId, await nb.listContent(b.location));
  useApp.setState((s) => ({
    content: [...s.content.filter((c) => c.buildId !== buildId), ...content],
    worlds: [...s.worlds.filter((w) => w.buildId !== buildId), ...worlds],
  }));
  await syncPackState(buildId);
}

export async function refreshBackups(buildId: string) {
  const list = (await nb.listBackups(buildId)).map((x) => toBackup(buildId, x));
  useApp.setState((s) => ({ backups: [...s.backups.filter((b) => b.buildId !== buildId), ...list] }));
}

export async function refreshJava() {
  const java = toJava(await nb.listJava());
  if (java.length) useApp.setState({ java });
}

/* ------------------------------------------------------------ jobs/events */

interface Tracker {
  jobTotal: number;
  jobDone: number;
  items: Map<string, { d: number; t: number }>;
}
const trackers = new Map<string, Tracker>();
/** Desktop job (Gen3 id) → backend job-id prefixes whose events it adopts. */
const adopters = new Map<string, string[]>();
const PHASE_TEXT: Partial<Record<DownloadProgress["phase"], string>> = { verifying: "Checking file hashes", installing: "Installing files" };

function startJob(job: Omit<Job, "id" | "progress" | "state" | "startedAt" | "rate">, adopt?: string[]): string {
  const id = useJobs.getState().enqueue({ ...job, rate: 0, external: true, state: "running" });
  if (adopt) adopters.set(id, adopt);
  return id;
}

function finish(id: string, result: { ok: true; msg?: string } | { ok: false; error: string }) {
  adopters.delete(id);
  manualFinish.delete(id);
  useJobs.getState().settle(id, result);
}

/** Backend job id → resolver, for flows that await a download job (null = done). */
const nativeWaiters = new Map<string, (error: string | null) => void>();
/** Gen3 jobs whose backend job finishing doesn't finish them (more steps follow). */
const manualFinish = new Set<string>();

function onProgress(p: DownloadProgress) {
  const w = nativeWaiters.get(p.jobId);
  if (w && p.itemId === "job" && (p.phase === "done" || p.phase === "error" || p.phase === "cancelled")) {
    nativeWaiters.delete(p.jobId);
    w(p.phase === "done" ? null : p.phase === "cancelled" ? "Cancelled" : p.error || "Sync failed");
  }
  const guild = guildJobs.get(p.jobId);
  if (guild) return onGuildProgress(p, guild);
  const jobs = useJobs.getState().jobs;
  let job = jobs.find((j) => j.nativeId === p.jobId && j.state === "running");
  const adopted = !job;
  if (!job) job = jobs.find((j) => j.state === "running" && adopters.get(j.id)?.some((pre) => p.jobId.startsWith(pre)));

  // A Java download nobody asked for (e.g. at launch): give it its own row.
  if (!job && p.jobId.startsWith("java-runtime-") && (p.phase === "queued" || p.phase === "downloading")) {
    const major = p.jobId.replace("java-runtime-", "");
    const id = startJob({ kind: "java", title: `Java ${major} runtime`, detail: "Eclipse Temurin · managed by CultForge", totalMB: 0, nativeId: p.jobId, indeterminate: true, doneMsg: `Java ${major} installed` });
    job = useJobs.getState().jobs.find((j) => j.id === id);
  }
  if (!job) return;

  const t = trackers.get(p.jobId) ?? { jobTotal: 0, jobDone: 0, items: new Map() };
  trackers.set(p.jobId, t);
  if (p.itemId === "job") {
    if (p.totalBytes > 1) t.jobTotal = p.totalBytes;
    if (p.phase === "downloading") t.jobDone = p.downloadedBytes;
  } else {
    t.items.set(p.itemId, { d: p.downloadedBytes, t: p.totalBytes });
  }
  const itemsD = [...t.items.values()].reduce((a, x) => a + x.d, 0);
  const itemsT = [...t.items.values()].reduce((a, x) => a + (x.t > 1 ? x.t : 0), 0);
  const total = t.jobTotal > 1 ? t.jobTotal : itemsT;
  const done = Math.max(itemsD, t.jobDone);
  const patch: Partial<Job> = {};
  if (total > 1) {
    patch.indeterminate = false;
    patch.totalMB = total / 1_048_576;
    patch.progress = Math.min(0.995, done / total);
  }
  const phaseText = PHASE_TEXT[p.phase];
  if (phaseText && p.name) patch.detail = `${phaseText} · ${p.name}`;
  useJobs.getState().patch(job.id, patch);

  // Terminal events only count for jobs we started ourselves (adopted sub-jobs
  // finish when the command that spawned them resolves).
  if (adopted || manualFinish.has(job.id)) return;
  if (p.phase === "done" && p.itemId === "job") {
    trackers.delete(p.jobId);
    onDone.get(job.id)?.();
    onDone.delete(job.id);
    finish(job.id, { ok: true });
  } else if (p.phase === "error") {
    trackers.delete(p.jobId);
    finish(job.id, { ok: false, error: p.error || `${p.name || "A file"} failed` });
  } else if (p.phase === "cancelled") {
    trackers.delete(p.jobId);
    useJobs.setState((s) => ({ jobs: s.jobs.filter((j) => j.id !== job!.id) }));
  }
}

const onDone = new Map<string, () => void>();

/* ----------------------------------------------------------------- actions */

const DEST: Record<string, InstallItem["destKind"]> = { mod: "mods", resourcepack: "resourcepacks", shader: "shaderpacks", datapack: "datapacks" };

/** Download a resolved Store plan into a build: hash-checked by the backend. */
export function installPlan(buildId: string, plan: PlanItem[], label: string) {
  const build = useApp.getState().builds.find((b) => b.id === buildId);
  if (!build?.location) {
    toast({ title: "This build has no folder yet", body: "Launch it once, then try again.", tone: "warn" });
    return;
  }
  const items: InstallItem[] = [];
  for (const { project: p, version: v, requiredBy } of plan) {
    if (p.kind === "modpack") continue;
    if (!v?.file?.sha512) {
      toast({ title: `Can't install ${p.title}`, body: `Modrinth didn't provide a file hash${requiredBy ? ` (${requiredBy} needs it)` : ""}, so it can't be checked.`, tone: "warn" });
      return;
    }
    // A datapack-only build of a "mod" project (Terralith) is a .zip: never into mods/.
    const destKind = v.datapack && !v.loaders.length ? "datapacks" : DEST[p.kind];
    items.push({ projectId: p.id, versionId: v.id, name: p.title, filename: v.file.filename, url: v.file.url, sizeBytes: v.file.sizeBytes, sha512: v.file.sha512, destKind, requiredBy });
  }
  if (!items.length) return;
  const nativeId = crypto.randomUUID();
  const id = startJob({
    kind: "install",
    title: label,
    detail: `Into ${build.name}${items.length > 1 ? ` · ${plural(items.length, "file")}` : ""}`,
    totalMB: items.reduce((a, x) => a + x.sizeBytes, 0) / 1_048_576,
    buildId,
    nativeId,
    doneMsg: `${label.replace(/^Installing /, "")} installed into ${build.name}`,
  });
  onDone.set(id, () => void refreshContent(buildId));
  retryHandlers.set(id, () => installPlan(buildId, plan, label));
  const cacheRoot = `${build.location.replace(/[/\\]+$/, "")}/.cultforge-cache`;
  nb.startModrinthInstall({ jobId: nativeId, buildId, buildLocation: build.location, cacheRoot, items }).catch((e) => finish(id, { ok: false, error: errMsg(e) }));
}

export const openFolder = (path: string) => nb.openFolder(path).catch(() => {});

/**
 * Install Minecraft (and a loader) for real; the new version becomes the build.
 * Returns a placeholder id at once; the page follows to the real id when done.
 */
export function createBuild(input: { name: string; mc: string; loader: Loader; loaderVersion: string; hues?: [number, number]; memoryMB?: number }): string {
  const tempId = uid("pending");
  void runCreate(tempId, input);
  return tempId;
}

async function runCreate(tempId: string, input: { name: string; mc: string; loader: Loader; loaderVersion: string; hues?: [number, number]; memoryMB?: number }) {
  const hue = Math.floor(Math.random() * 360);
  const hues = input.hues ?? [hue, (hue + 70) % 360];
  const placeholder: Build = {
    ...toBuild({ id: tempId, mc: input.mc, loader: input.loader, kind: "local", name: input.name }, null, "", { hues }, { afterLaunch: useUi.getState().prefs.afterLaunch }),
    status: "installing",
    loaderVersion: input.loaderVersion,
  };
  useApp.setState((s) => ({ builds: [placeholder, ...s.builds], selectedId: tempId }));
  const loaderText = input.loader === "vanilla" ? "" : ` · ${LOADER_LABEL[input.loader]}`;
  const id = startJob(
    { kind: "create", title: `Installing ${input.name}`, detail: `Minecraft ${input.mc}${loaderText}`, totalMB: 0, buildId: tempId, indeterminate: true, doneMsg: `${input.name} is ready to play` },
    ["mojang-", "loader-", "java-runtime-"],
  );
  retryHandlers.set(id, () => void createBuild(input));
  const follow = (to: string | null) => {
    const r = useNav.getState().route;
    if (r.to === "build" && r.id === tempId) useNav.getState().replace(to ? { ...r, id: to } : { to: "play" });
  };
  try {
    let result;
    if (input.loader === "vanilla") {
      result = await nb.installMojang(input.mc);
    } else {
      const versions = await nb.listLoaderVersions(input.loader, input.mc);
      if (!versions.length) throw new Error(`${LOADER_LABEL[input.loader]} has no release for Minecraft ${input.mc} yet.`);
      const wanted = versions.find((v) => v.version === input.loaderVersion) ?? versions.find((v) => v.recommended) ?? versions.find((v) => v.latest) ?? versions.find((v) => v.stable) ?? versions[0];
      result = await nb.installLoader(input.mc, input.loader, wanted.version);
    }
    useLocal.getState().setOverride(result.versionId, { name: input.name, hues });
    // Settings → Game: defaults for new builds.
    const p = useUi.getState().prefs;
    const cfg = await nb.readConfig(result.versionId).catch(() => null);
    if (cfg) {
      const memGb = (input.memoryMB ?? p.defaultMemoryMB) / 1024;
      await nb
        .writeConfig(result.versionId, { ...cfg, memoryMaxGb: memGb, memoryMinGb: Math.min(cfg.memoryMinGb, memGb), jvmArgs: p.defaultJvmArgs, resolution: p.defaultResolution, fullscreen: p.defaultFullscreen, closeOnLaunch: p.afterLaunch !== "keep" })
        .catch(() => {});
    }
    useApp.setState((s) => ({ builds: s.builds.filter((b) => b.id !== tempId) }));
    await hydrate();
    useApp.setState({ selectedId: result.versionId });
    follow(result.versionId);
    finish(id, { ok: true });
  } catch (e) {
    useApp.setState((s) => ({ builds: s.builds.filter((b) => b.id !== tempId), selectedId: s.selectedId === tempId ? (s.builds.find((b) => b.id !== tempId)?.id ?? "") : s.selectedId }));
    follow(null);
    finish(id, { ok: false, error: errMsg(e) });
  }
}

export async function createBackup(buildId: string, scope: "full" | "worlds") {
  const b = useApp.getState().builds.find((x) => x.id === buildId);
  if (!b) return;
  const id = startJob({ kind: "backup", title: `Backup · ${b.name}`, detail: scope === "full" ? "Full backup" : "Worlds only", totalMB: 0, buildId, indeterminate: true, doneMsg: `Backed up ${b.name}` });
  retryHandlers.set(id, () => void createBackup(buildId, scope));
  try {
    await nb.createBackup(buildId, scope === "worlds");
    await refreshBackups(buildId);
    finish(id, { ok: true });
  } catch (e) {
    finish(id, { ok: false, error: errMsg(e) });
  }
}

export async function restoreBackup(backupId: string) {
  const bk = useApp.getState().backups.find((x) => x.id === backupId);
  const b = useApp.getState().builds.find((x) => x.id === bk?.buildId);
  if (!bk || !b) return;
  if (bk.scope === "worlds") {
    // The backend wipes the whole instance before extracting, which would delete mods and config.
    toast({ title: "Worlds-only restore isn't available yet", body: "It would replace the whole build folder. Restore a full backup, or copy worlds from the zip by hand.", tone: "warn" });
    return;
  }
  const id = startJob({ kind: "restore", title: `Restoring ${b.name}`, detail: bk.label, totalMB: 0, buildId: b.id, indeterminate: true, doneMsg: `${b.name} restored` });
  try {
    // Restoring wipes the build folder first, so save what's there now; no copy, no restore.
    try {
      await nb.createBackup(b.id, false);
      await refreshBackups(b.id);
    } catch (e) {
      throw new Error(`Couldn't save a copy of the build first, so nothing was restored: ${errMsg(e)}`);
    }
    await nb.restoreBackup(b.id, backupId);
    await refreshContent(b.id);
    finish(id, { ok: true });
  } catch (e) {
    finish(id, { ok: false, error: errMsg(e) });
  }
}

const pendingDeletes = new Map<string, number>();
/** Hide now, delete for real after the Undo window. */
export function deleteBackup(backupId: string) {
  const bk = useApp.getState().backups.find((x) => x.id === backupId);
  if (!bk) return;
  useApp.setState((s) => ({ backups: s.backups.filter((x) => x.id !== backupId) }));
  const timer = window.setTimeout(() => {
    pendingDeletes.delete(backupId);
    nb.deleteBackup(bk.buildId, backupId).catch((e) => {
      toast({ title: "Couldn't delete the backup", body: errMsg(e), tone: "bad" });
      void refreshBackups(bk.buildId);
    });
  }, 6000);
  pendingDeletes.set(backupId, timer);
  toast({
    title: "Backup deleted",
    action: {
      label: "Undo",
      run: () => {
        window.clearTimeout(pendingDeletes.get(backupId));
        pendingDeletes.delete(backupId);
        useApp.setState((s) => ({ backups: [...s.backups, bk] }));
      },
    },
  });
}

export async function toggleContent(itemId: string) {
  const item = useApp.getState().content.find((c) => c.id === itemId);
  const b = useApp.getState().builds.find((x) => x.id === item?.buildId);
  if (!item?.path || !b?.location) return;
  if (item.kind === "resourcepack" || item.kind === "shader") return togglePack(item);
  if (item.kind !== "mod") {
    toast({ title: "Turn data packs on and off in the world", body: "Data packs belong to a world: /datapack enable inside the game." });
    return;
  }
  try {
    await nb.setModEnabled(item.path, !item.enabled, b.location);
    await refreshContent(b.id);
  } catch (e) {
    toast({ title: `Couldn't change ${item.name}`, body: errMsg(e), tone: "bad" });
  }
}

const configTimers = new Map<string, number>();
/** Write launch settings to the build's config.json, keeping playtime. */
export function persistBuild(buildId: string) {
  window.clearTimeout(configTimers.get(buildId));
  configTimers.set(
    buildId,
    window.setTimeout(async () => {
      const b = useApp.getState().builds.find((x) => x.id === buildId);
      if (!b) return;
      try {
        const cfg = await nb.readConfig(buildId);
        await nb.writeConfig(buildId, patchConfig(cfg, b));
      } catch (e) {
        toast({ title: "Couldn't save build settings", body: errMsg(e), tone: "bad" });
      }
    }, 500),
  );
}

const notesTimers = new Map<string, number>();
export function persistNotes(buildId: string, notes: string) {
  window.clearTimeout(notesTimers.get(buildId));
  // The notes box flashes "Saved" on edit; a failed write must say so instead of vanishing.
  notesTimers.set(
    buildId,
    window.setTimeout(
      () => void nb.writeNotes(buildId, notes).catch((e) => toast({ title: "Couldn't save your notes", body: errMsg(e), tone: "bad", action: { label: "Try again", run: () => persistNotes(buildId, notes) } })),
      600,
    ),
  );
}

export async function installJava(major: number) {
  const before = useApp.getState().java.some((j) => j.major === major);
  try {
    await nb.ensureJava(String(major));
    await refreshJava();
    if (before) toast({ title: `Java ${major} is already installed`, tone: "ok" });
  } catch (e) {
    toast({ title: `Couldn't install Java ${major}`, body: errMsg(e), tone: "bad" });
  }
}

/* ------------------------------------------------------------------ session */

let logTimer = 0;
let statusTimer = 0;
let gameDir = "";
let stopping = false;

function parseLog(text: string): LogLine[] {
  const out: LogLine[] = [];
  let n = 0;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = raw.match(/^\[(\d\d:\d\d:\d\d)] \[([^\]/]+)\/(\w+)](?: \[[^\]]*])?: (.*)$/);
    const level = (m?.[3] ?? "INFO").toUpperCase();
    out.push({
      id: ++n,
      t: Date.now(),
      level: level === "WARN" || level === "ERROR" ? level : level === "FATAL" ? "ERROR" : "INFO",
      thread: m?.[2] ?? "",
      msg: m?.[4] ?? raw,
    });
  }
  return out.slice(-400);
}

/** Version profile to launch: the build's own, or a matching installed one (guild builds). */
function versionIdFor(b: Build): string | null {
  if (b.versionPath) return b.versionPath.replace(/[/\\]+$/, "").split(/[/\\]/).pop() ?? null;
  const match = localBuilds.find((l) => l.mc === b.mc && toLoader(l.loader) === b.loader);
  return match?.id ?? null;
}

/** Quick Play arrived in 1.20; older versions take --server/--port. */
function mcAtLeast(mc: string, minor: number): boolean {
  const m = /^1\.(\d+)/.exec(mc);
  return m ? Number(m[1]) >= minor : true;
}

/** The launch context (offline, singleplayer, guild server, server) and what it will apply. */
export function planLaunch(game: GameModel, joinServer: string | null | undefined, inst: InstanceOverrides | null, recommended: GameValues | null = null): ResolvedLaunch & { address: string | null } {
  const online = game.online;
  const address = joinServer || (online.enabled && online.autoConnect ? online.autoConnect : null);
  const isGuild = !!address && useServers.getState().servers.some((x) => x.scope === "guild" && serverKey(x.address) === serverKey(address));
  const context = pickContext({ address, isGuildServer: isGuild, signedIn: useAccount.getState().status === "signed-in", online: useUi.getState().connection === "online" });
  return { ...resolveLaunch(game, context, address, inst, recommended), address };
}

/** Where a guild build ships the options it recommends (options.txt lines). */
export const RECOMMENDED_FILE = "config/cultforge-recommended.txt";

/** A guild build's recommended options, or null when it ships none. Only options CultForge manages are kept. */
export async function readRecommended(buildId: string): Promise<GameValues | null> {
  if (useApp.getState().builds.find((x) => x.id === buildId)?.kind !== "guild") return null;
  const r = await instanceFiles.read(buildId, RECOMMENDED_FILE).catch(() => null);
  const v = r?.exists ? cleanValues(optionValues(r.text)) : {};
  return Object.keys(v).length ? v : null;
}

/** Per-build overrides from config.json (validated). */
export async function readOverrides(buildId: string): Promise<InstanceOverrides> {
  return cleanInstance((await nb.readConfig(buildId).catch(() => null))?.overrides);
}

let safeNext: string | null = null;
let launchStarted = 0;

/** After a crash: start once without custom JVM arguments, wrapper or CPU pinning. */
export function relaunchSafe(buildId: string) {
  safeNext = buildId;
  useSession.getState().launch(buildId);
}

export async function launch(buildId: string, joinServer?: string) {
  const set = useSession.setState;
  const b = useApp.getState().builds.find((x) => x.id === buildId);
  if (!b) return;
  const safe = safeNext === buildId;
  safeNext = null;
  const versionId = versionIdFor(b);
  const fail = (msg: string, body?: string) => {
    set({ phase: "idle", buildId: null });
    toast({ title: msg, body, tone: "bad" });
  };
  const log = (msg: string, level: LogLine["level"] = "INFO") =>
    set((st) => ({ logs: [...st.logs, { id: st.logs.length + 1, t: Date.now(), level, thread: "launcher", msg }] }));
  if (!versionId) return fail(`Minecraft ${b.mc} with ${LOADER_LABEL[b.loader]} isn't installed`, "Create a build for it first, then try again.");
  try {
    const status = await nb.launchStatus();
    if (status.running) return fail("Minecraft is already running", "Close it first.");
    const prefs = useUi.getState().prefs;

    if (b.kind === "guild" && prefs.verifyBeforeLaunch && !safe) {
      await checkGuildBuilds(b.id);
      const gs = useApp.getState().builds.find((x) => x.id === b.id)?.guildSync;
      if (gs && (gs.missing || gs.changed)) return fail(`${b.name} needs a repair first`, `${gs.missing} missing and ${gs.changed} changed files. Use Update on the build.`);
    }

    // A game that closes before it's marked running still counts from here, not from 1970.
    set({ step: 0, startedAt: Date.now() });
    const inst = await nb.ensureInstance(b.id, fromLoader(b.loader));
    gameDir = inst.path;
    const cfg = await nb.readConfig(b.id);
    const over = cleanInstance(cfg.overrides);
    const plan = planLaunch(prefs.game, joinServer, over, await readRecommended(b.id));
    const address = plan.address;
    if (address && !joinServer) set({ server: address });
    log(`Profile: ${CONTEXT_LABEL[plan.context]}${plan.profile ? ` (${plan.profile} profile)` : " (no profile)"}${safe ? " · safe mode" : ""}`);

    // Arguments typed by the player: split into arrays and checked (again in Rust).
    const jvm = checkJvmArgs(safe ? [] : splitArgs(b.jvmArgs));
    if (jvm.refused.length) return fail("Some JVM arguments can't be used", jvm.refused.map((r) => `${r.arg} ${r.reason}`).join("; "));
    const wrapperArgs = safe ? [] : splitArgs(cfg.wrapper || prefs.wrapper);
    const wrapperBad = checkWrapper(wrapperArgs);
    if (wrapperBad) return fail("The launch wrapper can't be used", `${wrapperBad.arg} ${wrapperBad.reason}`);
    const javaPath = over.javaPath || prefs.javaPath;
    const javaBad = javaPath ? checkJavaPath(javaPath) : null;
    if (javaBad) return fail("Custom Java can't be used", javaBad);

    if (!safe && plan.backupBeforePlay) {
      log("Backing up worlds before playing…");
      await nb.createBackup(b.id, true).then(() => refreshBackups(b.id), (e) => log(`World backup failed: ${errMsg(e)}`, "WARN"));
    }

    // Write only the options CultForge manages into options.txt; everything else stays.
    const values = launchValues(plan);
    if (!safe && (Object.keys(values).length || Object.keys(plan.caps).length)) {
      try {
        const cur = await instanceFiles.read(b.id, "options.txt");
        const merged = mergeOptions(cur.exists ? cur.text : null, values, b.mc, plan.caps);
        if (merged.changed.length) {
          await instanceFiles.write(b.id, "options.txt", merged.text);
          if (useGameSettings.getState().byBuild[b.id]?.files["options.txt"]) void loadFile(b.id, "options.txt", true);
        }
        log(merged.changed.length ? `options.txt: set ${merged.changed.join(", ")}` : "options.txt: already up to date");
        for (const k of merged.skipped) log(`options.txt: skipped ${k.key} (${k.reason})`, "WARN");
      } catch (e) {
        log(`options.txt not updated: ${errMsg(e)}`, "WARN");
      }
    }

    let joinWorld: string | null = null;
    if (!safe && plan.openLastWorld && !address && mcAtLeast(b.mc, 20)) joinWorld = await opts.lastWorld(b.id).catch(() => null);
    if (joinWorld) log(`Opening world "${joinWorld}"`);

    set({ step: 1 });
    let javaHint = String(b.java || javaForMc(b.mc));
    if (!javaPath) {
      const want = Number(b.java || javaForMc(b.mc));
      if (prefs.autoJava) javaHint = String((await nb.ensureJava(String(want))).major ?? want);
      else if (!useApp.getState().java.some((j) => j.major >= want)) return fail(`Java ${want} isn't installed`, "Turn on Settings → Game → Download Java, or set a custom Java path.");
    }

    const playerName = gameName(useSocial.getState().me.handle, useSocial.getState().me.name);
    if (!playerName) return fail("Your handle can't be a Minecraft name", "Set a handle of 3–16 letters, digits or _ in Settings, then play again.");

    set({ step: 2 });
    const root = await nb.minecraftRoot();
    const [w, h] = b.resolution.split("x").map(Number);
    const servers = useServers.getState().servers;
    const packsFor = (ip: string) => {
      const o = prefs.game.servers[serverKey(ip)];
      if (o && o.resourcePacks !== "default") return o.resourcePacks;
      return prefs.game.online.enabled ? prefs.game.online.resourcePacks : null;
    };
    const serverList = serversForBuild(b.id).map((x) => ({ ...x, resourcePacks: packsFor(x.ip) }));
    if (address && !serverList.some((x) => serverKey(x.ip) === serverKey(address))) {
      serverList.push({ name: servers.find((x) => serverKey(x.address) === serverKey(address))?.name ?? address, ip: address, resourcePacks: plan.resourcePacks ?? packsFor(address) });
    }
    const started = await nb.launch({
      versionId,
      gameDir,
      buildId: b.id,
      playerName,
      minecraftRoot: root,
      javaHint,
      javaPath: javaPath || null,
      memoryMinMb: Math.round(Math.min(cfg.memoryMinGb * 1024, b.memoryMB)),
      memoryMaxMb: b.memoryMB,
      jvmArgList: jvm.ok,
      fullscreen: b.fullscreen,
      width: w || null,
      height: h || null,
      dedicatedGpu: cfg.dedicatedGpu,
      cpuPin: safe ? false : (cfg.cpuPin ?? false),
      wrapperArgs,
      serverList,
      joinServer: address,
      joinLegacy: address ? !mcAtLeast(b.mc, 20) : null,
      joinWorld,
    });

    stopping = false;
    launchStarted = started.startedMs || Date.now();
    // It already closed: ended() has recorded and reported it.
    if (useSession.getState().phase !== "launching") return;
    set({ phase: "running", step: 3, startedAt: launchStarted });
    void nb.touchLastPlayed(b.id).catch(() => {});
    useApp.getState().patchBuild(b.id, { lastPlayed: Date.now() });
    if (b.afterLaunch === "hide") void nb.minimizeToTray().catch(() => {});
    else if (b.afterLaunch === "minimize") void getCurrentWindow().minimize().catch(() => {});

    const pull = skipWhileBusy(async () => {
      const text = await nb.logTail(gameDir, "latest").catch(() => "");
      if (text) set({ logs: parseLog(text) });
    });
    void pull();
    logTimer = window.setInterval(pull, 1500);
    // Fallback for a missed minecraft-exit event.
    statusTimer = window.setInterval(
      skipWhileBusy(async () => {
        const st = await nb.launchStatus().catch(() => null);
        if (st && !st.running && useSession.getState().phase === "running" && !stopping) void ended(null);
      }),
      3000,
    );
  } catch (e) {
    const tail = gameDir ? await nb.logTail(gameDir, "launch", 6000).catch(() => "") : "";
    if (tail) set({ logs: parseLog(tail) });
    fail(`${b.name} didn't start`, errMsg(e).split("\n")[0]);
  }
}

async function ended(exitCode: number | null) {
  window.clearInterval(logTimer);
  window.clearInterval(statusTimer);
  const s = useSession.getState();
  const buildId = s.buildId;
  if (!buildId || s.phase === "idle") return;
  const minutes = Math.max(1, Math.round((Date.now() - s.startedAt) / 60_000));
  const prefs = useUi.getState().prefs;
  const crashed = exitCode !== null && exitCode !== 0 && !stopping;
  useSession.setState({ phase: "idle", buildId: null, server: null, logsOpen: crashed && prefs.crashOpenLog });
  if (prefs.restoreAfterExit) void nb.restoreFromTray().catch(() => {});
  try {
    const cfg = await nb.addPlaytime(buildId, minutes);
    useApp.getState().patchBuild(buildId, { playtimeMin: Math.round(cfg.playtimeMinutes ?? 0) });
  } catch {
    /* playtime is best effort */
  }
  useApp.setState((st) => ({ sessions: [...st.sessions, { id: uid("s"), buildId, startedAt: Date.now() - minutes * 60_000, minutes, server: s.server ?? undefined }] }));
  if (crashed) {
    toast({
      title: "Minecraft closed with an error",
      body: `Exit code ${exitCode}.${prefs.crashOpenLog ? " The log is open in the session bar." : ""}`,
      tone: "bad",
      ttl: 12_000,
      action: prefs.crashSafeMode ? { label: "Relaunch in safe mode", run: () => relaunchSafe(buildId) } : undefined,
    });
  } else {
    toast({ title: `Session saved · ${minutes} min`, tone: "ok" });
  }
  if (prefs.screenshotNotice && launchStarted) {
    const n = await opts.newScreenshots(buildId, launchStarted).catch(() => 0);
    if (n) toast({ title: `${plural(n, "new screenshot")}`, action: { label: "Open folder", run: () => void opts.openScreenshots(buildId).catch(() => {}) } });
  }
  stopping = false;
}

/** Stop the game. The backend sends no exit event for this, so record playtime here. */
export async function stop() {
  stopping = true;
  useSession.setState({ phase: "stopping" });
  try {
    await nb.stop();
  } catch (e) {
    toast({ title: "Couldn't stop Minecraft", body: errMsg(e), tone: "bad" });
  }
  await ended(null);
}

/** Delete a build from this PC (asked first by the caller). Its worlds move to a kept folder. */
export async function deleteBuild(b: Build): Promise<boolean> {
  try {
    const { worldsKept } = await nb.deleteBuild(b.id);
    await hydrate();
    toast({ title: `${b.name} deleted`, body: worldsKept ? `Its worlds were kept in ${worldsKept}` : undefined, tone: "ok", ttl: worldsKept ? 12_000 : undefined });
    return true;
  } catch (e) {
    toast({ title: `Couldn't delete ${b.name}`, body: errMsg(e), tone: "bad" });
    return false;
  }
}

/* -------------------------------------------------------------------- start */

let started = false;
export function startNative() {
  if (!native || started) return;
  started = true;
  void nb.onDownload(onProgress);
  void nb.onExit((e) => {
    if (useSession.getState().buildId === e.buildId) void ended(e.exitCode);
  });
  void hydrate().then(startTasks);
}

const WEEK = 7 * 86_400_000;
/** Start-up chores the player turned on: clean old logs, weekly world backups. */
async function startTasks() {
  const p = useUi.getState().prefs;
  if (p.autoCleanLogs) void opts.clean("logs", p.logRetentionDays).catch(() => {});
  if (!p.weeklyBackups) return;
  const { builds, backups } = useApp.getState();
  for (const b of builds) {
    if (!b.lastPlayed || Date.now() - b.lastPlayed > WEEK || b.status !== "ready") continue;
    const newest = Math.max(0, ...backups.filter((x) => x.buildId === b.id).map((x) => x.createdAt));
    if (Date.now() - newest < WEEK) continue;
    await createBackup(b.id, "worlds");
  }
}

/* -------------------------------------------------------------- guild builds */

export interface GuildSyncFile {
  path: string;
  name: string;
  url: string;
  sizeBytes: number;
  sha512: string;
  sha256: string;
  environment: string;
}

/** The guild's file list, ready for the Rust sync. */
export interface GuildFileList {
  files: GuildSyncFile[];
  excludes: string[];
  manifestJson: string;
  generatedAt: string;
  /** Mods the guild lists that its server couldn't resolve to a download. */
  unavailable: string[];
}

interface RustReport {
  jobId: string;
  total: number;
  inPlace: number;
  added: number;
  repaired: number;
  removed: number;
  downloadedBytes: number;
  failed: FileIssue[];
  cancelled: boolean;
}

/** Backend guild-sync job id → the Gen3 job showing it. */
const guildJobs = new Map<string, { id: string }>();

function activeGuildJob(buildId: string): boolean {
  return useJobs.getState().jobs.some((j) => j.buildId === buildId && j.kind === "sync" && (j.state === "running" || j.state === "queued"));
}

/**
 * One bar for the whole job: checking files fills the first 30 %, downloads
 * the next 65 %, removing dropped files and the runtime check the rest.
 */
function onGuildProgress(p: DownloadProgress, g: { id: string }) {
  if (p.itemId !== "job") return;
  const frac = p.totalBytes > 1 ? Math.min(1, p.downloadedBytes / p.totalBytes) : 0;
  const patch: Partial<Job> = { indeterminate: false };
  if (p.phase === "verifying") {
    patch.progress = 0.02 + 0.28 * frac;
    patch.detail = `Checking files on this PC · ${Math.round(frac * 100)}%`;
  } else if (p.phase === "downloading") {
    patch.progress = 0.3 + 0.65 * frac;
    patch.totalMB = p.totalBytes / 1_048_576;
    patch.detail = p.name ? `Downloading · ${p.name}` : "Downloading what's missing";
  } else if (p.phase === "installing") {
    patch.progress = 0.96;
    patch.detail = "Removing files the guild dropped";
  } else {
    return;
  }
  useJobs.getState().patch(g.id, patch);
}

const toReport = (r: RustReport | null, unavailable: string[]): GuildSyncReport | null =>
  r ? { at: Date.now(), total: r.total, inPlace: r.inPlace, added: r.added, repaired: r.repaired, removed: r.removed, downloadedBytes: r.downloadedBytes, failed: r.failed, unavailable } : null;

/** Make sure Minecraft and the build's loader are installed (guild builds don't bring them). */
async function ensureRuntime(mc: string, loader: Loader) {
  const have = (await nb.listLocalBuilds()).some((l) => l.mc === mc && toLoader(l.loader) === loader);
  if (have) return;
  if (loader === "vanilla") {
    await nb.installMojang(mc);
    return;
  }
  const versions = await nb.listLoaderVersions(loader, mc);
  const v = versions.find((x) => x.recommended) ?? versions.find((x) => x.latest) ?? versions.find((x) => x.stable) ?? versions[0];
  if (!v) throw new Error(`${LOADER_LABEL[loader]} has no release for Minecraft ${mc}.`);
  await nb.installLoader(mc, loader, v.version);
}

/**
 * Install, update or repair a guild build. The build (or a placeholder) and its
 * Activity job appear at once; then the file list loads, Rust checks every file,
 * downloads only what's missing or wrong, verifies each copy, removes what the
 * guild dropped and reports what it did. Resolves true when every file is in place.
 */
export async function installGuildBuild(a: { instanceId: string; release: GuildRelease; reinstall?: boolean; load: () => Promise<GuildFileList> }): Promise<boolean> {
  const r = a.release;
  if (activeGuildJob(a.instanceId)) {
    toast({ title: `${r.name} is already being worked on`, body: "Its progress is in Activity (Ctrl+J)." });
    return false;
  }
  const before = useApp.getState().builds.find((b) => b.id === a.instanceId);
  const existed = !!before && before.status !== "installing";
  if (!before) {
    const placeholder: Build = {
      ...toBuild({ id: a.instanceId, mc: r.mc, loader: r.loader, kind: "guild", guildId: r.guildId, name: r.name }, null, "", { hues: r.hues }, { afterLaunch: useUi.getState().prefs.afterLaunch }),
      status: "installing",
    };
    useApp.setState((s) => ({ builds: [placeholder, ...s.builds] }));
  } else {
    useApp.getState().patchBuild(a.instanceId, { status: existed ? "syncing" : "installing" });
  }
  const verb = !existed ? "Installing" : a.reinstall ? "Checking" : "Updating";
  const nativeId = crypto.randomUUID();
  const id = startJob({ kind: "sync", title: `${verb} ${r.name}`, detail: "Getting the guild's file list", totalMB: 0, buildId: a.instanceId, nativeId, indeterminate: true, doneMsg: `${r.name} is ready to play` });
  manualFinish.add(id);
  guildJobs.set(nativeId, { id });
  retryHandlers.set(id, () => void installGuildBuild({ ...a, reinstall: true }));
  let ranSync = false;
  try {
    const list = await a.load();
    const loader = fromLoader(r.loader);
    const inst = await nb.ensureInstance(a.instanceId, loader);
    useJobs.getState().patch(id, { detail: "Checking files on this PC", indeterminate: false, progress: 0.02 });
    const plan = {
      jobId: nativeId,
      instanceId: a.instanceId,
      buildLocation: inst.path,
      cacheRoot: `${inst.path.replace(/[/\\]+$/, "")}/.cultforge-cache`,
      loader,
      releaseId: r.id,
      guildId: r.guildId,
      buildKey: r.id,
      name: r.name,
      mc: r.mc,
      version: r.version,
      java: String(javaForMc(r.mc)),
      image: r.icon ?? null,
      manifestGeneratedAt: list.generatedAt,
      excludes: list.excludes,
      files: list.files,
      manifestJson: list.manifestJson,
      syncMode: "full",
      onlyPaths: null,
    };
    // Rust checks every file itself, so a retry fetches only what is still missing or wrong.
    const done = new Promise<string | null>((res) => nativeWaiters.set(nativeId, res));
    await call("start_guild_manifest_sync", { plan });
    ranSync = true;
    const err = await done;
    const report = toReport(await call<RustReport | null>("take_guild_sync_report", { jobId: nativeId }).catch(() => null), list.unavailable);
    if (report) useApp.getState().patchBuild(a.instanceId, { guildReport: report });
    if (err) throw new Error(err);
    syncedNow.add(a.instanceId);
    useJobs.getState().patch(id, { detail: `Checking Minecraft ${r.mc} · ${LOADER_LABEL[r.loader]}`, indeterminate: true });
    await ensureRuntime(r.mc, r.loader);
    useApp.setState((s) => ({ builds: s.builds.map((b) => (b.id === a.instanceId ? { ...b, status: "ready", releaseVersion: r.version, guildSync: undefined } : b)) }));
    guildJobs.delete(nativeId);
    finish(id, { ok: true, msg: report ? `${r.name} · ${reportLine(report)}` : undefined });
    await hydrate();
    syncedNow.delete(a.instanceId);
    if (report?.unavailable.length) {
      toast({
        title: `${report.unavailable.length} ${report.unavailable.length === 1 ? "mod isn't" : "mods aren't"} available from ${r.name}`,
        body: `The guild lists ${report.unavailable.slice(0, 3).join(", ")}${report.unavailable.length > 3 ? "…" : ""}, but its server couldn't find a download. Tell an officer.`,
        tone: "warn",
        image: r.icon,
      });
    }
    return true;
  } catch (e) {
    nativeWaiters.delete(nativeId);
    guildJobs.delete(nativeId);
    if (ranSync) {
      // Some files are on disk now: show the build as needing a repair, with the report.
      useApp.setState((s) => ({ builds: s.builds.map((b) => (b.id === a.instanceId ? { ...b, status: "drift" } : b)) }));
      finish(id, { ok: false, error: errMsg(e) });
      await hydrate();
      return false;
    }
    if (!existed) useApp.setState((s) => ({ builds: s.builds.filter((b) => b.id !== a.instanceId) }));
    else useApp.getState().patchBuild(a.instanceId, { status: before?.status === "update" ? "update" : "drift" });
    finish(id, { ok: false, error: errMsg(e) });
    return false;
  }
}
