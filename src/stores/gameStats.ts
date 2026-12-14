/**
 * Minecraft stats and unlocks from guild servers, as CultForge stores them (the CultAgent on
 * each guild server reports them). Same numbers on every PC: nothing here is computed locally.
 * Visible to the player and their guildmates, or to everyone when the player makes them public.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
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

export interface GuildGameStats {
  totals: StatTotals;
  players: { uuid: string; name: string; userId?: string; servers: number; totals: StatTotals; advancements: number; missions: number }[];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const totals = (o: unknown): StatTotals => {
  const r = (o && typeof o === "object" ? o : {}) as Row;
  return Object.fromEntries(Object.keys(STAT_LABELS).map((k) => [k, num(r[k])])) as StatTotals;
};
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
  } catch {
    useGameStats.setState((st) => ({ profiles: { ...st.profiles, [userId]: null } }));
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
          userId: sc.str(p, "user_id") || undefined,
          servers: num(p.servers),
          totals: totals(p.totals),
          advancements: num(c.advancements),
          missions: num(c.missions),
        };
      }),
    };
    useGameStats.setState((st) => ({ guilds: { ...st.guilds, [guildId]: g } }));
  } catch {
    useGameStats.setState((st) => ({ guilds: { ...st.guilds, [guildId]: null } }));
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
