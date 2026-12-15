/**
 * Install plans with every required dependency, recursively, each pinned to
 * the newest version that fits the target. Pure: Modrinth lookups come in
 * through `DepSource`, so the Store, the Release studio and the tests share it.
 */
import type { Build, Loader, PlanItem, ProjectVersion, StoreProject } from "@/data/types";

export type Target = Pick<Build, "mc" | "loader">;

/** Deps that name only a version (Modrinth sends project_id null) are kept as "v:<version id>". */
export const VERSION_DEP = "v:";

export interface DepSource {
  /** A project with its versions (throws when Modrinth can't be reached). */
  project(id: string): Promise<StoreProject | undefined>;
  /** Project id of each version id that Modrinth knows. */
  projectsOfVersions(versionIds: string[]): Promise<Map<string, string>>;
}

/** Loaders whose mods run on the target: Quilt runs Fabric mods; NeoForge for 1.20.1 still runs Forge mods. */
export function runsOn(b: Target): Loader[] {
  if (b.loader === "quilt") return ["quilt", "fabric"];
  if (b.loader === "neoforge" && b.mc === "1.20.1") return ["neoforge", "forge"];
  return [b.loader];
}

/** Does this exact version run on the target? */
export function versionFits(v: ProjectVersion, p: Pick<StoreProject, "kind">, b: Target): boolean {
  if (!v.mc.includes(b.mc)) return false;
  // A data pack project often ships its mod jar as well (Terralith): only the data pack build fits.
  if (p.kind === "datapack") return !!v.datapack;
  if (p.kind !== "mod") return true;
  return runsOn(b).some((l) => v.loaders.includes(l));
}

export function isInstalled(keys: Set<string>, p: Pick<StoreProject, "id" | "slug" | "title">): boolean {
  return keys.has(p.id) || (!!p.slug && keys.has(p.slug)) || keys.has(`name:${p.title.trim().toLowerCase()}`);
}

export function pickVersion(p: StoreProject, b: Target): ProjectVersion | undefined {
  return p.versions.find((v) => v.channel === "release" && versionFits(v, p, b)) ?? p.versions.find((v) => versionFits(v, p, b));
}

const label = (b: Target) => `${b.loader === "neoforge" ? "NeoForge" : b.loader.charAt(0).toUpperCase() + b.loader.slice(1)} ${b.mc}`;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Resolve `queue` (roots without `requiredBy`, dependencies with it) into a plan.
 * Projects in `installed` (ids, slugs or "name:<title>") are skipped when they're
 * only needed as a dependency. Every failure names the mod that needed it.
 */
export async function resolveDeps(queue: { id: string; requiredBy?: string }[], target: Target, installed: Set<string>, src: DepSource): Promise<PlanItem[]> {
  const out: PlanItem[] = [];
  const seen = new Set<string>();
  const todo = [...queue];
  while (todo.length) {
    const next = todo.shift()!;
    const { requiredBy } = next;
    let id = next.id;
    if (id.startsWith(VERSION_DEP)) {
      const vid = id.slice(VERSION_DEP.length);
      let pid: string | undefined;
      try {
        pid = (await src.projectsOfVersions([vid])).get(vid);
      } catch (e) {
        throw new Error(`Couldn't look up a dependency of ${requiredBy ?? "this mod"}: ${msg(e)}`);
      }
      if (!pid) throw new Error(`${requiredBy ?? "This mod"} needs a file that isn't on Modrinth any more (version ${vid}).`);
      id = pid;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (requiredBy && installed.has(id)) continue;

    let p: StoreProject | undefined;
    try {
      p = await src.project(id);
    } catch (e) {
      throw new Error(requiredBy ? `Couldn't look up a dependency of ${requiredBy}: ${msg(e)}` : msg(e));
    }
    if (!p) {
      if (requiredBy) throw new Error(`${requiredBy} needs a project that isn't on Modrinth (${id}).`);
      continue;
    }
    if (requiredBy && isInstalled(installed, p)) continue;

    const version = pickVersion(p, target);
    if (!version) throw new Error(requiredBy ? `${p.title}, which ${requiredBy} needs, has no version for ${label(target)}.` : `${p.title} has no version for ${label(target)}.`);
    const item: PlanItem = { project: p, version, requiredBy, needs: [] };
    out.push(item);
    // Map version-only deps to projects now, so `needs` is always project ids.
    const vids = (version.deps ?? []).filter((d) => d.startsWith(VERSION_DEP)).map((d) => d.slice(VERSION_DEP.length));
    let byVersion = new Map<string, string>();
    if (vids.length) {
      try {
        byVersion = await src.projectsOfVersions(vids);
      } catch (e) {
        throw new Error(`Couldn't look up a dependency of ${p.title}: ${msg(e)}`);
      }
    }
    for (const d of version.deps ?? []) {
      const dep = d.startsWith(VERSION_DEP) ? byVersion.get(d.slice(VERSION_DEP.length)) : d;
      if (!dep) throw new Error(`${p.title} needs a file that isn't on Modrinth any more (version ${d.slice(VERSION_DEP.length)}).`);
      item.needs!.push(dep);
      if (!seen.has(dep)) todo.push({ id: dep, requiredBy: p.title });
    }
  }
  // Modrinth's "incompatible" dependencies: refuse rather than install a crash.
  const titles = new Map(out.map((x) => [x.project.id, x.project.title]));
  for (const x of out) {
    for (const c of x.version?.conflicts ?? []) {
      if (titles.has(c) || installed.has(c)) throw new Error(`${x.project.title} can't run alongside ${titles.get(c) ?? "a mod that's already there"}.`);
    }
  }
  return out;
}

/** Required project ids of `needs` that no entry of `have` covers (by project id). */
export function missingDeps(list: { projectId?: string; name: string; needs?: string[] }[]): { id: string; requiredBy: string }[] {
  const have = new Set(list.map((r) => r.projectId).filter(Boolean));
  const out = new Map<string, string>();
  for (const r of list) for (const d of r.needs ?? []) if (!have.has(d) && !out.has(d)) out.set(d, r.name);
  return [...out].map(([id, requiredBy]) => ({ id, requiredBy }));
}

/**
 * What a local build file is in a release. A file whose Modrinth version is data-pack only, or a
 * `.zip` sitting in mods/, is a data pack: publishing it as a mod put Terralith in a release twice.
 */
export function localKind<K extends string>(kind: K, fileName: string, loaders: string[]): K | "datapack" {
  if (loaders.length && loaders.every((l) => l === "datapack")) return "datapack";
  if (kind === "mod" && /\.zip(\.jar)?$/i.test(fileName)) return "datapack";
  return kind;
}
