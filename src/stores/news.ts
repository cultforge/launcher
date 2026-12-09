import { create } from "zustand";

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
