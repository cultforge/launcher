/**
 * Achievements and titles, in the spirit of battle-royale profiles: every
 * achievement has five medal tiers (Bronze → Diamond) earned from what the
 * launcher can measure; medals give Achievement Points (AP), and titles with
 * rarities unlock from ranks and medals. Pure data + maths; the store wires
 * it to live state.
 */

export type Medal = 0 | 1 | 2 | 3 | 4;
export const MEDALS = ["Bronze", "Silver", "Gold", "Platinum", "Diamond"] as const;
export const MEDAL_COLORS: [string, string][] = [
  ["#e7a56d", "#7a4520"],
  ["#e9eef5", "#7d8796"],
  ["#ffe27a", "#b8741a"],
  ["#c9f3ff", "#4d8fa8"],
  ["#b8fbff", "#7a5cff"],
];
export const MEDAL_AP = [5, 10, 20, 40, 80];

export type Category = "play" | "build" | "social" | "guild" | "style";
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "play", label: "Play" },
  { id: "build", label: "Builder" },
  { id: "social", label: "Social" },
  { id: "guild", label: "Guild & LAN" },
  { id: "style", label: "Style" },
];

export interface Stats {
  playHours: number;
  sessions: number;
  longestSession: number;
  nightSessions: number;
  builds: number;
  mods: number;
  loaders: number;
  versions: number;
  shaders: number;
  backups: number;
  worlds: number;
  friends: number;
  messages: number;
  rsvps: number;
  guilds: number;
  staff: number;
  guildHours: number;
  hosted: number;
  lanPeers: number;
  level: number;
  customHead: number;
  showcase: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  /** "{n}" is replaced with the next threshold. */
  goal: string;
  category: Category;
  icon: string;
  metric: keyof Stats;
  /** Thresholds for Bronze..Diamond (fewer for one-off achievements). */
  tiers: number[];
  unit?: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "time", name: "Time Well Spent", goal: "Play for {n} hours", category: "play", icon: "clock", metric: "playHours", tiers: [1, 10, 50, 200, 1000], unit: "h" },
  { id: "regular", name: "Regular", goal: "Start {n} sessions", category: "play", icon: "play", metric: "sessions", tiers: [5, 25, 100, 400, 1500] },
  { id: "marathon", name: "Marathon", goal: "Play {n} minutes in one go", category: "play", icon: "timer", metric: "longestSession", tiers: [60, 120, 240, 360, 600], unit: "min" },
  { id: "owl", name: "Night Owl", goal: "Start {n} sessions between midnight and 5 am", category: "play", icon: "moon", metric: "nightSessions", tiers: [1, 5, 15, 40, 100] },
  { id: "climber", name: "Climber", goal: "Reach level {n}", category: "play", icon: "mountain", metric: "level", tiers: [10, 30, 50, 75, 100] },
  { id: "collector", name: "Collector", goal: "Own {n} builds", category: "build", icon: "boxes", metric: "builds", tiers: [1, 3, 6, 12, 25] },
  { id: "modder", name: "Modder", goal: "Install {n} mods", category: "build", icon: "puzzle", metric: "mods", tiers: [10, 50, 150, 400, 1000] },
  { id: "polyglot", name: "Loader Polyglot", goal: "Use {n} different loaders", category: "build", icon: "layers", metric: "loaders", tiers: [2, 3, 4, 5] },
  { id: "traveller", name: "Time Traveller", goal: "Play {n} Minecraft versions", category: "build", icon: "history", metric: "versions", tiers: [2, 3, 5, 8, 12] },
  { id: "shaders", name: "Light Chaser", goal: "Collect {n} shader packs", category: "build", icon: "sun", metric: "shaders", tiers: [1, 3, 6, 10, 20] },
  { id: "archivist", name: "Archivist", goal: "Make {n} backups", category: "build", icon: "archive", metric: "backups", tiers: [1, 5, 15, 40, 100] },
  { id: "worldsmith", name: "Worldsmith", goal: "Keep {n} worlds", category: "build", icon: "globe", metric: "worlds", tiers: [1, 5, 10, 25, 50] },
  { id: "friendly", name: "Friendly", goal: "Have {n} friends", category: "social", icon: "users", metric: "friends", tiers: [1, 5, 15, 40, 100] },
  { id: "chatter", name: "Chatterbox", goal: "Send {n} guild messages", category: "social", icon: "message", metric: "messages", tiers: [1, 25, 100, 500, 2000] },
  { id: "squad", name: "Squad Up", goal: "RSVP to {n} events", category: "social", icon: "calendar", metric: "rsvps", tiers: [1, 3, 10, 25, 60] },
  { id: "sworn", name: "Sworn In", goal: "Join {n} guild", category: "guild", icon: "shield", metric: "guilds", tiers: [1, 2, 3] },
  { id: "officer", name: "Officer Material", goal: "Hold a staff role in {n} guild", category: "guild", icon: "crown", metric: "staff", tiers: [1, 2] },
  { id: "loyal", name: "Guild Loyal", goal: "Play guild builds for {n} hours", category: "guild", icon: "flag", metric: "guildHours", tiers: [5, 25, 100, 300, 1000], unit: "h" },
  { id: "host", name: "Host with the Most", goal: "Host {n} worlds", category: "guild", icon: "radio", metric: "hosted", tiers: [1, 5, 15, 40, 100] },
  { id: "lan", name: "LAN Party", goal: "Meet {n} players in the LAN lobby", category: "guild", icon: "wifi", metric: "lanPeers", tiers: [1, 3, 6, 10, 20] },
  { id: "face", name: "New Face", goal: "Customise your head", category: "style", icon: "smile", metric: "customHead", tiers: [1] },
  { id: "showoff", name: "Show-off", goal: "Showcase {n} builds in your space", category: "style", icon: "sparkles", metric: "showcase", tiers: [1, 3] },
];

export interface AchievementProgress {
  def: AchievementDef;
  value: number;
  /** Highest medal earned, -1 for none. */
  medal: number;
  /** Next threshold, if any. */
  next?: number;
  /** 0..1 towards the next medal (1 when maxed). */
  progress: number;
  maxed: boolean;
}

/** Progress from live stats; `earned` (a medal already won) is kept even if the stat drops. */
export function progressOf(def: AchievementDef, stats: Stats, earned = -1): AchievementProgress {
  const value = Math.floor(stats[def.metric] ?? 0);
  let medal = -1;
  while (medal + 1 < def.tiers.length && value >= def.tiers[medal + 1]) medal++;
  medal = Math.min(def.tiers.length - 1, Math.max(medal, earned));
  const maxed = medal === def.tiers.length - 1;
  const next = maxed ? undefined : def.tiers[medal + 1];
  const prev = medal >= 0 ? def.tiers[medal] : 0;
  return { def, value, medal, next, maxed, progress: maxed ? 1 : Math.max(0, Math.min(1, (value - prev) / ((next ?? 1) - prev))) };
}

/** Medal colour for an earned step: one-off achievements are Gold, two-step ones Silver then Gold. */
export function medalFor(def: AchievementDef, medal: number): Medal {
  if (medal < 0) return 0;
  if (def.tiers.length === 1) return 2;
  if (def.tiers.length === 2) return (medal + 1) as Medal;
  return Math.min(4, medal) as Medal;
}

export function achievementPoints(list: AchievementProgress[]): number {
  return list.reduce((a, p) => {
    for (let m = 0; m <= p.medal; m++) a += MEDAL_AP[medalFor(p.def, m)];
    return a;
  }, 0);
}

/* ------------------------------------------------------------------ titles */

export type Rarity = "common" | "rare" | "epic" | "legendary" | "mythic";
export const RARITY_LABEL: Record<Rarity, string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary", mythic: "Mythic" };

export interface TitleDef {
  id: string;
  name: string;
  rarity: Rarity;
  how: string;
  test: (s: Stats, medals: Record<string, number>) => boolean;
}

const lvl = (n: number) => (s: Stats) => s.level >= n;
const medalAt = (id: string, m: number) => (_s: Stats, medals: Record<string, number>) => (medals[id] ?? -1) >= m;

export const TITLES: TitleDef[] = [
  { id: "newcomer", name: "Newcomer", rarity: "common", how: "Everyone starts here", test: () => true },
  { id: "woodcutter", name: "Woodcutter", rarity: "common", how: "Reach level 5", test: lvl(5) },
  { id: "stonemason", name: "Stonemason", rarity: "common", how: "Reach Stone (level 11)", test: lvl(11) },
  { id: "tinkerer", name: "Tinkerer", rarity: "rare", how: "Reach Copper (level 21)", test: lvl(21) },
  { id: "ironclad", name: "Ironclad", rarity: "rare", how: "Reach Iron (level 31)", test: lvl(31) },
  { id: "goldsmith", name: "Goldsmith", rarity: "epic", how: "Reach Gold (level 41)", test: lvl(41) },
  { id: "enchanter", name: "Enchanter", rarity: "epic", how: "Reach Lapis (level 51)", test: lvl(51) },
  { id: "baron", name: "Emerald Baron", rarity: "epic", how: "Reach Emerald (level 61)", test: lvl(61) },
  { id: "vanguard", name: "Diamond Vanguard", rarity: "legendary", how: "Reach Diamond (level 71)", test: lvl(71) },
  { id: "netherborn", name: "Netherborn", rarity: "legendary", how: "Reach Netherite (level 81)", test: lvl(81) },
  { id: "mythforged", name: "Mythforged", rarity: "mythic", how: "Reach Mythforged (level 91)", test: lvl(91) },
  { id: "cultforged", name: "Cultforged", rarity: "mythic", how: "Reach level 100", test: lvl(100) },
  { id: "owl", name: "Night Owl", rarity: "rare", how: "Gold in Night Owl", test: medalAt("owl", 2) },
  { id: "marathoner", name: "Marathoner", rarity: "epic", how: "Platinum in Marathon", test: medalAt("marathon", 3) },
  { id: "hoarder", name: "Mod Hoarder", rarity: "epic", how: "Gold in Modder", test: medalAt("modder", 2) },
  { id: "traveller", name: "Time Traveller", rarity: "rare", how: "Silver in Time Traveller", test: medalAt("traveller", 1) },
  { id: "partyhost", name: "Party Host", rarity: "rare", how: "Silver in Host with the Most", test: medalAt("host", 1) },
  { id: "socialite", name: "Socialite", rarity: "rare", how: "Gold in Friendly", test: medalAt("friendly", 2) },
  { id: "stalwart", name: "Guild Stalwart", rarity: "epic", how: "Gold in Guild Loyal", test: medalAt("loyal", 2) },
  { id: "archivist", name: "Archivist", rarity: "rare", how: "Gold in Archivist", test: medalAt("archivist", 2) },
  { id: "lightchaser", name: "Light Chaser", rarity: "rare", how: "Gold in Light Chaser", test: medalAt("shaders", 2) },
  { id: "lanlegend", name: "LAN Legend", rarity: "legendary", how: "Platinum in LAN Party", test: medalAt("lan", 3) },
  {
    id: "completionist",
    name: "Completionist",
    rarity: "mythic",
    how: "Earn every achievement's top medal",
    test: (_s, m) => ACHIEVEMENTS.every((a) => (m[a.id] ?? -1) >= a.tiers.length - 1),
  },
];
