import { create } from "zustand";
import * as modrinth from "@/backend/modrinth";
import { nb } from "@/backend/native";
import { native } from "@/backend/tauri";
import type { Build, PlanItem, ProjectKind, StoreProject } from "@/data/types";
import { resolveDeps, VERSION_DEP, type DepSource } from "@/lib/deps";
import { useApp } from "./app";

/**
 * Every Store project the launcher has seen, keyed by id. Live Modrinth results
 * land here.
 */
interface CatalogState {
  byId: Record<string, StoreProject>;
  categories: Partial<Record<ProjectKind, string[]>>;
  put: (ps: StoreProject[]) => void;
}

export const useCatalog = create<CatalogState>()((set) => ({
  byId: {},
  categories: {},
  put: (ps) =>
    set((s) => {
      const byId = { ...s.byId };
      for (const p of ps) {
        const prev = byId[p.id];
        // A search hit never replaces a project whose details were already fetched.
        byId[p.id] = prev?.detailed && !p.detailed ? { ...prev, downloads: p.downloads, follows: p.follows } : p;
      }
      return { byId };
    }),
}));

export const getProject = (id: string | undefined) => (id ? useCatalog.getState().byId[id] : undefined);

const inflight = new Map<string, Promise<StoreProject>>();

/** Fetch body and versions for a project (once), keeping the kind it was found under. */
export function loadDetail(id: string): Promise<StoreProject> {
  const cached = getProject(id);
  if (cached?.detailed) return Promise.resolve(cached);
  const running = inflight.get(id);
  if (running) return running;
  const p = modrinth
    .project(id, cached?.kind)
    .then((full) => {
      useCatalog.getState().put([full]);
      return full;
    })
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

export async function loadCategories(kind: ProjectKind): Promise<string[]> {
  const have = useCatalog.getState().categories[kind];
  if (have) return have;
  const list = await modrinth.categories(kind);
  useCatalog.setState((s) => ({ categories: { ...s.categories, [kind]: list } }));
  return list;
}

const source: DepSource = {
  project: (id) => loadDetail(id),
  projectsOfVersions: async (ids) => new Map([...(await modrinth.versionsByIds(ids))].map(([vid, v]) => [vid, v.projectId])),
};

/**
 * The project plus every required dependency the build doesn't have yet
 * (recursively), each pinned to the newest version that fits the build.
 * Throws a readable error naming the mod that needed what failed.
 */
export async function resolvePlan(root: StoreProject, build: Pick<Build, "id" | "mc" | "loader">, installed: Set<string>): Promise<PlanItem[]> {
  const known = await knownProjectIds(build.id);
  return resolveDeps([{ id: root.id }], build, known.length ? new Set([...installed, ...known]) : installed, source);
}

/** Resolve dependencies only (the Release studio's list): `queue` entries carry who needs them. */
export const resolveMissing = (queue: { id: string; requiredBy: string }[], target: Pick<Build, "mc" | "loader">, have: Set<string>) => resolveDeps(queue, target, have, source);

/** Required project ids of each version id (bulk; "v:" deps mapped to projects). */
export async function needsOfVersions(versionIds: string[]): Promise<Map<string, string[]>> {
  const got = await modrinth.versionsByIds(versionIds);
  const vonly = [...got.values()].flatMap((v) => (v.version.deps ?? []).filter((d) => d.startsWith(VERSION_DEP)).map((d) => d.slice(VERSION_DEP.length)));
  const mapped = vonly.length ? await modrinth.versionsByIds(vonly) : new Map<string, { projectId: string }>();
  return new Map(
    [...got].map(([vid, v]) => [vid, (v.version.deps ?? []).map((d) => (d.startsWith(VERSION_DEP) ? mapped.get(d.slice(VERSION_DEP.length))?.projectId : d)).filter((d): d is string => !!d)]),
  );
}

/*
 * Files on disk carry no project ids, and name matching misses renamed jars
 * ("cloth-config-11.1.jar" is Cloth Config API), so a dependency already in the
 * build was downloaded again next to the old file: two copies, and the game
 * refuses to start. Hash the build's files once and ask Modrinth what they are.
 */
const fileIds = new Map<string, string | null>(); // "<path>|<size>" → project id (null: not on Modrinth)

async function knownProjectIds(buildId: string): Promise<string[]> {
  if (!native) return [];
  const files = useApp.getState().content.filter((c) => c.buildId === buildId && c.path);
  const todo = files.filter((c) => !fileIds.has(`${c.path}|${c.sizeKB}`));
  if (todo.length) {
    const hashed: { key: string; sha512: string }[] = [];
    for (let i = 0; i < todo.length; i += 8) {
      await Promise.all(
        todo.slice(i, i + 8).map(async (c) => {
          const h = await nb.hashFile(c.path!).catch(() => null);
          if (h?.sha512) hashed.push({ key: `${c.path}|${c.sizeKB}`, sha512: h.sha512.toLowerCase() });
        }),
      );
    }
    try {
      const found = await modrinth.versionsByHash(hashed.map((h) => h.sha512));
      for (const h of hashed) fileIds.set(h.key, found.get(h.sha512)?.projectId ?? null);
    } catch {
      /* Modrinth unreachable: fall back to name matching this time */
    }
  }
  return files.map((c) => fileIds.get(`${c.path}|${c.sizeKB}`)).filter((x): x is string => !!x);
}
