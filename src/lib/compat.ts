import type { Build, ContentItem, ProjectVersion, StoreProject } from "@/data/types";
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
    if (!loaderOk) return { ok: false, reason: p.loaders.length ? `${p.loaders.map((l) => LOADER_LABEL[l]).join(" / ")} only` : "Unknown loader" };
  }
  if (p.kind === "shader" && b.loader === "vanilla") return { ok: true, reason: "Needs Iris to render" };
  if (!p.mc.includes(b.mc)) return { ok: false, reason: `No ${b.mc} version` };
  return { ok: true };
}

/** Does this exact version run in this build? */
export function versionFits(v: ProjectVersion, p: StoreProject, b: Build): boolean {
  if (!v.mc.includes(b.mc)) return false;
  if (p.kind !== "mod") return true;
  return v.loaders.includes(b.loader) || (b.loader === "quilt" && v.loaders.includes("fabric"));
}

const nameKey = (name: string) => `name:${name.trim().toLowerCase()}`;

/**
 * Keys for everything already in a build. Content is matched by project id,
 * and by name as a fallback for files that were added by hand.
 */
export function installedIds(buildId: string | undefined, content: ContentItem[]): Set<string> {
  const keys = new Set<string>();
  for (const c of content) {
    if (c.buildId !== buildId) continue;
    if (c.projectId) keys.add(c.projectId);
    keys.add(nameKey(c.name));
  }
  return keys;
}

export function isInstalled(keys: Set<string>, p: StoreProject): boolean {
  return keys.has(p.id) || (!!p.slug && keys.has(p.slug)) || keys.has(nameKey(p.title));
}
