/**
 * Browser preview: a staged guild build install/repair that behaves like the
 * desktop one (check files → fetch what's missing → finish, with a report),
 * so the Builds tab, Play button and Activity show the real states.
 */
import type { Build, GuildRelease, GuildSyncReport } from "@/data/types";
import * as mock from "@/data/mock";
import { reportLine } from "@/lib/guildBuild";
import { useApp } from "./app";
import { retryHandlers, useJobs } from "./jobs";
import { useUi } from "./ui";

const running = new Set<string>();

export function simulateGuildSync(release: GuildRelease, buildId: string, opts: { reinstall?: boolean } = {}) {
  if (running.has(buildId)) return;
  const app = useApp.getState();
  const before = app.builds.find((b) => b.id === buildId);
  const fresh = !before;
  const total = release.files ?? Math.max(release.mods, 1);
  if (fresh) {
    const build: Build = {
      id: buildId,
      name: release.name,
      mc: release.mc,
      loader: release.loader,
      loaderVersion: mock.loaderVersions(release.loader, release.mc).recommended,
      kind: "guild",
      guildId: release.guildId,
      status: "installing",
      hues: release.hues,
      sizeMB: 0,
      playtimeMin: 0,
      lastPlayed: null,
      createdAt: Date.now(),
      memoryMB: 8192,
      java: mock.javaFor(release.mc),
      resolution: "1920x1080",
      fullscreen: false,
      jvmArgs: "-XX:+UseG1GC",
      afterLaunch: useUi.getState().prefs.afterLaunch,
      favorite: false,
      tags: ["Guild"],
      notes: "",
      options: { fov: "0.25", renderDistance: "12", simulationDistance: "10", guiScale: "3", maxFps: "260", enableVsync: "false" },
    };
    useApp.setState((s) => ({ builds: [build, ...s.builds] }));
  } else {
    app.patchBuild(buildId, { status: "syncing" });
  }

  // What this run will find: the last check's numbers, plus the files a newer release changes.
  const behind = !!before?.releaseVersion && before.releaseVersion !== release.version;
  const missing = fresh ? total : (before?.guildSync?.missing ?? 0) + (behind ? 2 : 0);
  const changed = fresh ? 0 : (before?.guildSync?.changed ?? 0) + (behind ? 5 : 0);
  const removed = behind ? 1 : 0;
  const fetchMB = fresh ? release.sizeMB : (missing + changed) * 9.5;

  const verb = fresh ? "Installing" : opts.reinstall ? "Checking" : "Updating";
  const id = useJobs.getState().enqueue({
    kind: "sync",
    title: `${verb} ${release.name}`,
    detail: "Getting the guild's file list",
    totalMB: 0,
    buildId,
    external: true,
    state: "running",
    indeterminate: true,
    rate: 0,
  });
  retryHandlers.set(id, () => simulateGuildSync(release, buildId, { reinstall: true }));
  running.add(buildId);

  const start = Date.now();
  const checkMs = fresh ? 600 : 1800;
  const fetchMs = missing + changed ? Math.min(9000, 1500 + fetchMB * 4) : 0;
  const timer = window.setInterval(() => {
    const job = useJobs.getState().jobs.find((j) => j.id === id);
    if (!job) {
      // Cancelled from Activity.
      window.clearInterval(timer);
      running.delete(buildId);
      if (fresh) useApp.setState((s) => ({ builds: s.builds.filter((b) => b.id !== buildId) }));
      else useApp.getState().patchBuild(buildId, { status: before?.status === "syncing" ? "drift" : (before?.status ?? "drift") });
      return;
    }
    const t = Date.now() - start - 500;
    if (t < 0) return;
    const patch = useJobs.getState().patch;
    if (t < checkMs) {
      const f = t / checkMs;
      patch(id, { indeterminate: false, progress: 0.02 + 0.28 * f, detail: `Checking files on this PC · ${Math.round(f * 100)}%` });
      return;
    }
    if (t < checkMs + fetchMs) {
      const f = (t - checkMs) / fetchMs;
      const names = release.content?.length ? release.content : [{ name: "mod files" }];
      patch(id, { progress: 0.3 + 0.65 * f, totalMB: fetchMB, detail: `Downloading · ${names[Math.floor(f * names.length) % names.length].name}` });
      return;
    }
    if (t < checkMs + fetchMs + 700) {
      patch(id, { progress: 0.97, detail: removed ? "Removing files the guild dropped" : "Finishing" });
      return;
    }
    window.clearInterval(timer);
    running.delete(buildId);
    const report: GuildSyncReport = {
      at: Date.now(),
      total,
      inPlace: Math.max(0, total - missing - changed),
      added: missing,
      repaired: changed,
      removed,
      downloadedBytes: fetchMB * 1_048_576,
      failed: [],
      unavailable: [],
    };
    useApp.setState((s) => ({
      builds: s.builds.map((b) =>
        b.id === buildId ? { ...b, status: "ready", releaseVersion: release.version, guildSync: undefined, guildReport: report, sizeMB: b.sizeMB || release.sizeMB } : b,
      ),
    }));
    useJobs.getState().settle(id, { ok: true, msg: `${release.name} · ${reportLine(report)}` });
  }, 120);
}
