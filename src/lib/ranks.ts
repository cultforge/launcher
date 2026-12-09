/**
 * CultForge rank ladder: 100 levels in ten tiers of ten, named after
 * Minecraft materials. Each tier has its own emblem shape, colours, motion
 * and cosmetic unlocks; each level inside a tier is a division (I–X). XP per
 * level grows steadily so the first tiers come quickly and 100 is a
 * long-term goal.
 */

export type TierEffect = "none" | "grain" | "patina" | "sheen" | "sparkle" | "runes" | "glint" | "prism" | "embers" | "astral";

export interface Tier {
  id: string;
  index: number;
  name: string;
  /** Flavour role shown with the tier ("Mason", "Enchanter"…). */
  role: string;
  /** Emblem gradient, light → dark, plus an accent for glows and text. */
  colors: [string, string];
  accent: string;
  blurb: string;
  effect: TierEffect;
  /** Cosmetics unlocked on reaching the tier. */
  perks: string[];
}

export interface Rank {
  level: number;
  /** "Iron IV"; level 100 is "Cultforged". */
  title: string;
  division: string;
  tier: Tier;
  /** Total XP needed to reach this level. */
  xp: number;
}

export const TIERS: Tier[] = [
  { id: "wood", index: 0, name: "Wood", role: "Sapling", colors: ["#d9a66b", "#6b4320"], accent: "#e6b37a", blurb: "Punching trees, finding your feet.", effect: "grain", perks: ["Wood emblem", "Profile frame: Oak"] },
  { id: "stone", index: 1, name: "Stone", role: "Mason", colors: ["#c4c8cf", "#4d5260"], accent: "#cfd4dc", blurb: "Tools that don't snap.", effect: "none", perks: ["Stone emblem", "Profile frame: Cobble", "Chat name tint"] },
  { id: "copper", index: 2, name: "Copper", role: "Tinker", colors: ["#f0a273", "#2e8c7a"], accent: "#f2a77c", blurb: "Wiring things up, slowly oxidising.", effect: "patina", perks: ["Copper emblem with patina", "Space room: Workshop"] },
  { id: "iron", index: 3, name: "Iron", role: "Ironclad", colors: ["#eef2f7", "#5d6b7d"], accent: "#dfe6ef", blurb: "Steady, trusted, everywhere.", effect: "sheen", perks: ["Polished emblem", "Nameplate: Iron", "Head accessory: Headband"] },
  { id: "gold", index: 4, name: "Gold", role: "Goldsmith", colors: ["#ffe27a", "#b8741a"], accent: "#ffd65c", blurb: "Shiny, a little reckless.", effect: "sparkle", perks: ["Gold emblem with sparkles", "Nameplate: Gilded", "Profile frame: Gold leaf"] },
  { id: "lapis", index: 5, name: "Lapis", role: "Enchanter", colors: ["#7ea8ff", "#1c2f8f"], accent: "#8fb0ff", blurb: "Runes, levels and a little magic.", effect: "runes", perks: ["Rune-circle emblem", "Space room: Enchanting hall", "Head accessory: Glasses"] },
  { id: "emerald", index: 6, name: "Emerald", role: "Trader", colors: ["#7dffb2", "#0f7a4a"], accent: "#6cf5a6", blurb: "Everyone wants to deal with you.", effect: "glint", perks: ["Faceted emblem", "Nameplate: Emerald", "Chat badge"] },
  { id: "diamond", index: 7, name: "Diamond", role: "Vanguard", colors: ["#b8fbff", "#1e8fb0"], accent: "#8ff3ff", blurb: "The gear people remember.", effect: "prism", perks: ["Prismatic emblem", "Profile frame: Diamond", "Head accessory: Crown"] },
  { id: "netherite", index: 8, name: "Netherite", role: "Netherborn", colors: ["#7a6a72", "#1c1418"], accent: "#ff7a3d", blurb: "Forged in lava, doesn't burn.", effect: "embers", perks: ["Molten emblem with embers", "Nameplate: Molten", "Head accessory: Horns"] },
  { id: "mythforged", index: 9, name: "Mythforged", role: "Mythic", colors: ["#f2b8ff", "#4a1fd1"], accent: "#e39bff", blurb: "The ones others tell stories about.", effect: "astral", perks: ["Astral emblem", "Nameplate: Astral", "Head accessory: Halo", "Level 100: Cultforged crown"] },
];

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/** Total XP to reach `level` (level 1 needs 0). */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round(40 * Math.pow(level - 1, 1.9));
}

export const RANKS: Rank[] = Array.from({ length: 100 }, (_, i) => {
  const tier = TIERS[Math.floor(i / 10)];
  const division = ROMAN[i % 10];
  return { level: i + 1, title: i === 99 ? "Cultforged" : `${tier.name} ${division}`, division, tier, xp: xpForLevel(i + 1) };
});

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

/** Roman numeral for the level's place in its tier (I–X). */
export function division(level: number): string {
  return ROMAN[(level - 1) % 10];
}

/** Next tier's first rank, if any. */
export function nextTier(level: number): Rank | undefined {
  return RANKS[Math.floor((level - 1) / 10) * 10 + 10];
}

/**
 * XP from what the launcher can measure: one point per minute played, a
 * bonus per session and per build, achievement points, plus any score the
 * CultForge profile has.
 */
export function xpFromActivity(a: { playMinutes: number; sessions?: number; builds?: number; score?: number; achievementPoints?: number }): number {
  return Math.round(a.playMinutes + (a.sessions ?? 0) * 15 + (a.builds ?? 0) * 40 + (a.score ?? 0) + (a.achievementPoints ?? 0) * 10);
}
