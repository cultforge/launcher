/**
 * CultForge rank ladder: 30 levels in six tiers of five. Every level has its
 * own title; the tier sets the emblem colours. XP needed per level grows
 * gently so early levels come quickly and 30 is a long-term goal.
 */

export interface Tier {
  id: string;
  name: string;
  /** Emblem gradient, light → dark. */
  colors: [string, string];
  blurb: string;
}

export interface Rank {
  level: number;
  title: string;
  tier: Tier;
  /** Total XP needed to reach this level. */
  xp: number;
}

export const TIERS: Tier[] = [
  { id: "initiate", name: "Initiate", colors: ["#c9c9d1", "#5d5d69"], blurb: "Finding your feet." },
  { id: "forgehand", name: "Forgehand", colors: ["#e8a46a", "#7a3e17"], blurb: "Building things that last." },
  { id: "ironbound", name: "Ironbound", colors: ["#d6e1ee", "#56677c"], blurb: "Steady, trusted, everywhere." },
  { id: "runebound", name: "Runebound", colors: ["#7fd6ff", "#1c5fa8"], blurb: "Masters of the craft." },
  { id: "emberborn", name: "Emberborn", colors: ["#ffb35c", "#c2261f"], blurb: "Legends in the making." },
  { id: "mythforged", name: "Mythforged", colors: ["#f5a8ff", "#5b2bd6"], blurb: "The ones others talk about." },
];

const TITLES = [
  "Spark", "Kindling", "Wanderer", "Scout", "Pathfinder",
  "Apprentice", "Tinkerer", "Builder", "Artisan", "Craftsman",
  "Ironclad", "Vanguard", "Warden", "Sentinel", "Champion",
  "Runesmith", "Arcanist", "Spellwright", "Archmage", "Sage",
  "Flamecaller", "Ashbringer", "Emberlord", "Phoenix", "Inferno",
  "Voidwalker", "Starforger", "Eclipse", "Mythic", "Cultforged",
];

/** Total XP to reach `level` (level 1 needs 0). */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round(60 * Math.pow(level - 1, 1.85));
}

export const RANKS: Rank[] = TITLES.map((title, i) => ({ level: i + 1, title, tier: TIERS[Math.floor(i / 5)], xp: xpForLevel(i + 1) }));

export const MAX_LEVEL = RANKS.length;

export interface RankProgress {
  rank: Rank;
  next?: Rank;
  /** 0..1 progress towards the next level. */
  progress: number;
  xp: number;
  toNext: number;
}

export function rankFor(xp: number): RankProgress {
  const x = Math.max(0, Math.floor(xp));
  let i = 0;
  while (i + 1 < RANKS.length && RANKS[i + 1].xp <= x) i++;
  const rank = RANKS[i];
  const next = RANKS[i + 1];
  const span = next ? next.xp - rank.xp : 1;
  return { rank, next, xp: x, progress: next ? (x - rank.xp) / span : 1, toNext: next ? next.xp - x : 0 };
}

/** Roman numeral for the level's place in its tier (I–V). */
export function division(level: number): string {
  return ["I", "II", "III", "IV", "V"][(level - 1) % 5];
}

/**
 * XP from what the launcher can measure: one point per minute played, a
 * bonus per session and per build, plus any score the CultForge profile has.
 */
export function xpFromActivity(a: { playMinutes: number; sessions?: number; builds?: number; score?: number }): number {
  return Math.round(a.playMinutes + (a.sessions ?? 0) * 15 + (a.builds ?? 0) * 40 + (a.score ?? 0));
}
