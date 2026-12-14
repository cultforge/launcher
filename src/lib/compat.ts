import type { Build, ContentItem, StoreProject } from "@/data/types";
import { LOADER_LABEL } from "./format";

import { runsOn } from "./deps";

export { isInstalled, versionFits } from "./deps";

export interface Compat {
  ok: boolean;
  reason?: string;
}

/** Can this Store project go into this build (or a release studio list on that runtime)? */
export function compat(p: StoreProject, b: Pick<Build, "kind" | "mc" | "loader"> | undefined): Compat {
  if (!b) return { ok: false, reason: "Pick a build" };
  if (p.kind === "modpack") return { ok: true };
  if (b.kind === "guild") return { ok: false, reason: "Managed by guild" };
  if (p.kind === "mod") {
    if (b.loader === "vanilla") return { ok: false, reason: "Needs a mod loader" };
    const loaderOk = runsOn(b).some((l) => p.loaders.includes(l));
    if (!loaderOk) return { ok: false, reason: p.loaders.length ? `${p.loaders.map((l) => LOADER_LABEL[l]).join(" / ")} only` : "Unknown loader" };
  }
  if (p.kind === "shader" && b.loader === "vanilla") return { ok: true, reason: "Needs Iris to render" };
  if (!p.mc.includes(b.mc)) return { ok: false, reason: `No ${b.mc} version` };
  return { ok: true };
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
