/**
 * Release studio maths: compare what a local build ships with the guild's last
 * release, suggest the next version and draft a changelog. Pure functions.
 */
import type { ReleaseRef, ReleaseRefKind } from "@/data/types";

export interface RefChange {
  kind: ReleaseRefKind;
  name: string;
  from?: string;
  to?: string;
}

export interface ReleaseDiff {
  added: RefChange[];
  removed: RefChange[];
  updated: RefChange[];
  same: number;
}

export type Bump = "patch" | "minor" | "major";

const low = (s?: string) => (s ?? "").trim().toLowerCase();

/** Ids a ref can be known by (servers store either the slug or the project id). */
function idsOf(r: ReleaseRef): string[] {
  return [low(r.projectId), low(r.slug), `name:${low(r.name)}`].filter((x) => x && x !== "name:");
}

export function diffRelease(prev: ReleaseRef[], next: ReleaseRef[]): ReleaseDiff {
  const index = new Map<string, ReleaseRef>();
  for (const r of prev) for (const id of idsOf(r)) if (!index.has(`${r.kind}/${id}`)) index.set(`${r.kind}/${id}`, r);
  const matched = new Set<ReleaseRef>();
  const out: ReleaseDiff = { added: [], removed: [], updated: [], same: 0 };
  for (const r of next) {
    const hit = idsOf(r)
      .map((id) => index.get(`${r.kind}/${id}`))
      .find((x): x is ReleaseRef => !!x && !matched.has(x));
    if (!hit) {
      out.added.push({ kind: r.kind, name: r.name, to: r.version });
      continue;
    }
    matched.add(hit);
    const changed =
      (hit.versionId && r.versionId ? hit.versionId !== r.versionId : false) ||
      (hit.sha512 && r.sha512 ? low(hit.sha512) !== low(r.sha512) : false) ||
      (!hit.versionId && !hit.sha512 && !!hit.version && !!r.version && hit.version !== "latest" && hit.version !== r.version);
    if (changed) out.updated.push({ kind: r.kind, name: r.name, from: hit.version, to: r.version });
    else out.same++;
  }
  for (const r of prev) if (!matched.has(r)) out.removed.push({ kind: r.kind, name: r.name, from: r.version });
  const byName = (a: RefChange, b: RefChange) => a.name.localeCompare(b.name);
  out.added.sort(byName);
  out.removed.sort(byName);
  out.updated.sort(byName);
  return out;
}

export const changeCount = (d: ReleaseDiff) => d.added.length + d.removed.length + d.updated.length;

/** Removing mods or moving Minecraft can break worlds: major. New content: minor. Updates: patch. */
export function suggestBump(d: ReleaseDiff, runtimeChanged: boolean): Bump {
  if (runtimeChanged || d.removed.length) return "major";
  if (d.added.length) return "minor";
  return "patch";
}

export function bumpVersion(version: string, bump: Bump): string {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(version.trim());
  if (!m) return version.trim() ? `${version.trim()}.1` : "1.0.0";
  const [maj, min, pat] = [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
  if (bump === "major") return `${maj + 1}.0.0`;
  if (bump === "minor") return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

const KIND_WORD: Record<ReleaseRefKind, string> = { mod: "", shader: " (shader)", resourcepack: " (resource pack)" };

/** A first draft of the changelog from the diff; the publisher edits it. */
export function draftChangelog(d: ReleaseDiff, runtime?: string): string {
  const lines: string[] = [];
  if (runtime) lines.push(runtime);
  for (const c of d.added) lines.push(`Added ${c.name}${KIND_WORD[c.kind]}`);
  for (const c of d.updated) lines.push(`Updated ${c.name}${c.from && c.to ? ` ${c.from} → ${c.to}` : ""}`);
  for (const c of d.removed) lines.push(`Removed ${c.name}${KIND_WORD[c.kind]}`);
  return lines.map((l) => `- ${l}`).join("\n");
}

/** Changelog text to the bullet lines members see. */
export const changelogLines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
