/**
 * Build groups on the Play page: your own named groups (drag a build onto a
 * group, or use "Move to group") plus automatic grouping by loader, Minecraft
 * version or guild. Stored locally; part of the settings backup.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Build } from "@/data/types";
import { LOADER_LABEL } from "@/lib/format";
import { uid } from "@/lib/rng";
import { registerBundlePart } from "@/lib/settingsBundle";

export type GroupBy = "custom" | "loader" | "version" | "source" | "none";
export type SortBy = "recent" | "name" | "playtime" | "created";
export type LibraryView = "grid" | "list";

export interface BuildGroup {
  id: string;
  name: string;
  hue: number;
  buildIds: string[];
}

interface GroupState {
  groups: BuildGroup[];
  collapsed: string[];
  groupBy: GroupBy;
  sortBy: SortBy;
  view: LibraryView;
  createGroup: (name: string, buildIds?: string[]) => string;
  renameGroup: (id: string, name: string) => void;
  recolorGroup: (id: string, hue: number) => void;
  deleteGroup: (id: string) => void;
  moveBuild: (buildId: string, groupId: string | null) => void;
  moveGroup: (id: string, dir: -1 | 1) => void;
  toggleCollapsed: (key: string) => void;
  set: (p: Partial<Pick<GroupState, "groupBy" | "sortBy" | "view">>) => void;
}

const HUES = [268, 200, 150, 30, 330, 90, 0, 240];

export const useBuildGroups = create<GroupState>()(
  persist(
    (set, get) => ({
      groups: [],
      collapsed: [],
      groupBy: "custom",
      sortBy: "recent",
      view: "grid",
      createGroup: (name, buildIds = []) => {
        const id = uid("grp");
        set((s) => ({
          groups: [
            ...s.groups.map((g) => ({ ...g, buildIds: g.buildIds.filter((b) => !buildIds.includes(b)) })),
            { id, name: name.trim() || "New group", hue: HUES[s.groups.length % HUES.length], buildIds },
          ],
        }));
        return id;
      },
      renameGroup: (id, name) => set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, name: name.trim() || g.name } : g)) })),
      recolorGroup: (id, hue) => set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, hue } : g)) })),
      deleteGroup: (id) => set((s) => ({ groups: s.groups.filter((g) => g.id !== id) })),
      moveBuild: (buildId, groupId) =>
        set((s) => ({
          groups: s.groups.map((g) => {
            const rest = g.buildIds.filter((b) => b !== buildId);
            return g.id === groupId ? { ...g, buildIds: [...rest, buildId] } : { ...g, buildIds: rest };
          }),
        })),
      moveGroup: (id, dir) => {
        const gs = [...get().groups];
        const i = gs.findIndex((g) => g.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= gs.length) return;
        [gs[i], gs[j]] = [gs[j], gs[i]];
        set({ groups: gs });
      },
      toggleCollapsed: (key) => set((s) => ({ collapsed: s.collapsed.includes(key) ? s.collapsed.filter((k) => k !== key) : [...s.collapsed, key] })),
      set: (p) => set(p),
    }),
    { name: "cultforge.gen3.build-groups" },
  ),
);

registerBundlePart({
  id: "buildGroups",
  label: "Build groups",
  export: () => {
    const { groups, collapsed, groupBy, sortBy, view } = useBuildGroups.getState();
    return { groups, collapsed, groupBy, sortBy, view };
  },
  import: (v) => {
    useBuildGroups.setState(v as Partial<GroupState>);
  },
});

export function sortWith(builds: Build[], by: SortBy): Build[] {
  const arr = [...builds];
  switch (by) {
    case "name":
      return arr.sort((a, b) => a.name.localeCompare(b.name));
    case "playtime":
      return arr.sort((a, b) => b.playtimeMin - a.playtimeMin);
    case "created":
      return arr.sort((a, b) => b.createdAt - a.createdAt);
    default:
      return arr.sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt));
  }
}

export interface Section {
  key: string;
  title: string;
  hue?: number;
  /** Set for a custom group (editable, droppable). */
  group?: BuildGroup;
  builds: Build[];
}

const mcKey = (v: string) =>
  v
    .split(".")
    .slice(0, 2)
    .map((n) => n.padStart(3, "0"))
    .join(".");

/** Splits builds into sections for the chosen grouping. */
export function sectionsFor(builds: Build[], by: GroupBy, groups: BuildGroup[], guildName: (id?: string) => string): Section[] {
  if (by === "none") return [{ key: "all", title: "All builds", builds }];
  if (by === "custom") {
    const known = new Set(builds.map((b) => b.id));
    const placed = new Set<string>();
    const out: Section[] = groups.map((g) => {
      const list = builds.filter((b) => g.buildIds.includes(b.id) && known.has(b.id));
      list.forEach((b) => placed.add(b.id));
      return { key: g.id, title: g.name, hue: g.hue, group: g, builds: list };
    });
    out.push({ key: "ungrouped", title: groups.length ? "Not in a group" : "All builds", builds: builds.filter((b) => !placed.has(b.id)) });
    return out;
  }
  const map = new Map<string, Section>();
  for (const b of builds) {
    const [key, title] =
      by === "loader" ? [b.loader, LOADER_LABEL[b.loader]] : by === "version" ? [mcKey(b.mc), `Minecraft ${b.mc.split(".").slice(0, 2).join(".")}`] : b.kind === "guild" ? [`g:${b.guildId}`, guildName(b.guildId)] : ["personal", "Personal"];
    if (!map.has(key)) map.set(key, { key: `${by}:${key}`, title, builds: [] });
    map.get(key)!.builds.push(b);
  }
  const list = [...map.values()];
  if (by === "version") list.sort((a, b) => b.key.localeCompare(a.key));
  else list.sort((a, b) => b.builds.length - a.builds.length);
  return list;
}
