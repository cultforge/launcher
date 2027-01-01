/**
 * Release studio backend: the release's working list (from the last release,
 * a local build whose files are found on Modrinth by hash, or Store search),
 * its required dependencies, and publishing through the job queue. The guild
 * server lists projects; it can't host files, so everything comes from
 * Modrinth. Desktop uses the guild API through the helper; in the browser
 * preview publishing fails with "desktop only".
 */
import { projectsByIds, versionsByHash } from "@/backend/modrinth";
import type { GuildRelease, Loader, PlanItem, ProjectVersion, ReleaseRef, ReleaseRefKind, StoreProject } from "@/data/types";
import { localKind, missingDeps, VERSION_DEP } from "@/lib/deps";
import { changelogLines } from "@/lib/releaseDiff";
import * as sc from "@/backend/sidecar";
import { useApp } from "./app";
import { useGuilds } from "./guilds";
import { needsOfVersions, resolveMissing } from "./catalog";
import { announceRelease, hashLocalFile, publishBuild, reloadReleases } from "./guildsLive";
import { retryHandlers, useJobs } from "./jobs";
import type { StorageFile } from "./storage";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Mods, packs and shaders CultForge hosts itself, by SHA-512. None when the server doesn't know the route yet. */
async function hostedMods(hashes: string[]): Promise<Map<string, { name: string; slug: string; sha256: string; size: number; url: string }>> {
  const out = new Map<string, { name: string; slug: string; sha256: string; size: number; url: string }>();
  // shortcut: 40 hashes per request keeps the URL short; POST them if packs carry hundreds of unknown files.
  for (let i = 0; i < hashes.length; i += 40) {
    const raw = await sc.send("api", "lookup_hosted_mods", { sha512: hashes.slice(i, i + 40).join(",") }).catch(() => null);
    for (const o of sc.listOf(raw)) {
      const url = sc.str(o, "url");
      if (url.startsWith("https://storage-cultforge.github.io/")) out.set(sc.str(o, "sha512").toLowerCase(), { name: sc.str(o, "name"), slug: sc.str(o, "item_id"), sha256: sc.str(o, "sha256"), size: Number(o.size) || 0, url });
    }
  }
  return out;
}

const STORED: Record<StorageFile["kind"], ReleaseRefKind> = { mods: "mod", shaders: "shader", resourcepacks: "resourcepack", datapacks: "datapack", config: "config" };

/** A file from the guild's own storage as a release entry. */
export const refOfFile = (f: StorageFile): ReleaseRef => ({
  kind: STORED[f.kind],
  name: f.name,
  slug: f.id,
  version: "latest",
  sha512: f.sha512,
  sha256: f.sha256,
  sizeBytes: f.size,
  url: f.url,
  // shortcut: config goes to players only; the agent would reset a server's own settings on each sync.
  env: f.kind === "mods" || f.kind === "datapacks" ? "both" : "client",
});

export interface SourceScan {
  refs: ReleaseRef[];
  /** Files members couldn't download (not on Modrinth), with the reason. */
  left: { name: string; reason: string }[];
  /** Turned-off mods and packs: not part of a release. */
  skipped: number;
}

const KIND: Partial<Record<string, ReleaseRefKind>> = { mod: "mod", shader: "shader", resourcepack: "resourcepack", datapack: "datapack" };

/** What a local build would ship. `onStep` gets a label and 0–1 progress. */
export async function scanSource(buildId: string, onStep: (label: string, frac: number) => void): Promise<SourceScan> {
  const items = useApp.getState().content.filter((c) => c.buildId === buildId);
  const usable = items.filter((c) => KIND[c.kind] && c.enabled);
  const skipped = items.length - usable.length;

  const hashed: { item: (typeof usable)[number]; sha512: string; sha256: string }[] = [];
  const left: SourceScan["left"] = [];
  let done = 0;
  for (const item of usable) {
    onStep(`Reading files · ${item.fileName ?? item.name}`, (done++ / Math.max(1, usable.length)) * 0.7);
    if (!item.path) {
      left.push({ name: item.name, reason: "File not found on disk" });
      continue;
    }
    try {
      hashed.push({ item, ...(await hashLocalFile(item.path)) });
    } catch (e) {
      left.push({ name: item.fileName ?? item.name, reason: `Couldn't read it: ${errMsg(e)}` });
    }
  }
  onStep("Matching them on Modrinth", 0.75);
  const matches = await versionsByHash(hashed.map((h) => h.sha512));
  const projects = await projectsByIds([...new Set([...matches.values()].map((m) => m.projectId))]);
  const hosted = await hostedMods(hashed.filter((h) => !matches.has(h.sha512)).map((h) => h.sha512));
  onStep("Comparing with the last release", 0.95);
  const refs: ReleaseRef[] = [];
  for (const { item, sha512, sha256 } of hashed) {
    const m = matches.get(sha512);
    if (!m) {
      const own = hosted.get(sha512);
      if (own) refs.push({ kind: KIND[item.kind]!, name: own.name, slug: own.slug, version: "latest", sha512, sha256: own.sha256 || sha256 || undefined, sizeBytes: own.size, url: own.url, env: "both" });
      else left.push({ name: item.fileName ?? item.name, reason: "Not on Modrinth or CultForge, so members couldn't download it. Upload it under Manage → Files, or its maker can in the Creator Studio" });
      continue;
    }
    const p = projects.get(m.projectId);
    refs.push({
      kind: localKind(KIND[item.kind]!, item.fileName ?? item.name, m.loaders),
      name: p?.title ?? item.name,
      slug: p?.slug ?? m.projectId,
      projectId: m.projectId,
      versionId: m.versionId,
      version: m.versionNumber,
      sha512,
      sha256: sha256 || undefined,
      clientSide: p?.clientSide,
      serverSide: p?.serverSide,
      sizeBytes: m.sizeBytes,
      url: m.url,
      env: p?.clientSide === "unsupported" ? "server" : p?.serverSide === "unsupported" ? "client" : "both",
    });
  }
  return { refs, left, skipped };
}

type Sides = { clientSide?: string; serverSide?: string };
const envOf = (s?: Sides): ReleaseRef["env"] => (s?.clientSide === "unsupported" ? "server" : s?.serverSide === "unsupported" ? "client" : "both");

/** Keys the dependency resolver treats as "already in the list": project ids, slugs and names. */
export function listKeys(refs: ReleaseRef[]): Set<string> {
  const keys = new Set<string>();
  for (const r of refs) {
    if (r.projectId) keys.add(r.projectId);
    if (r.slug) keys.add(r.slug);
    keys.add(`name:${r.name.trim().toLowerCase()}`);
  }
  return keys;
}

/** A Store project at one version, as a release entry. */
export function refFor(p: StoreProject, v: ProjectVersion, sides?: Sides, extra: Partial<ReleaseRef> = {}): ReleaseRef | null {
  const kind = KIND[p.kind];
  if (!kind) return null;
  return {
    kind,
    name: p.title,
    slug: p.slug ?? p.id,
    projectId: p.id,
    versionId: v.id,
    version: v.name,
    sha512: v.file?.sha512,
    sizeBytes: v.file?.sizeBytes,
    url: v.file?.url,
    clientSide: sides?.clientSide,
    serverSide: sides?.serverSide,
    env: envOf(sides),
    needs: (v.deps ?? []).some((d) => d.startsWith(VERSION_DEP)) ? undefined : (v.deps ?? []),
    ...extra,
  };
}

/** An install plan (Store resolver) as release entries, with Modrinth's client/server sides. */
export async function refsFromPlan(plan: PlanItem[]): Promise<ReleaseRef[]> {
  const sides = await projectsByIds(plan.map((x) => x.project.id)).catch(() => new Map<string, Sides>());
  return plan.flatMap((x) => {
    const r = x.version && refFor(x.project, x.version, sides.get(x.project.id), { requiredBy: x.requiredBy, needs: x.needs });
    return r ? [r] : [];
  });
}

/**
 * Make sure every required dependency of the list is in it: learn what each
 * version needs (one bulk lookup for entries that don't know yet), then add
 * what's missing, recursively, each marked with the mod that needs it.
 */
export async function completeDeps(refs: ReleaseRef[], target: { mc: string; loader: Loader }): Promise<{ refs: ReleaseRef[]; added: ReleaseRef[] }> {
  let out = refs;
  const unknown = refs.filter((r) => r.versionId && !r.needs).map((r) => r.versionId!);
  if (unknown.length) {
    const needs = await needsOfVersions(unknown);
    out = refs.map((r) => (r.versionId && !r.needs && needs.has(r.versionId) ? { ...r, needs: needs.get(r.versionId) } : r));
  }
  const missing = missingDeps(out);
  if (!missing.length) return { refs: out, added: [] };
  const added = await refsFromPlan(await resolveMissing(missing, target, listKeys(out)));
  return { refs: [...out, ...added], added };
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
  /** Data packs were sent but the saved release has none: the guild server doesn't know data packs yet and kept them as mods. */
  datapacksDropped?: number;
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
      const sent = d.refs.filter((r) => r.kind === "datapack").length;
      const kept = useGuilds.getState().releases.find((r) => r.id === releaseId)?.content?.some((r) => r.kind === "datapack");
      const datapacksDropped = sent && !kept ? sent : undefined;
      useJobs.getState().settle(id, { ok: true, msg: `${d.name} ${d.version} is ${d.published ? "live for the guild" : "saved as a draft"}` });
      return { ok: true, releaseId, unresolved, newsError, datapacksDropped };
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
