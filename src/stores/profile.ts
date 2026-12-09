/**
 * The signed-in player's profile: rank (from launcher activity plus the
 * CultForge profile score), titles and showcase. Desktop reads the profile
 * card through the helper (`api/get_profile_card`, same contract as v2's
 * profileCardApi); the preview uses sample values.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { defaultSkinFor, type SkinSpec } from "@/lib/skin";
import { onSession } from "./account";
import { useSocial } from "./social";

export interface ProfileCard {
  score: number;
  rank: number | null;
  tier: string;
  activeTitle: string | null;
  achievements: number;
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

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      card: native ? null : { score: 2400, rank: 42, tier: "B", activeTitle: "Redstone Tinkerer", achievements: 18 },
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

async function loadCard() {
  const me = useSocial.getState().me;
  if (!me.id) return;
  try {
    const o = sc.objOf(await sc.send("api", "get_profile_card", { identifier: me.id, season: "default", facet_key: "" }), ["data"]);
    useProfile.setState({
      card: {
        score: Number(o.score ?? o.total_score ?? 0) || 0,
        rank: o.rank == null ? null : Number(o.rank) || null,
        tier: String(o.tier ?? "E"),
        activeTitle: typeof o.active_title === "string" ? o.active_title : null,
        achievements: Array.isArray(o.achievements) ? o.achievements.length : 0,
      },
    });
  } catch {
    /* the profile card is optional: rank falls back to launcher activity */
  }
}

export function startProfile() {
  if (!native) return;
  onSession({ signedIn: () => void loadCard(), signedOut: () => useProfile.setState({ card: null }) });
}
