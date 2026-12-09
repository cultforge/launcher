/**
 * Discord server widgets (the public widget.json Discord offers for servers
 * that enable it in Server Settings → Widget). Desktop goes through the
 * helper's `/discord/widget/{id}` proxy (v2 contract), with a direct fetch as
 * fallback; the browser preview shows a sample server.
 */
import { useEffect, useState } from "react";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";

export interface DiscordMember {
  id: string;
  username: string;
  status: "online" | "idle" | "dnd" | "offline";
  avatar?: string;
  game?: string;
  channelId?: string;
  deaf?: boolean;
  mute?: boolean;
}

export interface DiscordWidget {
  id: string;
  name: string;
  invite?: string;
  online: number;
  channels: { id: string; name: string; position: number }[];
  members: DiscordMember[];
}

export type DiscordState =
  | { status: "empty" }
  | { status: "invalid"; error: string }
  | { status: "loading" }
  | { status: "ready"; data: DiscordWidget; at: number }
  | { status: "error"; error: string; code?: string };

const SNOWFLAKE = /^\d{17,20}$/;

/** Server id from an id, a widget iframe URL or a widget.json URL. */
export function parseDiscordSource(input: string | undefined): { ok: true; id: string } | { ok: false; error: string } | null {
  const t = (input ?? "").trim().replace(/\/+$/, "");
  if (!t) return null;
  if (SNOWFLAKE.test(t)) return { ok: true, id: t };
  const json = t.match(/discord(?:app)?\.com\/api\/(?:v\d+\/)?guilds\/(\d{17,20})\/widget\.json/i);
  if (json) return { ok: true, id: json[1] };
  try {
    const url = new URL(t);
    const id = url.searchParams.get("id");
    if (id && SNOWFLAKE.test(id)) return { ok: true, id };
    const path = url.pathname.match(/\/guilds\/(\d{17,20})/);
    if (path) return { ok: true, id: path[1] };
  } catch {
    /* not a URL */
  }
  return { ok: false, error: "Use the server ID, or the widget link from Server Settings → Widget." };
}

function mapWidget(raw: Record<string, unknown>): DiscordWidget {
  const members = (Array.isArray(raw.members) ? raw.members : []) as Record<string, unknown>[];
  const channels = (Array.isArray(raw.channels) ? raw.channels : []) as Record<string, unknown>[];
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? "Discord server"),
    invite: typeof raw.instant_invite === "string" ? raw.instant_invite : undefined,
    online: Number(raw.presence_count ?? members.length) || 0,
    channels: channels.map((c) => ({ id: String(c.id), name: String(c.name ?? ""), position: Number(c.position ?? 0) })).sort((a, b) => a.position - b.position),
    members: members.map((m) => ({
      id: String(m.id ?? m.username),
      username: String(m.username ?? "member"),
      status: (["online", "idle", "dnd"].includes(String(m.status)) ? m.status : "online") as DiscordMember["status"],
      avatar: typeof m.avatar_url === "string" ? m.avatar_url : undefined,
      game: m.game && typeof m.game === "object" ? String((m.game as Record<string, unknown>).name ?? "") || undefined : undefined,
      channelId: typeof m.channel_id === "string" ? m.channel_id : undefined,
      deaf: Boolean(m.deaf || m.self_deaf),
      mute: Boolean(m.mute || m.self_mute),
    })),
  };
}

const SAMPLE: DiscordWidget = {
  id: "000000000000000000",
  name: "CultForge Community",
  invite: undefined,
  online: 214,
  channels: [
    { id: "v1", name: "🔊 Lounge", position: 0 },
    { id: "v2", name: "⛏️ Survival crew", position: 1 },
    { id: "v3", name: "🎵 Music", position: 2 },
  ],
  members: [
    ["Mira", "online", "Minecraft", "v2"],
    ["Kestrel", "dnd", "Minecraft", "v2"],
    ["Juno", "idle", undefined, "v1"],
    ["Pax", "online", "Minecraft"],
    ["Orrin", "online", undefined, "v1"],
    ["Sable", "online", "Spotify"],
    ["Wren", "idle"],
    ["Tamsin", "online", "Minecraft"],
    ["Bram", "dnd"],
    ["Lio", "online", undefined, "v3"],
    ["Ezra", "online"],
    ["Nyx", "online", "Minecraft"],
  ].map(([username, status, game, channelId], i) => ({ id: `m${i}`, username: username as string, status: status as DiscordMember["status"], game, channelId })),
};

export class DiscordError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function fetchWidget(id: string): Promise<DiscordWidget> {
  if (!native) {
    await new Promise((r) => setTimeout(r, 350));
    return { ...SAMPLE, id };
  }
  try {
    return mapWidget(await sc.request<Record<string, unknown>>(`/discord/widget/${id}`));
  } catch (e) {
    const body = (e as { body?: { error?: string; message?: string } }).body;
    if (body?.error === "widget_disabled") throw new DiscordError("This server's widget is turned off. An admin can enable it in Server Settings → Widget.", body.error);
    if (body?.error === "rate_limited") throw new DiscordError("Discord asked us to slow down. Trying again shortly.", body.error);
    // Helper not running (or an old one): Discord allows the public widget cross-origin.
    const r = await fetch(`https://discord.com/api/guilds/${id}/widget.json`).catch(() => null);
    if (r?.status === 404 || r?.status === 403) throw new DiscordError("This server's widget is turned off. An admin can enable it in Server Settings → Widget.", "widget_disabled");
    if (!r?.ok) throw new DiscordError("Couldn't reach Discord.", "fetch_failed");
    return mapWidget(await r.json());
  }
}

/** Live widget for a source; polls every 60 s (backing off on errors) while the window is visible. */
export function useDiscordWidget(source: string | undefined): DiscordState & { refresh: () => void } {
  const parsed = parseDiscordSource(source);
  const id = parsed?.ok ? parsed.id : "";
  const [state, setState] = useState<DiscordState>({ status: "loading" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    let timer = 0;
    let delay = 60_000;
    const load = async () => {
      if (document.hidden) {
        timer = window.setTimeout(load, 10_000);
        return;
      }
      try {
        const data = await fetchWidget(id);
        if (!alive) return;
        delay = 60_000;
        setState({ status: "ready", data, at: Date.now() });
      } catch (e) {
        if (!alive) return;
        delay = Math.min(delay * 2, 300_000);
        setState((prev) => (prev.status === "ready" ? prev : { status: "error", error: e instanceof Error ? e.message : String(e), code: e instanceof DiscordError ? e.code : undefined }));
      }
      timer = window.setTimeout(load, delay);
    };
    setState({ status: "loading" });
    void load();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [id, tick]);
  const refresh = () => setTick((t) => t + 1);
  if (!parsed) return { status: "empty", refresh };
  if (!parsed.ok) return { status: "invalid", error: parsed.error, refresh };
  return { ...state, refresh };
}
