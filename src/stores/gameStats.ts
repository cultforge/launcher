/**
 * Minecraft stats and unlocks from guild servers, as CultForge stores them (the CultAgent on
 * each guild server reports them). Same numbers on every PC: nothing here is computed locally.
 * Visible to the player and their guildmates, or to everyone when the player makes them public.
 */
import { useEffect, useRef } from "react";
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { skipWhileBusy } from "@/lib/timeout";
import { isFresh, useActivity } from "./guildsActivity";
import { toast } from "./ui";

type Row = Record<string, unknown>;

export const STAT_LABELS = {
  playtime_seconds: "Playtime",
  blocks_mined: "Blocks mined",
  items_crafted: "Items crafted",
  mob_kills: "Mobs killed",
  player_kills: "Player kills",
  deaths: "Deaths",
  distance_m: "Distance",
} as const;
export type StatKey = keyof typeof STAT_LABELS;
export type StatTotals = Record<StatKey, number>;

export interface Unlock {
  kind: "advancement" | "mission" | "achievement";
  key: string;
  title: string;
  unlockedAt: number;
}

export interface GameStats {
  /** False when this viewer may not see them (private and no shared guild). */
  visible: boolean;
  public: boolean;
  /** The player linked a Minecraft account in at least one guild. */
  linked: boolean;
  totals: StatTotals;
  counts: { advancements: number; missions: number; achievements: number };
  servers: { id: string; name: string; totals: StatTotals }[];
  unlocks: Unlock[];
  updatedAt?: number;
}

export interface GuildPlayerStats {
  uuid: string;
  /** Guild nickname or CultForge name when the player linked their account, else the Minecraft name. */
  name: string;
  mcName?: string;
  userId?: string;
  servers: number;
  totals: StatTotals;
  advancements: number;
  missions: number;
  achievements: number;
}

export interface GuildGameStats {
  totals: StatTotals;
  players: GuildPlayerStats[];
  /** The guild's latest unlocks (newest first, at most 30), by Minecraft UUID. */
  recent: (Unlock & { uuid: string })[];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const totals = (o: unknown): StatTotals => {
  const r = (o && typeof o === "object" ? o : {}) as Row;
  return Object.fromEntries(Object.keys(STAT_LABELS).map((k) => [k, num(r[k])])) as StatTotals;
};
const denied = (e: unknown) => e instanceof sc.SidecarError && (e.status === 401 || e.status === 403 || e.status === 404);
const when = (v: unknown) => (typeof v === "string" && v ? Date.parse(v) || 0 : 0);

const toStats = (raw: unknown): GameStats => {
  const d = sc.objOf(raw, ["data"]);
  const c = sc.objOf(d.unlock_counts ?? {}, []);
  return {
    visible: d.visible === true,
    public: d.public === true,
    linked: d.linked === true,
    totals: totals(d.totals),
    counts: { advancements: num(c.advancements), missions: num(c.missions), achievements: num(c.achievements) },
    servers: sc.listOf(d.servers ?? [], []).map((s) => ({ id: sc.str(s, "guild_server_id"), name: sc.str(s, "server_name") || "Guild server", totals: totals(s.stats) })),
    unlocks: sc.listOf(d.unlocks ?? [], []).map((u) => ({ kind: sc.str(u, "kind") as Unlock["kind"], key: sc.str(u, "key"), title: sc.str(u, "title"), unlockedAt: when(u.unlocked_at) })),
    updatedAt: when(d.updated_at) || undefined,
  };
};

interface StatsState {
  /** By user id ("me" for the signed-in player); null = couldn't load (older server or offline). */
  profiles: Record<string, GameStats | null>;
  guilds: Record<string, GuildGameStats | null>;
}

export const useGameStats = create<StatsState>(() => ({ profiles: {}, guilds: {} }));

export async function loadGameStats(userId: string): Promise<void> {
  if (!native) return;
  try {
    const s = toStats(await sc.send("api", "synced_player_stats_and_unlocks", { identifier: userId }));
    useGameStats.setState((st) => ({ profiles: { ...st.profiles, [userId]: s } }));
  } catch (e) {
    // A refresh that fails for a network reason keeps what's shown; a refusal hides it.
    useGameStats.setState((st) => (st.profiles[userId] && !denied(e) ? st : { profiles: { ...st.profiles, [userId]: null } }));
  }
}

export async function loadGuildGameStats(guildId: string): Promise<void> {
  if (!native) return;
  try {
    const d = sc.objOf(await sc.send("api", "guild_player_stats_from_agent_servers", { guild_id: guildId }), ["data"]);
    const g: GuildGameStats = {
      totals: totals(d.totals),
      players: sc.listOf(d.players ?? [], []).map((p) => {
        const c = sc.objOf(p.unlock_counts ?? {}, []);
        return {
          uuid: sc.str(p, "minecraft_uuid"),
          name: sc.str(p, "display_name", "minecraft_name") || "Unknown player",
          mcName: sc.str(p, "minecraft_name") || undefined,
          userId: sc.str(p, "user_id") || undefined,
          servers: num(p.servers),
          totals: totals(p.totals),
          advancements: num(c.advancements),
          missions: num(c.missions),
          achievements: num(c.achievements),
        };
      }),
      recent: sc.listOf(d.recent_unlocks ?? [], []).map((u) => ({ uuid: sc.str(u, "minecraft_uuid"), kind: sc.str(u, "kind") as Unlock["kind"], key: sc.str(u, "key"), title: sc.str(u, "title"), unlockedAt: when(u.unlocked_at) })),
    };
    useGameStats.setState((st) => ({ guilds: { ...st.guilds, [guildId]: g } }));
  } catch (e) {
    // Members without guild.stats.view get 403: the guild table stays hidden for them.
    useGameStats.setState((st) => (st.guilds[guildId] && !denied(e) ? st : { guilds: { ...st.guilds, [guildId]: null } }));
  }
}

/** Show my stats to everyone, or only to me and my guildmates. */
export async function setStatsPublic(on: boolean): Promise<void> {
  try {
    await sc.mutate("api", "set_my_synced_stats_visibility", { public: on }, "PATCH");
    await loadGameStats("me");
  } catch (e) {
    toast({ title: "Couldn't change who sees your stats", body: e instanceof Error ? e.message : String(e), tone: "bad" });
  }
}

export function formatStat(key: StatKey, v: number): string {
  if (key === "playtime_seconds") return v >= 3600 ? `${Math.floor(v / 3600)} h ${Math.floor((v % 3600) / 60)} m` : `${Math.floor(v / 60)} m`;
  if (key === "distance_m") return v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${v} m`;
  return v.toLocaleString();
}

/** Guild servers whose fresh live share has this CultForge user on it, as one comparable string. */
function onServers(userId: string, live = useActivity.getState().live): string {
  return Object.values(live)
    .filter((l) => isFresh(l) && l.status !== "offline" && l.players.some((p) => p.userId === userId))
    .map((l) => l!.serverId)
    .sort()
    .join(",");
}

const REFRESH_MS = 60_000;

/**
 * Keep stats current while they're on screen: load now, again every minute while the window is
 * visible and when it regains focus (agents send stats batches every few minutes; there's no
 * realtime frame for them), and
 * right away when a live share shows `playerId` joining or leaving a guild server.
 */
export function useLiveStats(key: string | null, load: () => Promise<void>, playerId?: string) {
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  useEffect(() => {
    if (!key) return;
    const tick = skipWhileBusy(() => loader.current());
    void tick();
    const timer = window.setInterval(() => {
      if (!document.hidden) void tick();
    }, REFRESH_MS);
    const onFocus = () => void tick();
    window.addEventListener("focus", onFocus);
    let where = playerId ? onServers(playerId) : "";
    const stop = playerId
      ? useActivity.subscribe((s) => {
          const now = onServers(playerId, s.live);
          if (now === where) return;
          where = now;
          void tick();
        })
      : undefined;
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      stop?.();
    };
  }, [key, playerId]);
}
