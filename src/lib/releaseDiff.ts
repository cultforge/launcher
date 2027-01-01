/**
 * Release studio maths: compare what a local build ships with the guild's last
 * release, suggest the next version and draft a changelog. Pure functions.
 */
import type { ReleaseRef, ReleaseRefKind, SideSetting } from "@/data/types";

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

const KIND_WORD: Record<ReleaseRefKind, string> = { mod: "", shader: " (shader)", resourcepack: " (resource pack)", datapack: " (data pack)", config: " (config)" };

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

/* ------------------------------------------------- client / server settings */

const SETTINGS: readonly SideSetting[] = ["required", "optional", "unsupported"];

export const sideSetting = (v: unknown): SideSetting | undefined => SETTINGS.find((x) => x === String(v ?? "").trim().toLowerCase());

/**
 * What each side gets when the publisher leaves it on auto, and where that comes from.
 * Same rules as the guild API: Modrinth's client_side/server_side, else the file's side;
 * shaders and resource packs never run on the server.
 */
export function autoSides(r: ReleaseRef): { client: SideSetting; server: SideSetting; from: "modrinth" | "kind" | "side" } {
  // Servers run data packs; on a PC they only matter for single-player worlds.
  if (r.kind === "datapack") return { client: "optional", server: "required", from: "kind" };
  if (r.kind !== "mod") return { client: "required", server: "unsupported", from: "kind" };
  const [c, s] = [sideSetting(r.clientSide), sideSetting(r.serverSide)];
  if (c && s && !(c === "unsupported" && s === "unsupported")) return { client: c, server: s, from: "modrinth" };
  return { client: r.env === "server" ? "unsupported" : "required", server: r.env === "client" ? "unsupported" : "required", from: "side" };
}

/** The settings members and servers get: the publisher's override, else auto. */
export function effectiveSides(r: ReleaseRef): { client: SideSetting; server: SideSetting } {
  const a = autoSides(r);
  return { client: r.client ?? a.client, server: r.kind === "mod" || r.kind === "datapack" ? (r.server ?? a.server) : "unsupported" };
}

/** Carry the publisher's client/server settings from the last release onto a fresh scan (same project). */
export function keepSideSettings(prev: ReleaseRef[], next: ReleaseRef[]): ReleaseRef[] {
  const index = new Map<string, ReleaseRef>();
  for (const r of prev) {
    if (!r.client && !r.server) continue;
    for (const id of [r.projectId, r.slug]) if (id) index.set(`${r.kind}/${id.toLowerCase()}`, r);
  }
  return next.map((r) => {
    const hit = [r.projectId, r.slug].map((id) => (id ? index.get(`${r.kind}/${id.toLowerCase()}`) : undefined)).find(Boolean);
    return hit ? { ...r, client: hit.client, server: hit.server } : r;
  });
}

/** Names whose effective client/server settings differ from the last release (same project in both). */
export function sideChanges(prev: ReleaseRef[], next: ReleaseRef[]): string[] {
  const key = (r: ReleaseRef) => `${r.kind}/${(r.projectId || r.slug || r.name).toLowerCase()}`;
  const before = new Map(prev.map((r) => [key(r), effectiveSides(r)]));
  return next.flatMap((r) => {
    const b = before.get(key(r));
    const a = effectiveSides(r);
    return b && (b.client !== a.client || b.server !== a.server) ? [r.name] : [];
  });
}
