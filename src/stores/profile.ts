/**
 * The signed-in player's profile: the CultForge score card (score, global
 * rank, tier, active title, featured achievements; `api/get_profile_card`)
 * plus what only this launcher keeps (showcase builds, bio, room, head).
 * Server catalogs, other players' cards and rankings live in `standing.ts`.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { PagePet } from "@/lib/petCare";
import { defaultSkinFor, type CustomSkin, type SkinSpec } from "@/lib/skin";
import { toast } from "./ui";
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

export const POSES = ["stand", "wave", "walk", "sit", "cheer", "point"] as const;
export type Pose = (typeof POSES)[number];
export const PLATFORMS = ["grass", "snow", "sand", "stone", "netherrack", "endstone", "amethyst", "obsidian", "none"] as const;
export const MOTES = ["room", "embers", "snow", "petals", "fireflies", "none"] as const;
export const SECTIONS = ["medals", "stats", "chest", "squad", "journal", "worlds", "pets"] as const;
export const STATS = ["playtime_seconds", "distance_m", "blocks_mined", "items_crafted", "mob_kills", "deaths"] as const;
export type Section = (typeof SECTIONS)[number];

export const MUSIC = ["calm", "adventure", "spooky", "none"] as const;
export const WORLDS = ["none", "cherry", "nether", "end", "snow", "beach"] as const;
export const TIMES = ["sunset", "day", "night", "cycle"] as const;
export const WEATHER = ["clear", "rain", "snow"] as const;

/** What the finished picture goes through (`LAST` in public/space/world.js). -100 to 100 for the first four, 0 to 100 for the rest. */
export interface Shader {
  name?: string;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  bloom: number;
  rays: number;
  haze: number;
  vignette: number;
  grain: number;
  split: number;
  lines: number;
  pixels: number;
  tint: number;
  /** "#rrggbb" or "" */
  shadows: string;
  lights: string;
}
export const PLAIN_SHADER: Shader = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, bloom: 0, rays: 0, haze: 0, vignette: 0, grain: 0, split: 0, lines: 0, pixels: 0, tint: 0, shadows: "", lights: "" };

/** A piece of one of the player's worlds, cut by `read_world_piece`. */
export interface WorldPiece {
  size: [number, number, number];
  at: [number, number, number];
  palette: string[];
  blocks: string;
}

/** What the save says about the player; only shown, never scored. */
export interface WorldFacts {
  level: number;
  hours: number;
  mined: number;
  crafted: number;
  mobs: number;
  deaths: number;
  km: number;
  top: { item: string; count: number }[];
}

/** A world visitors of the page can walk in; its blocks are a `WorldPiece`. */
export interface SharedWorld {
  slot: number;
  version: string;
  name: string;
  seed: string;
  facts: WorldFacts | null;
  size: [number, number, number];
}
export const MOST_WORLDS = 7;

export interface JournalEntry {
  title: string;
  text: string;
  /** YYYY-MM-DD */
  date: string;
}

/** The player's page on me.cultforge.com; the API (`Space` in store.py) checks the same fields. */
export interface PublicPage {
  pose: Pose;
  room: ProfileState["room"];
  /** "#rrggbb", or "" for the room's own light. */
  light: string;
  /** "#rrggbb", or "" for the tier's colour. */
  accent: string;
  platform: (typeof PLATFORMS)[number];
  motes: (typeof MOTES)[number];
  motes_amount: number;
  glow: number;
  zoom: number;
  angle: number;
  ring: boolean;
  name_size: "s" | "m" | "l";
  swap: boolean;
  bio: string;
  greetings: string[];
  hide: string[];
  sections: Section[];
  names: Partial<Record<Section, string>>;
  /** Achievement ids in the order they show; null: all. */
  medals: string[] | null;
  locked: boolean;
  stats: string[] | null;
  squad: { id: string; role: string }[];
  journal: JournalEntry[];
  /** Item ids ("minecraft:campfire"): instead of an achievement's own picture, in the hand, and on the corners of the block. */
  medal_items: Record<string, string>;
  held: string;
  props: string[];
  world: (typeof WORLDS)[number] | "build";
  time: (typeof TIMES)[number];
  weather: (typeof WEATHER)[number];
  /** The `SharedWorld` the player stands in when `world` is "build". */
  build: number | null;
  /** The tame animals visitors meet, at most `MOST_PETS`; the first stands beside the player. */
  pets: PagePet[];
  music: (typeof MUSIC)[number];
  /** Five gems hidden in every world, for visitors to find. */
  gems: boolean;
  shader: Partial<Shader>;
  /** The player's own shaders, to pick from. */
  shaders: Partial<Shader>[];
  skin: CustomSkin | { kind: "username"; username: string } | null;
}

export const PAGE: PublicPage = {
  pose: "wave", room: "night", light: "", accent: "", platform: "grass", motes: "room", motes_amount: 50, glow: 50, zoom: 50, angle: 0, ring: true, name_size: "m", swap: false,
  bio: "", greetings: [], hide: [], sections: [...SECTIONS], names: {}, medals: null, locked: true, stats: null, squad: [], journal: [],
  medal_items: {}, held: "", props: [], world: "none", time: "sunset", weather: "clear", build: null, pets: [], music: "calm", gems: true, shader: {}, shaders: [], skin: null,
};

interface ProfileState {
  card: ProfileCard | null;
  /** Builds shown in the player's space, chosen by them. */
  showcase: string[];
  bio: string;
  /** Room theme for the immersive space. */
  room: "forge" | "night" | "sakura" | "deep";
  /** The player head shown in the space (designed, a Java username, or an uploaded skin). */
  skin: SkinSpec;
  /** What the player set on their public page; the rest is `PAGE`. */
  page: Partial<PublicPage>;
  /** Whose page that is. */
  pageOf: string;
  /** Changed here and not on the server yet. */
  unsent: (keyof PublicPage)[];
  setPage: (change: Partial<PublicPage>) => void;
  /** The worlds on the page, as the server has them; null until they are read. */
  worlds: SharedWorld[] | null;
  setShowcase: (ids: string[]) => void;
  setBio: (bio: string) => void;
  setRoom: (r: ProfileState["room"]) => void;
  setSkin: (s: SkinSpec) => void;
}

let timer = 0;

/** Send what changed, once the player pauses. Only that: a bio from before this existed stays on this PC until it's edited. */
async function sendPage(): Promise<void> {
  const { page, unsent, pageOf } = useProfile.getState();
  if (!native || !unsent.length || pageOf !== useSocial.getState().me.id) return;
  const change: Partial<PublicPage> = Object.fromEntries(unsent.map((k) => [k, page[k]]));
  if (change.greetings) change.greetings = change.greetings.filter((g) => g.trim());
  if (change.journal) change.journal = change.journal.filter((e) => e.text.trim());
  const settled = () => useProfile.setState((s) => ({ unsent: s.unsent.filter((k) => !unsent.includes(k) || s.page[k] !== page[k]) }));
  try {
    await sc.mutate("api", "update_my_space", change as Record<string, unknown>, "PATCH");
    settled();
  } catch (e) {
    // Refused, for example by the word filter: sending it again can't help. Anything else goes out with the next change or sign-in.
    if (e instanceof sc.SidecarError && (e.status === 400 || e.status === 422)) {
      settled();
      toast({ title: "Your public page wasn't updated", body: e.message, tone: "bad" });
    }
  }
}

const later = () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void sendPage(), 900);
};

export const useProfile = create<ProfileState>()(
  persist(
    (set, get) => ({
      card: null,
      showcase: [],
      bio: "",
      room: "forge",
      skin: defaultSkinFor(useSocial.getState().me.hue),
      page: {},
      pageOf: "",
      unsent: [],
      worlds: null,
      setPage: (change) => {
        const keys = Object.keys(change) as (keyof PublicPage)[];
        set((s) => ({ page: { ...s.page, ...change }, unsent: [...new Set([...s.unsent, ...keys])], ...(change.room && { room: change.room }), ...(change.bio !== undefined && { bio: change.bio }) }));
        later();
      },
      setShowcase: (showcase) => set({ showcase }),
      setBio: (bio) => bio !== get().bio && get().setPage({ bio }),
      setRoom: (room) => get().setPage({ room }),
      setSkin: (skin) => {
        set({ skin });
        get().setPage({ skin: skin.kind === "file" ? null : skin }); // an uploaded picture isn't checked by anybody, so it stays here
      },
    }),
    { name: "cultforge.gen3.profile", partialize: (s) => ({ showcase: s.showcase, bio: s.bio, room: s.room, skin: s.skin, page: s.page, pageOf: s.pageOf, unsent: s.unsent }) },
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

/** The page saved on the account, with what this PC still has to send on top. */
async function loadMyPage(): Promise<void> {
  const id = useSocial.getState().me.id;
  if (!native || !id) return;
  if (useProfile.getState().pageOf !== id) useProfile.setState({ page: {}, unsent: [], pageOf: id });
  let saved: Partial<PublicPage>;
  try {
    saved = sc.objOf(await sc.send("api", "get_my_space"), ["data"]) as Partial<PublicPage>;
  } catch {
    return;
  }
  const { page, unsent, skin, bio, room } = useProfile.getState();
  const merged = { ...Object.fromEntries(Object.entries(saved).filter(([k]) => k in PAGE)), ...Object.fromEntries(unsent.map((k) => [k, page[k]])) } as Partial<PublicPage>;
  useProfile.setState({ page: merged, bio: merged.bio ?? bio, room: merged.room ?? room });
  // A head designed here has nothing private in it, so it shows from the start.
  if (merged.skin === undefined && skin.kind === "custom") useProfile.getState().setPage({ skin });
  else void sendPage();
}

const pieces = new Map<string, WorldPiece>(); // blocks of shared worlds, for the preview
const listWorlds = (raw: unknown) => useProfile.setState({ worlds: sc.listOf<SharedWorld>(raw) });

export async function loadWorlds(): Promise<void> {
  if (!native) return;
  const id = useSocial.getState().me.id;
  const raw = await sc.send("api", "list_my_space_worlds");
  if (useSocial.getState().me.id === id) listWorlds(raw);
}

/** Put a world on the page, in the first free place. Returns that place. */
export async function shareWorld(world: { name: string; seed: string; facts: WorldFacts | null; piece: WorldPiece }): Promise<number> {
  const taken = new Set((useProfile.getState().worlds ?? []).map((w) => w.slot));
  const slot = Array.from({ length: MOST_WORLDS }, (_, i) => i + 1).find((n) => !taken.has(n));
  if (!slot) throw new Error(`You can show ${MOST_WORLDS} worlds. Remove one first.`);
  const { piece, ...about } = world;
  listWorlds(await sc.mutate("api", "share_my_space_world", { slot, ...about, ...piece }, "PUT"));
  const now = useProfile.getState().worlds?.find((w) => w.slot === slot);
  if (now) pieces.set(`${slot}-${now.version}`, piece);
  return slot;
}

export async function removeWorld(slot: number): Promise<void> {
  listWorlds(await sc.mutate("api", "remove_my_space_world", { slot }, "DELETE"));
  const { page, setPage } = useProfile.getState();
  if (page.build === slot) setPage({ build: null, ...(page.world === "build" && { world: "none" as const }) });
}

export async function worldPiece({ slot, version }: SharedWorld): Promise<WorldPiece> {
  const key = `${slot}-${version}`, known = pieces.get(key);
  if (known) return known;
  const o = sc.objOf(await sc.send("api", "get_my_space_world", { slot }), ["data"]) as unknown as WorldPiece;
  const piece = { size: o.size, at: o.at, palette: o.palette, blocks: o.blocks };
  pieces.set(key, piece);
  return piece;
}

export function startProfile() {
  if (!native) return;
  onSession({ signedIn: () => void Promise.all([loadMyCard(), loadMyPage(), loadWorlds().catch(() => {})]), signedOut: () => { pieces.clear(); useProfile.setState({ card: null, worlds: null }); } });
}
