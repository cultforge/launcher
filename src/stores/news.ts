import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { compareVersions } from "@/lib/semver";
import { onSession, useAccount } from "./account";
import { guildMedia } from "./guildsLive";

export interface NewsItem {
  id: string;
  title: string;
  text: string;
  date: number;
  image?: string;
  link?: string;
  tag: string;
}

const BASE = "https://launchercontent.mojang.com";
const KEY = "cf-gen3-mc-news";

interface NewsState {
  items: NewsItem[];
  status: "idle" | "loading" | "ready" | "error";
  fetchedAt: number;
  load: (force?: boolean) => Promise<void>;
}

function cached(): { items: NewsItem[]; at: number } | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

/** Minecraft: Java Edition news from Mojang's launcher feed (public, CORS-open). */
export const useNews = create<NewsState>((set, get) => {
  const c = typeof localStorage === "undefined" ? null : cached();
  return {
    items: c?.items ?? [],
    status: c ? "ready" : "idle",
    fetchedAt: c?.at ?? 0,
    load: async (force) => {
      if (get().status === "loading") return;
      if (!force && Date.now() - get().fetchedAt < 3 * 3600_000 && get().items.length) return;
      set({ status: get().items.length ? "ready" : "loading" });
      try {
        const r = await fetch(`${BASE}/v2/news.json`, { cache: "no-cache" });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = (await r.json()) as { entries?: Record<string, unknown>[] };
        const abs = (u: unknown) => (typeof u === "string" && u ? (u.startsWith("http") ? u : `${BASE}${u}`) : undefined);
        const items: NewsItem[] = (j.entries ?? [])
          .filter((e) => Array.isArray(e.newsType) && (e.newsType as string[]).includes("Java"))
          .slice(0, 12)
          .map((e, i) => ({
            id: String(e.id ?? `${e.date}-${i}`),
            title: String(e.title ?? ""),
            text: String(e.text ?? ""),
            date: Date.parse(String(e.date ?? "")) || 0,
            image: abs((e.newsPageImage as { url?: string } | undefined)?.url ?? (e.playPageImage as { url?: string } | undefined)?.url),
            link: typeof e.readMoreLink === "string" ? e.readMoreLink : undefined,
            tag: String(e.tag ?? e.category ?? "News"),
          }))
          .sort((a, b) => b.date - a.date);
        const at = Date.now();
        set({ items, status: "ready", fetchedAt: at });
        localStorage.setItem(KEY, JSON.stringify({ items, at }));
      } catch {
        set({ status: get().items.length ? "ready" : "error" });
      }
    },
  };
});

/* ------------------------------------------------------- CultForge news feed */

/** One card of `GET /v1/news/feed`: a global update or news from one of your guilds. */
export interface FeedCard {
  id: string;
  kind: "global" | "guild_news";
  title: string;
  tagline?: string;
  preview: string;
  cover?: string;
  severity?: string;
  channel?: string;
  guildId?: string;
  guildName?: string;
  pinned: boolean;
  at: number;
}

/** A global launcher update / hotfix / announcement (`GET /v1/updates`, `HotUpdateRecord`). */
export interface HotUpdate {
  id: string;
  title: string;
  body: string;
  /** info | warning | critical (free text on the server, lower-cased). */
  severity: string;
  /** update | hotfix | announcement */
  channel: string;
  versionMin?: string;
  versionMax?: string;
  links: { label: string; url: string }[];
  at: number;
}

interface CfNewsState {
  feed: FeedCard[];
  updates: HotUpdate[];
  status: "idle" | "loading" | "ready" | "error";
  error?: string;
  fetchedAt: number;
  /** Hotfix banners closed by the user (ids, persisted). */
  dismissed: string[];
  load: (force?: boolean) => Promise<void>;
  dismiss: (id: string) => void;
}

const DISMISS_KEY = "cf-gen3-dismissed-updates";
const readDismissed = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(DISMISS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const H = 3_600_000;
const SAMPLE_UPDATES: HotUpdate[] = [
  {
    id: "hu-sample-1",
    title: "Guild sync hotfix",
    body: "Fixed guild builds that stopped halfway on slow connections. **Repair** any build that shows *Needs repair* and it will fetch only the missing files.",
    severity: "warning",
    channel: "hotfix",
    links: [],
    at: Date.now() - 5 * H,
  },
  {
    id: "hu-sample-2",
    title: "Weekend server maintenance",
    body: "CultForge services restart on Saturday at 04:00 UTC for about 15 minutes. Local play keeps working.",
    severity: "info",
    channel: "announcement",
    links: [],
    at: Date.now() - 30 * H,
  },
];
const SAMPLE_FEED: FeedCard[] = SAMPLE_UPDATES.map((u) => ({ id: u.id, kind: "global", title: u.title, preview: u.body.replace(/[*_`]/g, "").slice(0, 180), severity: u.severity, channel: u.channel, pinned: false, at: u.at }));

const parseLinks = (v: unknown): HotUpdate["links"] =>
  Array.isArray(v)
    ? v
        .map((l) => (l && typeof l === "object" ? { label: sc.str(l as Record<string, unknown>, "label", "title", "name"), url: sc.str(l as Record<string, unknown>, "url", "href") } : null))
        .filter((l): l is { label: string; url: string } => !!l && /^https?:\/\//.test(l.url))
        .map((l) => ({ ...l, label: l.label || l.url.replace(/^https?:\/\//, "") }))
    : [];

function toFeedCard(o: Record<string, unknown>): FeedCard | null {
  const id = sc.str(o, "id");
  if (!id) return null;
  return {
    id,
    kind: sc.str(o, "kind") === "guild_news" ? "guild_news" : "global",
    title: sc.str(o, "title") || "Update",
    tagline: sc.str(o, "tagline") || undefined,
    preview: sc.str(o, "body_preview"),
    cover: guildMedia(o.cover_url),
    severity: sc.str(o, "severity") || undefined,
    channel: sc.str(o, "channel") || undefined,
    guildId: sc.str(o, "guild_id") || undefined,
    guildName: sc.str(o, "guild_name") || undefined,
    pinned: o.is_pinned === true,
    at: sc.when(o, "published_at"),
  };
}

function toHotUpdate(o: Record<string, unknown>): HotUpdate | null {
  const id = sc.str(o, "id");
  if (!id) return null;
  return {
    id,
    title: sc.str(o, "title") || "Update",
    body: sc.str(o, "body"),
    severity: (sc.str(o, "severity") || "info").toLowerCase(),
    channel: (sc.str(o, "channel") || "hotfix").toLowerCase(),
    versionMin: sc.str(o, "version_min") || undefined,
    versionMax: sc.str(o, "version_max") || undefined,
    links: parseLinks(o.links),
    at: sc.when(o, "published_at", "created_at"),
  };
}

/** Does an update target this launcher version? Unparseable bounds count as "applies". */
export function appliesTo(u: HotUpdate, version: string | null): boolean {
  if (!version) return true;
  const lo = u.versionMin ? compareVersions(version, u.versionMin) : 0;
  const hi = u.versionMax ? compareVersions(version, u.versionMax) : 0;
  return (lo === null || lo >= 0) && (hi === null || hi <= 0);
}

/** Hotfixes and warnings worth a banner: not dismissed, and not plain info. */
export const isBannerWorthy = (u: HotUpdate) => u.channel === "hotfix" || u.severity === "warning" || u.severity === "critical";

/**
 * CultForge's own news: global launcher updates and hotfixes plus your guilds'
 * news (helper `/news/feed`), and the full update records for banners and the
 * detail view (helper `/updates`). Both need a session.
 */
export const useCfNews = create<CfNewsState>((set, get) => ({
  feed: native ? [] : SAMPLE_FEED,
  updates: native ? [] : SAMPLE_UPDATES,
  status: native ? "idle" : "ready",
  fetchedAt: 0,
  dismissed: typeof localStorage === "undefined" ? [] : readDismissed(),
  load: async (force) => {
    if (!native || get().status === "loading") return;
    if (useAccount.getState().status !== "signed-in") return;
    if (!force && Date.now() - get().fetchedAt < 10 * 60_000 && get().status === "ready") return;
    set({ status: get().feed.length || get().updates.length ? get().status : "loading", error: undefined });
    try {
      const [feed, updates] = await Promise.all([sc.request<unknown>("/news/feed", { query: { limit: 30 } }), sc.request<unknown>("/updates", { query: { limit: 30 } })]);
      set({
        feed: sc.listOf(feed, ["data", "items"]).map(toFeedCard).filter((x): x is FeedCard => !!x).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at),
        updates: sc.listOf(updates, ["data", "items"]).map(toHotUpdate).filter((x): x is HotUpdate => !!x).sort((a, b) => b.at - a.at),
        status: "ready",
        fetchedAt: Date.now(),
      });
    } catch (e) {
      set({ status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  },
  dismiss: (id) => {
    const dismissed = [...new Set([...get().dismissed, id])].slice(-100);
    set({ dismissed });
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(dismissed));
    } catch {
      /* private mode */
    }
  },
}));

let newsTimer = 0;
let newsStarted = false;
/** Load the feed when a session starts and every 15 minutes after. Desktop only. */
export function startCfNews() {
  if (newsStarted || !native) return;
  newsStarted = true;
  const run = () => void useCfNews.getState().load(true);
  onSession({
    signedIn: () => {
      run();
      window.clearInterval(newsTimer);
      newsTimer = window.setInterval(run, 15 * 60_000);
    },
    signedOut: () => {
      window.clearInterval(newsTimer);
      useCfNews.setState({ feed: [], updates: [], status: "idle", fetchedAt: 0 });
    },
  });
  if (useAccount.getState().status === "signed-in") run();
}
