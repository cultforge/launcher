/**
 * Modrinth API v2 client. Public, CORS-enabled and unauthenticated, so it works
 * in the browser preview and in the Tauri webview alike.
 * Docs: https://docs.modrinth.com/api/
 */
import type { Loader, ProjectKind, ProjectVersion, StoreProject } from "@/data/types";

const BASE = "https://api.modrinth.com/v2";
const MOD_LOADERS: Loader[] = ["fabric", "quilt", "forge", "neoforge"];
const RELEASE = /^\d+\.\d+(\.\d+)?$/;

export type SortIndex = "relevance" | "downloads" | "updated";

export class ModrinthError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { headers: { Accept: "application/json" }, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ModrinthError("Couldn't reach Modrinth");
  }
  if (res.status === 429) throw new ModrinthError("Modrinth is rate limiting us. Try again in a minute.", 429);
  if (!res.ok) throw new ModrinthError(`Modrinth returned ${res.status}`, res.status);
  return res.json() as Promise<T>;
}

/* ------------------------------------------------------------------ helpers */

/** Newest release first; snapshots and pre-releases dropped. */
export function sortMc(versions: string[]): string[] {
  const parts = (v: string) => v.split(".").map(Number);
  return [...new Set(versions.filter((v) => RELEASE.test(v)))].sort((a, b) => {
    const x = parts(a);
    const y = parts(b);
    for (let i = 0; i < 3; i++) if ((y[i] ?? 0) !== (x[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    return 0;
  });
}

function loadersOf(tags: string[] | undefined): Loader[] {
  return MOD_LOADERS.filter((l) => tags?.includes(l));
}

function hueFrom(color: number | null | undefined, seed: string): number {
  if (typeof color === "number" && color > 0) {
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min > 0.08) {
      const d = max - min;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return Math.round((h * 60 + 360) % 360);
    }
  }
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/** "worldgen" → "Worldgen", "game-mechanics" → "Game mechanics". */
export function categoryLabel(name: string): string {
  const s = name.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Paragraphs that start with this marker are headings. */
export const HEADING = "\u0000h:";

/**
 * Markdown/HTML body → plain paragraphs. Rendered as text, never as HTML.
 * Headings come back prefixed with HEADING; list items start with "• ".
 */
export function bodyToParagraphs(md: string | undefined, max = 24): string[] {
  if (!md) return [];
  const text = md
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<h\d[^>]*>/gi, "\n\n# ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|h\d|li|tr|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]*)]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s*(.+)$/gm, `\n\n${HEADING}$1\n\n`)
    .replace(/^\s*[-*+]\s+(.+)$/gm, "\n\n• $1\n\n")
    .replace(/[*_~`]{1,3}([^*_~`]+)[*_~`]{1,3}/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter((p) => p.length > 1 && !/^[-=|:•\s]+$/.test(p) && p !== HEADING)
    .filter((p, i, all) => !(p.startsWith(HEADING) && (i === all.length - 1 || all[i + 1].startsWith(HEADING))))
    .slice(0, max);
}

/* ------------------------------------------------------------------- search */

interface Hit {
  project_id: string;
  project_type: string;
  slug: string;
  author: string;
  title: string;
  description: string;
  categories: string[];
  display_categories?: string[];
  versions: string[];
  downloads: number;
  follows: number;
  icon_url: string | null;
  date_modified: string;
  color?: number | null;
  featured_gallery?: string | null;
  gallery?: string[];
}

function fromHit(h: Hit, kind: ProjectKind): StoreProject {
  const loaders = loadersOf(h.categories);
  return {
    id: h.project_id,
    slug: h.slug,
    source: "modrinth",
    title: h.title,
    author: h.author,
    summary: h.description,
    body: [h.description],
    kind,
    downloads: h.downloads,
    follows: h.follows,
    loaders,
    mc: sortMc(h.versions),
    categories: (h.display_categories ?? h.categories).filter((c) => !MOD_LOADERS.includes(c as Loader)).map(categoryLabel),
    updatedAt: Date.parse(h.date_modified) || Date.now(),
    hue: hueFrom(h.color, h.project_id),
    deps: [],
    versions: [],
    iconUrl: h.icon_url ?? undefined,
    bannerUrl: h.featured_gallery ?? h.gallery?.[0] ?? undefined,
  };
}

export interface SearchQuery {
  query: string;
  kind: ProjectKind;
  /** Raw Modrinth category name, e.g. "optimization". */
  category?: string | null;
  /** Only results that run on this loader (mods only). */
  loader?: Loader;
  /** Only results with a version for this Minecraft release. */
  mc?: string;
  sort: SortIndex;
  offset?: number;
  limit?: number;
}

export async function search(q: SearchQuery, signal?: AbortSignal): Promise<{ projects: StoreProject[]; total: number }> {
  const facets: string[][] = [[`project_type:${q.kind}`]];
  if (q.category) facets.push([`categories:${q.category}`]);
  if (q.loader && q.kind === "mod") facets.push(q.loader === "quilt" ? ["categories:quilt", "categories:fabric"] : [`categories:${q.loader}`]);
  if (q.mc) facets.push([`versions:${q.mc}`]);
  const params = new URLSearchParams({
    query: q.query,
    index: q.sort,
    offset: String(q.offset ?? 0),
    limit: String(q.limit ?? 24),
    facets: JSON.stringify(facets),
  });
  const res = await get<{ hits: Hit[]; total_hits: number }>(`/search?${params}`, signal);
  return { projects: res.hits.map((h) => fromHit(h, q.kind)), total: res.total_hits };
}

/* --------------------------------------------------------------- categories */

interface CategoryTag {
  name: string;
  project_type: string;
  header: string;
}

let categoryCache: Promise<CategoryTag[]> | null = null;

/** Browsable categories for a project type, as raw Modrinth names. */
export async function categories(kind: ProjectKind): Promise<string[]> {
  categoryCache ??= get<CategoryTag[]>("/tag/category").catch((e) => {
    categoryCache = null;
    throw e;
  });
  const all = await categoryCache;
  return all.filter((c) => c.project_type === kind && c.header === "categories").map((c) => c.name);
}

/* ------------------------------------------------------------------ details */

interface Project {
  id: string;
  slug: string;
  project_type: string;
  title: string;
  description: string;
  body?: string;
  categories: string[];
  additional_categories?: string[];
  loaders: string[];
  game_versions: string[];
  downloads: number;
  followers: number;
  icon_url: string | null;
  updated: string;
  color?: number | null;
  license?: { id: string; name: string } | null;
  source_url?: string | null;
  issues_url?: string | null;
  wiki_url?: string | null;
  discord_url?: string | null;
  gallery?: { url: string; featured: boolean }[];
  team: string;
}

interface Version {
  id: string;
  project_id: string;
  version_number: string;
  version_type: string;
  game_versions: string[];
  loaders: string[];
  date_published: string;
  dependencies: { project_id: string | null; dependency_type: string }[];
  files: { url: string; filename: string; size: number; primary: boolean; hashes: { sha512?: string } }[];
}

const KINDS: ProjectKind[] = ["mod", "shader", "resourcepack", "datapack", "modpack"];

function fromProject(p: Project, author: string, kind?: ProjectKind): StoreProject {
  const banner = p.gallery?.find((g) => g.featured) ?? p.gallery?.[0];
  const links = (
    [
      ["Source", p.source_url],
      ["Issues", p.issues_url],
      ["Wiki", p.wiki_url],
      ["Discord", p.discord_url],
    ] as const
  )
    .filter(([, url]) => !!url)
    .map(([label, url]) => ({ label, url: url! }));
  return {
    id: p.id,
    slug: p.slug,
    source: "modrinth",
    title: p.title,
    author,
    summary: p.description,
    body: bodyToParagraphs(p.body).length ? bodyToParagraphs(p.body) : [p.description],
    kind: kind ?? (KINDS.includes(p.project_type as ProjectKind) ? (p.project_type as ProjectKind) : "mod"),
    downloads: p.downloads,
    follows: p.followers,
    loaders: loadersOf(p.loaders),
    mc: sortMc(p.game_versions),
    categories: [...p.categories, ...(p.additional_categories ?? [])].filter((c) => !MOD_LOADERS.includes(c as Loader)).map(categoryLabel),
    updatedAt: Date.parse(p.updated) || Date.now(),
    hue: hueFrom(p.color, p.id),
    deps: [],
    versions: [],
    iconUrl: p.icon_url ?? undefined,
    bannerUrl: banner?.url,
    links,
    license: p.license?.name || p.license?.id,
  };
}

function fromVersion(v: Version): ProjectVersion {
  const file = v.files.find((f) => f.primary) ?? v.files[0];
  return {
    id: v.id,
    name: v.version_number,
    mc: sortMc(v.game_versions),
    loaders: loadersOf(v.loaders),
    date: Date.parse(v.date_published) || 0,
    channel: v.version_type === "release" ? "release" : "beta",
    sizeKB: Math.max(1, Math.round((file?.size ?? 0) / 1024)),
    file: file ? { url: file.url, filename: file.filename, sizeBytes: file.size, sha512: file.hashes.sha512 } : undefined,
    deps: v.dependencies.filter((d) => d.dependency_type === "required" && d.project_id).map((d) => d.project_id!),
  };
}

async function teamOwner(teamId: string, signal?: AbortSignal): Promise<string> {
  try {
    const members = await get<{ role: string; user: { username: string } }[]>(`/team/${teamId}/members`, signal);
    return (members.find((m) => m.role === "Owner") ?? members[0])?.user.username ?? "Unknown";
  } catch {
    return "Unknown";
  }
}

/** Full project with body and every version, newest first. */
export async function project(idOrSlug: string, kind?: ProjectKind, signal?: AbortSignal): Promise<StoreProject> {
  const id = encodeURIComponent(idOrSlug);
  const [p, versions] = await Promise.all([get<Project>(`/project/${id}`, signal), get<Version[]>(`/project/${id}/version`, signal)]);
  const author = await teamOwner(p.team, signal);
  const out = fromProject(p, author, kind);
  out.versions = versions.map(fromVersion).sort((a, b) => b.date - a.date);
  out.detailed = true;
  return out;
}
