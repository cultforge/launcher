import type { Build, ContentItem, StoreProject } from "@/data/types";
import { projects } from "@/data/mock";
import { LOADER_LABEL } from "./format";

export interface Compat {
  ok: boolean;
  reason?: string;
}

/** Can this Store project go into this build? */
export function compat(p: StoreProject, b: Build | undefined): Compat {
  if (!b) return { ok: false, reason: "Pick a build" };
  if (p.kind === "modpack") return { ok: true };
  if (b.kind === "guild") return { ok: false, reason: "Managed by guild" };
  if (p.kind === "mod") {
    if (b.loader === "vanilla") return { ok: false, reason: "Needs a mod loader" };
    const loaderOk = p.loaders.includes(b.loader) || (b.loader === "quilt" && p.loaders.includes("fabric"));
    if (!loaderOk) return { ok: false, reason: `${p.loaders.map((l) => LOADER_LABEL[l]).join(" / ")} only` };
  }
  if (p.kind === "shader" && b.loader === "vanilla") return { ok: true, reason: "Needs Iris to render" };
  if (!p.mc.includes(b.mc)) return { ok: false, reason: `No ${b.mc} version` };
  return { ok: true };
}

export function installedIds(buildId: string | undefined, content: ContentItem[]): Set<string> {
  return new Set(content.filter((c) => c.buildId === buildId && c.projectId).map((c) => c.projectId!));
}

/** The project plus any required dependencies not already in the build. */
export function installPlan(p: StoreProject, installed: Set<string>): StoreProject[] {
  const out: StoreProject[] = [];
  const seen = new Set<string>();
  const walk = (proj: StoreProject) => {
    if (seen.has(proj.id)) return;
    seen.add(proj.id);
    for (const d of proj.deps) {
      const dep = projects.find((x) => x.id === d);
      if (dep && !installed.has(dep.id)) walk(dep);
    }
    out.push(proj);
  };
  walk(p);
  return out;
}

export function projectById(id: string | undefined): StoreProject | undefined {
  return projects.find((p) => p.id === id);
}
