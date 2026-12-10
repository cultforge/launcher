/**
 * Release studio backend: read a local build's content, find each file on
 * Modrinth (the guild server lists projects; it can't host files), and publish
 * the release through the job queue. Desktop uses the guild API through the
 * helper; the browser preview simulates it on the sample world.
 */
import { native } from "@/backend/tauri";
import { projectsByIds, versionsByHash } from "@/backend/modrinth";
import type { GuildRelease, Loader, ReleaseRef, ReleaseRefKind } from "@/data/types";
import { changelogLines } from "@/lib/releaseDiff";
import { uid } from "@/lib/rng";
import { useApp } from "./app";
import { useGuilds } from "./guilds";
import { announceRelease, hashLocalFile, publishBuild, reloadReleases } from "./guildsLive";
import { retryHandlers, useJobs } from "./jobs";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export interface SourceScan {
  refs: ReleaseRef[];
  /** Files members couldn't download (not on Modrinth), with the reason. */
  left: { name: string; reason: string }[];
  /** Turned-off mods and datapacks: not part of a release. */
  skipped: number;
}

const KIND: Partial<Record<string, ReleaseRefKind>> = { mod: "mod", shader: "shader", resourcepack: "resourcepack" };

/** What a local build would ship. `onStep` gets a label and 0–1 progress. */
export async function scanSource(buildId: string, onStep: (label: string, frac: number) => void): Promise<SourceScan> {
  const items = useApp.getState().content.filter((c) => c.buildId === buildId);
  const usable = items.filter((c) => KIND[c.kind] && c.enabled);
  const skipped = items.length - usable.length;
  if (!native) {
    for (let i = 0; i <= 10; i++) {
      onStep(i < 6 ? `Reading ${usable.length} files` : "Matching them on Modrinth", i / 10);
      await wait(90);
    }
    const refs: ReleaseRef[] = [];
    const left: SourceScan["left"] = [];
    for (const c of usable) {
      if (!c.projectId) {
        left.push({ name: c.name, reason: "Not on Modrinth, so members couldn't download it" });
        continue;
      }
      refs.push({ kind: KIND[c.kind]!, name: c.name, slug: c.projectId, projectId: c.projectId, version: c.version, versionId: `v-${c.projectId}-${c.version}`, sizeBytes: c.sizeKB * 1024, env: "both" });
    }
    return { refs, left, skipped };
  }

  const hashed: { item: (typeof usable)[number]; sha512: string }[] = [];
  const left: SourceScan["left"] = [];
  let done = 0;
  for (const item of usable) {
    onStep(`Reading files · ${item.fileName ?? item.name}`, (done++ / Math.max(1, usable.length)) * 0.7);
    if (!item.path) {
      left.push({ name: item.name, reason: "File not found on disk" });
      continue;
    }
    try {
      hashed.push({ item, sha512: await hashLocalFile(item.path) });
    } catch (e) {
      left.push({ name: item.fileName ?? item.name, reason: `Couldn't read it: ${errMsg(e)}` });
    }
  }
  onStep("Matching them on Modrinth", 0.75);
  const matches = await versionsByHash(hashed.map((h) => h.sha512));
  const projects = await projectsByIds([...new Set([...matches.values()].map((m) => m.projectId))]);
  onStep("Comparing with the last release", 0.95);
  const refs: ReleaseRef[] = [];
  for (const { item, sha512 } of hashed) {
    const m = matches.get(sha512);
    if (!m) {
      left.push({ name: item.fileName ?? item.name, reason: "Not on Modrinth, so members couldn't download it" });
      continue;
    }
    const p = projects.get(m.projectId);
    refs.push({
      kind: KIND[item.kind]!,
      name: p?.title ?? item.name,
      slug: p?.slug ?? m.projectId,
      projectId: m.projectId,
      versionId: m.versionId,
      version: m.versionNumber,
      sha512,
      sizeBytes: m.sizeBytes,
      url: m.url,
      env: p?.clientSide === "unsupported" ? "server" : p?.serverSide === "unsupported" ? "client" : "both",
    });
  }
  return { refs, left, skipped };
}

export interface ImagePick {
  base64: string;
  type: string;
  /** Data URL for previews. */
  url: string;
}

export interface PublishDraft {
  guildId: string;
  /** The release being updated; undefined creates a new guild build. */
  release?: GuildRelease;
  name: string;
  version: string;
  mc: string;
  loader: Loader;
  hues: [number, number];
  changelog: string;
  published: boolean;
  publicCatalog?: boolean;
  announce: boolean;
  refs: ReleaseRef[];
  icon?: ImagePick;
  banner?: ImagePick;
}

export interface PublishResult {
  ok: boolean;
  error?: string;
  releaseId?: string;
  /** Mods the server couldn't turn into downloads. */
  unresolved: string[];
  /** The changelog couldn't be posted to guild news (news needs guild.edit). */
  newsError?: string;
}

/** Publish through the job queue. Resolves when the job settles. */
export function publishRelease(d: PublishDraft): { jobId: string; done: Promise<PublishResult> } {
  const jobs = useJobs.getState();
  const id = jobs.enqueue({
    kind: "publish",
    title: `Publishing ${d.name} ${d.version}`,
    detail: "Preparing",
    totalMB: 0,
    external: true,
    state: "running",
    indeterminate: false,
    progress: 0.03,
    rate: 0,
  });
  const step = (label: string, frac: number) => useJobs.getState().patch(id, { detail: label, progress: frac });
  const done = (async (): Promise<PublishResult> => {
    try {
      const lines = changelogLines(d.changelog);
      const tagline = lines[0] ?? "";
      let releaseId = d.release?.id;
      let unresolved: string[] = [];
      let newsError: string | undefined;
      if (native) {
        step("Checking the release", 0.3);
        const out = await publishBuild(
          {
            guildId: d.guildId,
            buildId: d.release?.id,
            name: d.name,
            version: d.version,
            mc: d.mc,
            loader: d.loader,
            tagline,
            refs: d.refs,
            published: d.published,
            publicCatalog: d.publicCatalog,
            icon: d.icon && { base64: d.icon.base64, type: d.icon.type },
            banner: d.banner && { base64: d.banner.base64, type: d.banner.type },
          },
          step,
        );
        releaseId = out.buildId;
        unresolved = out.unresolved;
        if (d.announce && d.published) {
          step("Posting the changelog to guild news", 0.9);
          await announceRelease(d.guildId, `${d.name} ${d.version}`, d.changelog.trim() || "New release.").catch((e: unknown) => {
            newsError = errMsg(e);
          });
        }
        step("Refreshing the guild's builds", 0.96);
        await reloadReleases(d.guildId);
      } else {
        const steps: [string, number][] = [
          ["Checking the release", 0.2],
          ["Saving the release", 0.45],
          ...(d.icon || d.banner ? ([["Uploading images", 0.6]] as [string, number][]) : []),
          ["Building the members' file list", 0.78],
          ...(d.announce && d.published ? ([["Posting the changelog to guild news", 0.9]] as [string, number][]) : []),
        ];
        for (const [label, frac] of steps) {
          step(label, frac);
          await wait(650);
        }
        releaseId = releaseId ?? uid("gr");
        const mods = d.refs.filter((r) => r.kind === "mod").length;
        const sizeMB = d.refs.reduce((a, r) => a + (r.sizeBytes ?? 0), 0) / 1_048_576;
        const next: GuildRelease = {
          ...(d.release ?? { id: releaseId, guildId: d.guildId, hues: d.hues }),
          id: releaseId,
          guildId: d.guildId,
          name: d.name,
          version: d.version,
          mc: d.mc,
          loader: d.loader,
          publishedAt: Date.now(),
          changelog: lines.length ? lines.slice(0, 12) : ["Maintenance release"],
          mods,
          files: d.refs.length,
          sizeMB: sizeMB || d.release?.sizeMB || 0,
          hues: d.release?.hues ?? d.hues,
          content: d.refs,
          draft: d.published ? undefined : true,
          tagline: tagline || d.release?.tagline,
          icon: d.icon?.url ?? d.release?.icon,
          banner: d.banner?.url ?? d.release?.banner,
        };
        useGuilds.setState((s) => ({
          releases: d.release ? s.releases.map((r) => (r.id === d.release!.id ? next : r)) : [next, ...s.releases],
          posts:
            d.announce && d.published
              ? [{ id: uid("gp"), guildId: d.guildId, kind: "news", title: `${d.name} ${d.version}`, body: d.changelog.trim() || "New release.", author: "You", at: Date.now(), tag: "Release" }, ...s.posts]
              : s.posts,
        }));
      }
      useJobs.getState().settle(id, { ok: true, msg: `${d.name} ${d.version} is ${d.published ? "live for the guild" : "saved as a draft"}` });
      return { ok: true, releaseId, unresolved, newsError };
    } catch (e) {
      retryHandlers.set(id, () => void publishRelease(d));
      useJobs.getState().settle(id, { ok: false, error: errMsg(e) });
      return { ok: false, error: errMsg(e), unresolved: [] };
    }
  })();
  return { jobId: id, done };
}

/** Read an image the publisher picked: PNG, JPEG or WebP, within the server's limit. */
export function readImage(file: File, maxBytes: number): Promise<ImagePick> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error("Use a PNG, JPEG or WebP image"));
    if (file.size > maxBytes) return reject(new Error(`Keep it under ${Math.round(maxBytes / 1_048_576)} MB`));
    const fr = new FileReader();
    fr.onload = () => {
      const url = String(fr.result);
      resolve({ url, type: file.type, base64: url.slice(url.indexOf(",") + 1) });
    };
    fr.onerror = () => reject(new Error("Couldn't read the image"));
    fr.readAsDataURL(file);
  });
}
