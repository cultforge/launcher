import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { Backup, Build, ContentItem, JavaRuntime, Loader, PlanItem, Session, World } from "@/data/types";
import { desktopOnly } from "@/lib/instanceActions";
import { uid } from "@/lib/rng";
import { useLocal } from "./local";
import * as desk from "./native";
import { toast } from "./ui";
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
  /** "disk" once the desktop app has read the builds (the browser preview has none). */
  source: "none" | "disk";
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
}

export const useApp = create<AppState>()((set, get) => ({
  // Starts empty and fills from disk (native.hydrate); the browser preview stays empty.
  builds: [],
  content: [],
  worlds: [],
  backups: [],
  sessions: [],
  selectedId: "",
  java: [],
  source: "none",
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
    desktopOnly("Creating builds");
    return "";
  },

  duplicateBuild: () => {
    if (native) {
      toast({ title: "Duplicating builds is coming next", body: "For now, create a new build and add the same content." });
      return null;
    }
    desktopOnly("Duplicating builds");
    return null;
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
    desktopOnly("Deleting builds");
  },

  syncBuild: (id) => {
    const b = get().builds.find((x) => x.id === id);
    const release = useGuilds.getState().releases.find((r) => guildInstanceId(r.guildId, r.id) === id && r.guildId === b?.guildId);
    if (release) useGuilds.getState().installRelease(release.id, { reinstall: true });
    else toast({ title: "This guild build isn't in your guilds' catalogs", body: "It may have been unpublished, or you left the guild.", tone: "warn" });
  },

  toggleContent: (itemId) => {
    if (native) return void desk.toggleContent(itemId);
    desktopOnly("Changing content");
  },

  removeContent: (itemId) => {
    if (native) return desk.revealContent(itemId);
    desktopOnly("Removing content");
  },

  updateContent: (itemIds) => {
    if (!itemIds.length) return;
    // Desktop has no in-place content updater yet: say so instead of pretending.
    if (native) return void toast({ title: "Updating mods in place isn't available yet", body: "Install the new version from the Store; the old file stays until you remove it.", tone: "warn" });
    desktopOnly("Updating content");
  },

  installProjects: (buildId, plan, label) => {
    if (native) return desk.installPlan(buildId, plan, label);
    desktopOnly("Installing");
  },

  createBackup: (buildId, scope) => {
    if (native) return void desk.createBackup(buildId, scope);
    desktopOnly("Backups");
  },

  restoreBackup: (id) => {
    if (native) return void desk.restoreBackup(id);
    desktopOnly("Backups");
  },

  deleteBackup: (id) => {
    if (native) return desk.deleteBackup(id);
    desktopOnly("Backups");
  },

  addSession: (buildId, minutes, server) =>
    set((s) => ({
      sessions: [...s.sessions, { id: uid("s"), buildId, startedAt: Date.now() - minutes * 60_000, minutes, server }],
      builds: s.builds.map((b) => (b.id === buildId ? { ...b, playtimeMin: b.playtimeMin + minutes, lastPlayed: Date.now() } : b)),
    })),
}));

/** Builds sorted for display: favorites first, then most recently played. */
export function sortBuilds(builds: Build[]): Build[] {
  return [...builds].sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) || (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt),
  );
}
