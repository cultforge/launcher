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
import { call, native } from "@/backend/tauri";
import type { Build, GuildRelease, Job, Loader, PlanItem } from "@/data/types";
import { LOADER_LABEL, plural } from "@/lib/format";
import { uid } from "@/lib/rng";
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
    localBuilds = await nb.listLocalBuilds();

    const builds: Build[] = [];
    for (const l of localBuilds) {
      const loader = toLoader(l.loader);
      let location: string | undefined;
      try {
        location = (await nb.ensureInstance(l.id, l.loader)).path;
      } catch {
        /* still list it; launching will surface the error */
      }
      const meta = await nb.readMeta(l.id).catch(() => null);
      builds.push(
        toBuild(
          { id: l.id, mc: l.mc, loader, kind: "local", createdMs: l.createdMs, versionPath: l.path, location },
          meta?.config ?? null,
          meta?.notes ?? "",
          overrides[l.id],
          { afterLaunch },
        ),
      );
    }

    const managed = await nb.listManaged().catch(() => []);
    for (const m of managed) {
      const meta = await nb.readMeta(m.instanceId).catch(() => null);
      const b = toBuild(
        { id: m.instanceId, mc: m.mc, loader: toLoader(m.loader), kind: "guild", guildId: m.guildId, location: m.path, name: m.name },
        meta?.config ?? null,
        meta?.notes ?? "",
        overrides[m.instanceId],
        { afterLaunch },
      );
      b.status = m.syncStatus === "synced" ? "ready" : m.syncStatus === "syncing" ? "syncing" : "drift";
      b.releaseVersion = m.version || undefined;
      // Keep the last file check across reloads; a finished sync clears it.
      const prevSync = useApp.getState().builds.find((x) => x.id === m.instanceId)?.guildSync;
      if (prevSync && !syncedNow.has(m.instanceId)) b.guildSync = prevSync;
      b.tags = [...new Set([...b.tags, "Guild"])];
      builds.push(b);
    }

    const scans = await Promise.all(builds.map((b) => (b.location ? nb.listContent(b.location).then((lc) => toContent(b.id, lc)).catch(() => null) : null)));
    const backups = await Promise.all(builds.map((b) => nb.listBackups(b.id).then((list) => list.map((x) => toBackup(b.id, x))).catch(() => [])));
    scans.forEach((scan, i) => {
      if (!scan) return;
      builds[i].sizeMB = Math.round(scan.content.reduce((a, c) => a + c.sizeKB / 1024, 0) + scan.worlds.reduce((a, w) => a + w.sizeMB, 0));
    });
    const java = toJava(await nb.listJava().catch(() => []));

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
      java: java.length ? java : useApp.getState().java,
      selectedId: builds.some((b) => b.id === prev) ? prev : (recent?.id ?? ""),
    });
    if (useGuilds.getState().releases.length) void checkGuildBuilds();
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
  for (const { project: p, version: v } of plan) {
    if (p.kind === "modpack") continue;
    if (!v?.file?.sha512) {
      toast({ title: `Can't install ${p.title}`, body: p.source === "sample" ? "Sample catalog items are for previewing only." : "Modrinth didn't provide a file hash.", tone: "warn" });
      return;
    }
    items.push({ projectId: p.id, versionId: v.id, name: p.title, filename: v.file.filename, url: v.file.url, sizeBytes: v.file.sizeBytes, sha512: v.file.sha512, destKind: DEST[p.kind] });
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
export function createBuild(input: { name: string; mc: string; loader: Loader; loaderVersion: string; hues?: [number, number] }): string {
  const tempId = uid("pending");
  void runCreate(tempId, input);
  return tempId;
}

async function runCreate(tempId: string, input: { name: string; mc: string; loader: Loader; loaderVersion: string; hues?: [number, number] }) {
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
  if (item.kind !== "mod") {
    toast({ title: "Turn packs on and off in Minecraft for now", body: "Options › Resource Packs (or Shader Packs) inside the game." });
    return;
  }
  try {
    await nb.setModEnabled(item.path, !item.enabled, b.location);
    await refreshContent(b.id);
  } catch (e) {
    toast({ title: `Couldn't change ${item.name}`, body: errMsg(e), tone: "bad" });
  }
}

const SUBDIR: Record<string, string> = { mod: "mods", resourcepack: "resourcepacks", shader: "shaderpacks", datapack: "datapacks" };
export function revealContent(itemId: string) {
  const item = useApp.getState().content.find((c) => c.id === itemId);
  if (!item) return;
  toast({
    title: `Remove ${item.name} from its folder`,
    body: "Deleting files from CultForge is coming next. Turn it off to stop it loading.",
    action: { label: "Open folder", run: () => void nb.openSubdir(item.buildId, SUBDIR[item.kind]).catch(() => {}) },
  });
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
  notesTimers.set(buildId, window.setTimeout(() => void nb.writeNotes(buildId, notes).catch(() => {}), 600));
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

export async function launch(buildId: string, joinServer?: string) {
  const set = useSession.setState;
  const b = useApp.getState().builds.find((x) => x.id === buildId);
  if (!b) return;
  const versionId = versionIdFor(b);
  const fail = (msg: string, body?: string) => {
    set({ phase: "idle", buildId: null });
    toast({ title: msg, body, tone: "bad" });
  };
  if (!versionId) return fail(`Minecraft ${b.mc} with ${LOADER_LABEL[b.loader]} isn't installed`, "Create a build for it first, then try again.");
  try {
    const status = await nb.launchStatus();
    if (status.running) return fail("Minecraft is already running", "Close it first.");

    set({ step: 0 });
    const inst = await nb.ensureInstance(b.id, fromLoader(b.loader));
    gameDir = inst.path;
    const cfg = await nb.readConfig(b.id);

    set({ step: 1 });
    const java = await nb.ensureJava(String(b.java || javaForMc(b.mc)));

    set({ step: 2 });
    const root = await nb.minecraftRoot();
    const [w, h] = b.resolution.split("x").map(Number);
    const started = await nb.launch({
      versionId,
      gameDir,
      buildId: b.id,
      playerName: useSocial.getState().me.name,
      minecraftRoot: root,
      javaHint: String(java.major ?? b.java),
      memoryMinMb: Math.round(Math.min(cfg.memoryMinGb * 1024, b.memoryMB)),
      memoryMaxMb: b.memoryMB,
      jvmArgs: b.jvmArgs || null,
      fullscreen: b.fullscreen,
      width: w || null,
      height: h || null,
      dedicatedGpu: cfg.dedicatedGpu,
      cpuPin: cfg.cpuPin ?? false,
      wrapper: cfg.wrapper || null,
      serverList: serversForBuild(b.id),
      joinServer: joinServer ?? null,
      joinLegacy: joinServer ? !mcAtLeast(b.mc, 20) : null,
    });

    stopping = false;
    set({ phase: "running", step: 3, startedAt: started.startedMs ?? Date.now() });
    void nb.touchLastPlayed(b.id).catch(() => {});
    useApp.getState().patchBuild(b.id, { lastPlayed: Date.now() });
    if (b.afterLaunch === "hide") void nb.minimizeToTray().catch(() => {});

    const pull = async () => {
      const text = await nb.logTail(gameDir, "latest").catch(() => "");
      if (text) set({ logs: parseLog(text) });
    };
    void pull();
    logTimer = window.setInterval(pull, 1500);
    // Fallback for a missed minecraft-exit event.
    statusTimer = window.setInterval(async () => {
      const st = await nb.launchStatus().catch(() => null);
      if (st && !st.running && useSession.getState().phase === "running" && !stopping) void ended(null);
    }, 3000);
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
  useSession.setState({ phase: "idle", buildId: null, server: null, logsOpen: exitCode !== null && exitCode !== 0 && !stopping });
  void nb.restoreFromTray().catch(() => {});
  try {
    const cfg = await nb.addPlaytime(buildId, minutes);
    useApp.getState().patchBuild(buildId, { playtimeMin: Math.round(cfg.playtimeMinutes ?? 0) });
  } catch {
    /* playtime is best effort */
  }
  useApp.setState((st) => ({ sessions: [...st.sessions, { id: uid("s"), buildId, startedAt: Date.now() - minutes * 60_000, minutes, server: s.server ?? undefined }] }));
  if (exitCode !== null && exitCode !== 0 && !stopping) {
    toast({ title: "Minecraft closed with an error", body: `Exit code ${exitCode}. The log is open in the session bar.`, tone: "bad" });
  } else {
    toast({ title: `Session saved · ${minutes} min`, tone: "ok" });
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

/* -------------------------------------------------------------------- start */

let started = false;
export function startNative() {
  if (!native || started) return;
  started = true;
  void nb.onDownload(onProgress);
  void nb.onExit((e) => {
    if (useSession.getState().buildId === e.buildId) void ended(e.exitCode);
  });
  void hydrate();
}

/* -------------------------------------------------------------- guild builds */

export interface GuildSyncFile {
  path: string;
  name: string;
  url: string;
  sizeBytes: number;
  sha512: string;
  environment: string;
}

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

/** Install or update a guild build: hash-check, download what's missing, then the runtime. */
export async function installGuildBuild(a: { instanceId: string; release: GuildRelease; files: GuildSyncFile[]; excludes: string[]; manifestJson: string; generatedAt: string }) {
  const r = a.release;
  const existed = useApp.getState().builds.some((b) => b.id === a.instanceId);
  if (!existed) {
    const placeholder: Build = {
      ...toBuild({ id: a.instanceId, mc: r.mc, loader: r.loader, kind: "guild", guildId: r.guildId, name: r.name }, null, "", { hues: r.hues }, { afterLaunch: useUi.getState().prefs.afterLaunch }),
      status: "installing",
    };
    useApp.setState((s) => ({ builds: [placeholder, ...s.builds] }));
  } else {
    useApp.getState().patchBuild(a.instanceId, { status: "syncing" });
  }
  const nativeId = crypto.randomUUID();
  const id = startJob(
    { kind: "sync", title: `${existed ? "Updating" : "Installing"} ${r.name}`, detail: `${r.version} · Minecraft ${r.mc}`, totalMB: r.sizeMB, buildId: a.instanceId, nativeId, doneMsg: `${r.name} is ready to play` },
    ["mojang-", "loader-", "java-runtime-"],
  );
  manualFinish.add(id);
  retryHandlers.set(id, () => void installGuildBuild(a));
  try {
    const loader = fromLoader(r.loader);
    const inst = await nb.ensureInstance(a.instanceId, loader);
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
      image: null,
      manifestGeneratedAt: a.generatedAt,
      excludes: a.excludes,
      files: a.files,
      manifestJson: a.manifestJson,
      syncMode: "full",
      onlyPaths: null as string[] | null,
    };
    const check = await call<{ synced: boolean; missing: string[]; mismatched: string[] }>("check_guild_manifest_sync", {
      buildLocation: inst.path,
      files: a.files,
      excludes: a.excludes,
      syncMode: "full",
    });
    const need = [...check.missing, ...check.mismatched];
    if (!check.synced && need.length) {
      const done = new Promise<string | null>((res) => nativeWaiters.set(nativeId, res));
      await call("start_guild_manifest_sync", { plan: { ...plan, onlyPaths: need } });
      const err = await done;
      if (err) throw new Error(err);
    }
    await call("mark_guild_instance_synced", { plan });
    syncedNow.add(a.instanceId);
    useJobs.getState().patch(id, { detail: `Installing Minecraft ${r.mc} · ${LOADER_LABEL[r.loader]}`, indeterminate: true });
    await ensureRuntime(r.mc, r.loader);
    useApp.setState((s) => ({ builds: s.builds.filter((b) => !(b.id === a.instanceId && b.status === "installing")) }));
    await hydrate();
    syncedNow.delete(a.instanceId);
    finish(id, { ok: true });
  } catch (e) {
    nativeWaiters.delete(nativeId);
    if (!existed) useApp.setState((s) => ({ builds: s.builds.filter((b) => b.id !== a.instanceId) }));
    else useApp.getState().patchBuild(a.instanceId, { status: "drift" });
    finish(id, { ok: false, error: errMsg(e) });
  }
}
