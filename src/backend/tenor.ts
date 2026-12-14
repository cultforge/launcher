/**
 * Tenor GIF search (Google's Tenor API v2). Needs an API key from the Google
 * Cloud console; it's entered once in Settings → Appearance (or in the GIF
 * picker) and stays on this PC.
 */
import { withTimeout } from "@/lib/timeout";

export interface Gif {
  id: string;
  title: string;
  /** Full GIF to send. */
  url: string;
  /** Small preview for the picker grid. */
  preview: string;
  width: number;
  height: number;
}

interface TenorMedia {
  url: string;
  dims?: [number, number];
}

interface TenorResult {
  id: string;
  content_description?: string;
  title?: string;
  media_formats: Record<string, TenorMedia | undefined>;
}

const BASE = "https://tenor.googleapis.com/v2";

function map(r: TenorResult): Gif | null {
  const full = r.media_formats.gif ?? r.media_formats.mediumgif ?? r.media_formats.tinygif;
  const small = r.media_formats.tinygif ?? r.media_formats.nanogif ?? full;
  if (!full || !small) return null;
  const [w, h] = small.dims ?? full.dims ?? [200, 150];
  return { id: r.id, title: r.content_description || r.title || "GIF", url: full.url, preview: small.url, width: w, height: h };
}

export async function gifs(key: string, query: string, signal?: AbortSignal): Promise<Gif[]> {
  const q = query.trim();
  const params = new URLSearchParams({ key, client_key: "cultforge_launcher", limit: "30", media_filter: "gif,tinygif,nanogif", contentfilter: "medium" });
  if (q) params.set("q", q);
  const r = await withTimeout(15_000, (s) => fetch(`${BASE}/${q ? "search" : "featured"}?${params}`, { signal: s }), signal);
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error("Tenor didn't accept that API key.");
  if (!r.ok) throw new Error(`Tenor answered ${r.status}.`);
  const body = (await r.json()) as { results?: TenorResult[] };
  return (body.results ?? []).map(map).filter((g): g is Gif => !!g);
}
