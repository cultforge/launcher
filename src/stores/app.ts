import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { Backup, Build, ContentItem, JavaRuntime, JobEffect, Loader, NewContent, PlanItem, Session, World } from "@/data/types";
import * as mock from "@/data/mock";
import { LOADER_LABEL, plural, size } from "@/lib/format";
import { uid } from "@/lib/rng";
import { useJobs } from "./jobs";
import { useLocal } from "./local";
import * as desk from "./native";
import { toast, useUi } from "./ui";
import { useGuilds } from "./guilds";
import { guildInstanceId } from "./guildsLive";

export interface NewBuild {
  name: string;
  mc: string;
  loader: Loader;
  loaderVersion: string;
  memoryMB: number;
  kind?: "local" | "guild";
  guildId?: string;
  hues?: [number, number];
  sizeMB?: number;
}

interface AppState {
  builds: Build[];
  content: ContentItem[];
  worlds: World[];
  backups: Backup[];
  sessions: Session[];
  selectedId: string;
  java: JavaRuntime[];
  /** Where builds come from: the sample world (browser preview) or the disk (desktop). */
  source: "sample" | "disk";
  loading: boolean;

  select: (id: string) => void;
  patchBuild: (id: string, patch: Partial<Build>) => void;
  setOption: (id: string, key: string, value: string) => void;
  toggleFavorite: (id: string) => void;
  createBuild: (input: NewBuild) => string;
  duplicateBuild: (id: string) => string | null;
  deleteBuild: (id: string) => void;
  syncBuild: (id: string) => void;

  toggleContent: (itemId: string) => void;
  removeContent: (itemId: string) => void;
  updateContent: (itemIds: string[]) => void;
  /** Queue an install of a resolved plan (project + required dependencies). */
  installProjects: (buildId: string, plan: PlanItem[], label: string) => void;

  createBackup: (buildId: string, scope: "full" | "worlds") => void;
  restoreBackup: (id: string) => void;
  deleteBackup: (id: string) => void;

  addSession: (buildId: string, minutes: number, server?: string) => void;
  applyEffect: (effect: JobEffect | undefined) => void;
}

const enqueue = (...a: Parameters<ReturnType<typeof useJobs.getState>["enqueue"]>) => useJobs.getState().enqueue(...a);

export const useApp = create<AppState>()((set, get) => ({
  // Desktop starts empty and fills from disk (native.hydrate); only the preview shows the sample world.
  builds: native ? [] : mock.builds,
  content: native ? [] : mock.content,
  worlds: native ? [] : mock.worlds,
  backups: native ? [] : mock.backups,
  sessions: native ? [] : mock.sessions,
  selectedId: native ? "" : "b-sky",
  java: native ? [] : mock.JAVA_RUNTIMES,
  source: "sample",
  loading: native,

  select: (id) => set({ selectedId: id }),

  patchBuild: (id, patch) => {
    set((s) => ({ builds: s.builds.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
    if (!native || get().source !== "disk") return;
    const keys = Object.keys(patch);
    if (keys.some((k) => ["memoryMB", "jvmArgs", "resolution", "fullscreen", "afterLaunch"].includes(k))) desk.persistBuild(id);
    if (patch.notes !== undefined) desk.persistNotes(id, patch.notes);
    if (patch.name !== undefined || patch.hues !== undefined || patch.tags !== undefined) {
      useLocal.getState().setOverride(id, { name: patch.name, hues: patch.hues, tags: patch.tags });
    }
  },

  setOption: (id, key, value) =>
    set((s) => ({ builds: s.builds.map((b) => (b.id === id ? { ...b, options: { ...b.options, [key]: value } } : b)) })),

  toggleFavorite: (id) => {
    set((s) => ({ builds: s.builds.map((b) => (b.id === id ? { ...b, favorite: !b.favorite } : b)) }));
    const b = get().builds.find((x) => x.id === id);
    if (native && b) useLocal.getState().setOverride(id, { favorite: b.favorite });
  },

  createBuild: (input) => {
    if (native) return desk.createBuild(input);
    const id = uid("b");
    const hue = Math.floor(Math.random() * 360);
    const build: Build = {
      id,
      name: input.name,
      mc: input.mc,
      loader: input.loader,
      loaderVersion: input.loaderVersion,
      kind: input.kind ?? "local",
      guildId: input.guildId,
      status: "installing",
      hues: input.hues ?? [hue, (hue + 70) % 360],
      sizeMB: 0,
      playtimeMin: 0,
      lastPlayed: null,
      createdAt: Date.now(),
      memoryMB: input.memoryMB,
      java: mock.javaFor(input.mc),
      resolution: "1920x1080",
      fullscreen: false,
      jvmArgs: "-XX:+UseG1GC",
      afterLaunch: useUi.getState().prefs.afterLaunch,
      favorite: false,
      tags: input.kind === "guild" ? ["Guild"] : [],
      notes: "",
      options: { fov: "0.25", renderDistance: "12", simulationDistance: "10", guiScale: "3", maxFps: "260", enableVsync: "false" },
    };
    set((s) => ({ builds: [build, ...s.builds], selectedId: id }));
    enqueue({
      kind: input.kind === "guild" ? "sync" : "create",
      title: `Installing ${input.name}`,
      detail: `Minecraft ${input.mc} · ${LOADER_LABEL[input.loader]}${input.loader === "vanilla" ? "" : ` ${input.loaderVersion}`}`,
      totalMB: input.sizeMB ?? 420,
      rate: 0.11,
      buildId: id,
      effect: { type: "build-ready", buildId: id },
      doneMsg: `${input.name} is ready to play`,
    });
    return id;
  },

  duplicateBuild: (id) => {
    if (native) {
      toast({ title: "Duplicating builds is coming next", body: "For now, create a new build and add the same content." });
      return null;
    }
    const src = get().builds.find((b) => b.id === id);
    if (!src) return null;
    const nid = uid("b");
    const copy: Build = {
      ...src,
      id: nid,
      name: `${src.name} (copy)`,
      kind: "local",
      guildId: undefined,
      status: "installing",
      favorite: false,
      playtimeMin: 0,
      lastPlayed: null,
      createdAt: Date.now(),
      tags: src.tags.filter((t) => t !== "Guild"),
    };
    set((s) => ({
      builds: [copy, ...s.builds],
      content: [...s.content, ...s.content.filter((c) => c.buildId === id).map((c) => ({ ...c, id: uid("c"), buildId: nid }))],
    }));
    enqueue({
      kind: "create",
      title: `Duplicating ${src.name}`,
      detail: `${size(src.sizeMB)} · personal copy`,
      totalMB: src.sizeMB,
      rate: 0.3,
      buildId: nid,
      effect: { type: "build-ready", buildId: nid },
      doneMsg: `${copy.name} is ready`,
    });
    return nid;
  },

  deleteBuild: (id) => {
    if (native) {
      const b = get().builds.find((x) => x.id === id);
      toast({
        title: "Deleting builds from CultForge is coming next",
        body: "You can remove its folder by hand for now.",
        action: b?.location ? { label: "Open folder", run: () => void desk.openFolder(b.location!) } : undefined,
      });
      return;
    }
    const s = get();
    const build = s.builds.find((b) => b.id === id);
    if (!build) return;
    const snapshot = {
      builds: s.builds,
      content: s.content,
      worlds: s.worlds,
      backups: s.backups,
      selectedId: s.selectedId,
    };
    const rest = s.builds.filter((b) => b.id !== id);
    set({
      builds: rest,
      content: s.content.filter((c) => c.buildId !== id),
      worlds: s.worlds.filter((w) => w.buildId !== id),
      selectedId: s.selectedId === id ? (rest[0]?.id ?? "") : s.selectedId,
    });
    toast({
      title: `Deleted ${build.name}`,
      body: "Worlds and backups go to the recycle bin.",
      action: { label: "Undo", run: () => set(snapshot) },
    });
  },

  syncBuild: (id) => {
    const b = get().builds.find((x) => x.id === id);
    const release = useGuilds.getState().releases.find((r) => (native ? guildInstanceId(r.guildId, r.id) === id : r.buildId === id) && r.guildId === b?.guildId);
    if (release) useGuilds.getState().installRelease(release.id, { reinstall: true });
    else toast({ title: "This guild build isn't in your guilds' catalogs", body: "It may have been unpublished, or you left the guild.", tone: "warn" });
  },

  toggleContent: (itemId) => {
    if (native) return void desk.toggleContent(itemId);
    set((s) => ({ content: s.content.map((c) => (c.id === itemId ? { ...c, enabled: !c.enabled } : c)) }));
  },

  removeContent: (itemId) => {
    if (native) return desk.revealContent(itemId);
    const item = get().content.find((c) => c.id === itemId);
    if (!item) return;
    const before = get().content;
    set((s) => ({ content: s.content.filter((c) => c.id !== itemId) }));
    toast({ title: `Removed ${item.name}`, action: { label: "Undo", run: () => set({ content: before }) } });
  },

  updateContent: (itemIds) => {
    if (!itemIds.length) return;
    // Desktop has no in-place content updater yet: say so instead of pretending.
    if (native) return void toast({ title: "Updating mods in place isn't available yet", body: "Install the new version from the Store; the old file stays until you remove it.", tone: "warn" });
    const items = get().content.filter((c) => itemIds.includes(c.id));
    const build = get().builds.find((b) => b.id === items[0]?.buildId);
    enqueue({
      kind: "update",
      title: items.length === 1 ? `Updating ${items[0].name}` : `Updating ${plural(items.length, "item")}`,
      detail: build ? `In ${build.name}` : "",
      totalMB: items.reduce((a, c) => a + c.sizeKB / 1024, 0),
      rate: 0.35,
      buildId: build?.id,
      effect: { type: "content-updated", itemIds },
      doneMsg: items.length === 1 ? `${items[0].name} updated to ${items[0].update}` : `${plural(items.length, "update")} installed`,
    });
  },

  installProjects: (buildId, plan, label) => {
    if (native) return desk.installPlan(buildId, plan, label);
    const build = get().builds.find((b) => b.id === buildId);
    const items: NewContent[] = plan
      .filter((x) => x.project.kind !== "modpack")
      .map(({ project: p, version: v }) => ({
        projectId: p.id,
        kind: p.kind === "modpack" ? "mod" : p.kind,
        name: p.title,
        author: p.author,
        version: (v?.name ?? "1.0.0").split("+")[0],
        sizeKB: v?.sizeKB ?? 1000,
        hue: p.hue,
      }));
    enqueue({
      kind: "install",
      title: label,
      detail: build ? `Into ${build.name}${items.length > 1 ? ` · ${plural(items.length, "file")}` : ""}` : "",
      totalMB: Math.max(0.2, items.reduce((a, x) => a + x.sizeKB / 1024, 0)),
      rate: 0.32,
      buildId,
      effect: { type: "content-installed", buildId, items },
      doneMsg: `${label.replace(/^Installing /, "")} installed into ${build?.name ?? "your build"}`,
    });
  },

  createBackup: (buildId, scope) => {
    if (native) return void desk.createBackup(buildId, scope);
    const b = get().builds.find((x) => x.id === buildId);
    if (!b) return;
    const mb = scope === "full" ? b.sizeMB : get().worlds.filter((w) => w.buildId === buildId).reduce((a, w) => a + w.sizeMB, 0);
    enqueue({
      kind: "backup",
      title: `Backup · ${b.name}`,
      detail: `${scope === "full" ? "Full backup" : "Worlds only"} · ${size(mb)}`,
      totalMB: mb,
      rate: 0.28,
      buildId,
      effect: { type: "backup-created", buildId, scope },
      doneMsg: `Backed up ${b.name}`,
    });
  },

  restoreBackup: (id) => {
    if (native) return void desk.restoreBackup(id);
    const bk = get().backups.find((x) => x.id === id);
    const b = get().builds.find((x) => x.id === bk?.buildId);
    if (!bk || !b) return;
    enqueue({
      kind: "restore",
      title: `Restoring ${b.name}`,
      detail: `${bk.label} · ${size(bk.sizeMB)}`,
      totalMB: bk.sizeMB,
      rate: 0.3,
      buildId: b.id,
      doneMsg: `${b.name} restored to "${bk.label}"`,
    });
  },

  deleteBackup: (id) => {
    if (native) return desk.deleteBackup(id);
    const before = get().backups;
    set((s) => ({ backups: s.backups.filter((b) => b.id !== id) }));
    toast({ title: "Backup deleted", action: { label: "Undo", run: () => set({ backups: before }) } });
  },

  addSession: (buildId, minutes, server) =>
    set((s) => ({
      sessions: [...s.sessions, { id: uid("s"), buildId, startedAt: Date.now() - minutes * 60_000, minutes, server }],
      builds: s.builds.map((b) => (b.id === buildId ? { ...b, playtimeMin: b.playtimeMin + minutes, lastPlayed: Date.now() } : b)),
    })),

  applyEffect: (effect) => {
    if (!effect) return;
    switch (effect.type) {
      case "build-ready":
        set((s) => ({
          builds: s.builds.map((b) =>
            b.id === effect.buildId
              ? {
                  ...b,
                  status: "ready",
                  sizeMB: b.sizeMB || Math.round(380 + Math.random() * 400),
                  releaseVersion: b.kind === "guild" ? (useGuilds.getState().releases.find((r) => r.buildId === b.id)?.version ?? b.releaseVersion) : b.releaseVersion,
                  guildSync: undefined,
                }
              : b,
          ),
        }));
        break;
      case "content-installed": {
        const existing = new Set(get().content.filter((c) => c.buildId === effect.buildId).map((c) => c.projectId));
        const add: ContentItem[] = effect.items
          .filter((x) => !x.projectId || !existing.has(x.projectId))
          .map((x) => ({ ...x, id: uid("c"), buildId: effect.buildId, enabled: true }));
        set((s) => ({ content: [...s.content, ...add] }));
        break;
      }
      case "content-updated":
        set((s) => ({
          content: s.content.map((c) => (effect.itemIds.includes(c.id) && c.update ? { ...c, version: c.update, update: undefined } : c)),
        }));
        set((s) => ({
          builds: s.builds.map((b) =>
            b.status === "update" && !s.content.some((c) => c.buildId === b.id && c.update) ? { ...b, status: "ready" } : b,
          ),
        }));
        break;
      case "backup-created": {
        const b = get().builds.find((x) => x.id === effect.buildId);
        if (!b) break;
        const mb =
          effect.scope === "full" ? b.sizeMB : get().worlds.filter((w) => w.buildId === b.id).reduce((a, w) => a + w.sizeMB, 0);
        set((s) => ({
          backups: [
            { id: uid("bk"), buildId: b.id, createdAt: Date.now(), sizeMB: mb, scope: effect.scope, label: "Manual backup" },
            ...s.backups,
          ],
        }));
        break;
      }
      case "java-installed":
        break;
    }
  },
}));

/** Builds sorted for display: favorites first, then most recently played. */
export function sortBuilds(builds: Build[]): Build[] {
  return [...builds].sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) || (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt),
  );
}
