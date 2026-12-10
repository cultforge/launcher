import { create } from "zustand";
import * as modrinth from "@/backend/modrinth";
import { native } from "@/backend/tauri";
import { projects as sampleProjects } from "@/data/mock";
import type { Build, PlanItem, ProjectKind, StoreProject } from "@/data/types";
import { isInstalled, versionFits } from "@/lib/compat";
import { LOADER_LABEL } from "@/lib/format";

/**
 * Every Store project the launcher has seen, keyed by id. Live Modrinth results
 * land here. The browser preview also starts with the bundled sample catalog;
 * the desktop app only ever holds real Modrinth projects.
 */
interface CatalogState {
  byId: Record<string, StoreProject>;
  categories: Partial<Record<ProjectKind, string[]>>;
  put: (ps: StoreProject[]) => void;
}

export const useCatalog = create<CatalogState>()((set) => ({
  byId: native ? {} : Object.fromEntries(sampleProjects.map((p) => [p.id, { ...p, source: "sample" as const, detailed: true }])),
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

const buildLabel = (b: Build) => `${LOADER_LABEL[b.loader]} ${b.mc}`;

function pickVersion(p: StoreProject, b: Build) {
  return p.versions.find((v) => v.channel === "release" && versionFits(v, p, b)) ?? p.versions.find((v) => versionFits(v, p, b));
}

/**
 * The project plus every required dependency the build doesn't have yet, each
 * pinned to the newest version that fits the build. Throws a readable error
 * when something has no compatible version.
 */
export async function resolvePlan(root: StoreProject, build: Build, installed: Set<string>): Promise<PlanItem[]> {
  const out: PlanItem[] = [];
  const seen = new Set<string>();
  const queue: { id: string; requiredBy?: string }[] = [{ id: root.id }];

  while (queue.length) {
    const { id, requiredBy } = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);

    const p = root.source === "modrinth" ? await loadDetail(id) : getProject(id);
    if (!p) continue;
    if (requiredBy && isInstalled(installed, p)) continue;

    const version = p.source === "modrinth" ? pickVersion(p, build) : (p.versions.find((v) => v.mc.includes(build.mc)) ?? p.versions[0]);
    if (!version) {
      throw new Error(requiredBy ? `${p.title}, which ${requiredBy} needs, has no version for ${buildLabel(build)}.` : `${p.title} has no version for ${buildLabel(build)}.`);
    }
    out.push({ project: p, version, requiredBy });
    for (const dep of p.source === "modrinth" ? (version.deps ?? []) : p.deps) if (!seen.has(dep)) queue.push({ id: dep, requiredBy: p.title });
  }
  return out;
}
