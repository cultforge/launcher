import type { Build, GuildRelease, GuildSyncReport } from "@/data/types";
import { useGuilds } from "@/stores/guilds";

export interface GuildUpdate {
  release?: GuildRelease;
  /** The guild published a newer version than the one installed. */
  behind: boolean;
  /** Files from the release that aren't on this PC. */
  missing: number;
  /** Files that differ from the release (edited or corrupted). */
  changed: number;
  /** Anything to fetch at all. */
  needed: boolean;
}

const NONE: GuildUpdate = { behind: false, missing: 0, changed: 0, needed: false };

/** Release this guild build was installed from. */
export function releaseFor(build: Build, releases: GuildRelease[]): GuildRelease | undefined {
  if (build.kind !== "guild") return undefined;
  return releases.find((r) => r.buildId === build.id) ?? releases.find((r) => r.guildId === build.guildId && r.name === build.name);
}

export function guildUpdateOf(build: Build | undefined, releases: GuildRelease[]): GuildUpdate {
  if (!build || build.kind !== "guild") return NONE;
  const release = releaseFor(build, releases);
  const behind = !!release && !!build.releaseVersion && release.version !== build.releaseVersion;
  const missing = build.guildSync?.missing ?? 0;
  const changed = build.guildSync?.changed ?? 0;
  return { release, behind, missing, changed, needed: behind || missing > 0 || changed > 0 || build.status === "drift" };
}

export function useGuildUpdate(build: Build | undefined): GuildUpdate {
  const releases = useGuilds((s) => s.releases);
  return guildUpdateOf(build, releases);
}

/** One-line reason, e.g. "Version 4.2.0 is out · 3 mods missing". */
export function updateReason(u: GuildUpdate): string {
  const parts: string[] = [];
  if (u.behind && u.release) parts.push(`Version ${u.release.version} is out`);
  if (u.missing) parts.push(`${u.missing} ${u.missing === 1 ? "file" : "files"} missing`);
  if (u.changed) parts.push(`${u.changed} changed`);
  if (!parts.length && u.needed) parts.push("Files need a repair");
  return parts.join(" · ");
}

const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What an install or repair did, in one line: "3 files repaired, 1 added · 214 verified". */
export function reportLine(r: GuildSyncReport): string {
  if (r.failed.length) return `${n(r.failed.length, "file")} couldn't be installed`;
  const parts: string[] = [];
  if (r.repaired) parts.push(`${n(r.repaired, "file")} repaired`);
  if (r.added) parts.push(`${parts.length ? r.added : n(r.added, "file")} added`);
  if (r.removed) parts.push(`${parts.length ? r.removed : n(r.removed, "old file")} removed`);
  if (!parts.length) return `Everything was already in place · ${n(r.total, "file")} verified`;
  return `${parts.join(", ")} · ${r.total} verified`;
}
