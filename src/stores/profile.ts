/**
 * The signed-in player's profile: the CultForge score card (score, global
 * rank, tier, active title, featured achievements; `api/get_profile_card`)
 * plus what only this launcher keeps (showcase builds, bio, room, head).
 * Server catalogs, other players' cards and rankings live in `standing.ts`.
 * The preview uses sample values.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { defaultSkinFor, type SkinSpec } from "@/lib/skin";
import { onSession } from "./account";
import { useSocial } from "./social";

/** `GET /v1/profile/{id}/card` (cultsdk.scoring.profile_card). */
export interface ProfileCard {
  userId: string;
  name: string;
  handle: string;
  score: number;
  /** Global position among verified players, or null when unranked. */
  rank: number | null;
  /** Percentile band: S+, S, A, B, C, D, E. */
  tier: string;
  /** Title id (see `GET /v1/titles`). */
  activeTitle: string | null;
  /** Up to five achievement ids shown on the card. */
  featured: string[];
  /** Unlocked title ids. */
  titles: string[];
  /** Unlocked achievements. */
  achievements: { id: string; rarity: string }[];
  /** Category scores (combat, building, exploration…); empty when unranked. */
  categories: Record<string, number>;
  shareUrl?: string;
  avatarUrl?: string;
}

interface ProfileState {
  card: ProfileCard | null;
  /** Builds shown in the player's space, chosen by them. */
  showcase: string[];
  bio: string;
  /** Room theme for the immersive space. */
  room: "forge" | "night" | "sakura" | "deep";
  /** The player head shown in the space (designed, a Java username, or an uploaded skin). */
  skin: SkinSpec;
  setShowcase: (ids: string[]) => void;
  setBio: (bio: string) => void;
  setRoom: (r: ProfileState["room"]) => void;
  setSkin: (s: SkinSpec) => void;
}

export const SAMPLE_CARD: ProfileCard = {
  userId: "u-you",
  name: "You",
  handle: "you",
  score: 2400,
  rank: 42,
  tier: "B",
  activeTitle: "architect",
  featured: ["worldwalker_start", "day_one_grind"],
  titles: ["architect", "explorer"],
  achievements: [
    { id: "worldwalker_start", rarity: "uncommon" },
    { id: "day_one_grind", rarity: "common" },
    { id: "master_engineer", rarity: "rare" },
  ],
  categories: { combat: 120, progression: 340, survival: 210, activity: 620, exploration: 410, economy: 60, building: 520, social: 90, technology: 30, events: 0 },
  shareUrl: "https://api.cultforge.com/u/u-you",
};

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      card: native ? null : SAMPLE_CARD,
      showcase: [],
      bio: native ? "" : "Builds trains, breaks redstone, hosts Friday raids.",
      room: "forge",
      skin: defaultSkinFor(useSocial.getState().me.hue),
      setShowcase: (showcase) => set({ showcase }),
      setBio: (bio) => set({ bio }),
      setRoom: (room) => set({ room }),
      setSkin: (skin) => set({ skin }),
    }),
    { name: "cultforge.gen3.profile", partialize: (s) => ({ showcase: s.showcase, bio: s.bio, room: s.room, skin: s.skin }) },
  ),
);

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? sc.str(x as Record<string, unknown>, "id", "achievement_id", "title_id") : "")).filter(Boolean) : []);

/** Map the card payload (`data` of the card, active-title and featured-achievements routes). */
export function mapCard(raw: unknown): ProfileCard | null {
  const o = sc.objOf(raw, ["data"]);
  const userId = sc.str(o, "user_id");
  if (!userId) return null;
  const cats: Record<string, number> = {};
  if (o.categories && typeof o.categories === "object") for (const [k, v] of Object.entries(o.categories as Record<string, unknown>)) cats[k] = Number(v) || 0;
  const achievements = Array.isArray(o.achievements)
    ? (o.achievements as unknown[]).map((a) => (a && typeof a === "object" ? { id: sc.str(a as Record<string, unknown>, "id", "achievement_id"), rarity: sc.str(a as Record<string, unknown>, "rarity") || "common" } : { id: String(a), rarity: "common" })).filter((a) => a.id)
    : [];
  const username = sc.str(o, "username");
  const handle = sc.str(o, "handle_name").replace(/^@/, "");
  return {
    userId,
    name: username || handle || "Player",
    handle: handle || username,
    score: Number(o.score ?? 0) || 0,
    rank: o.rank == null ? null : Number(o.rank) || null,
    tier: sc.str(o, "tier") || "E",
    activeTitle: sc.str(o, "active_title") || null,
    featured: strList(o.featured_achievements),
    titles: strList(o.titles),
    achievements,
    categories: cats,
    shareUrl: sc.str(o, "share_url") || undefined,
    avatarUrl: sc.str(o, "avatar_url") || undefined,
  };
}

/** Load (or reload) your card. Rank falls back to launcher activity when it fails. */
export async function loadMyCard(): Promise<void> {
  const me = useSocial.getState().me;
  if (!native || !me.id) return;
  try {
    const card = mapCard(await sc.send("api", "get_profile_card", { identifier: me.id }));
    if (card) useProfile.setState({ card });
  } catch {
    /* the card is optional */
  }
}

export function startProfile() {
  if (!native) return;
  onSession({ signedIn: () => void loadMyCard(), signedOut: () => useProfile.setState({ card: null }) });
}
