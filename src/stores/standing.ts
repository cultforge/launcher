/**
 * CultForge standing beyond your own card: the server's achievement and
 * title catalogs, choosing your active title and featured achievements,
 * other players' cards (real friend profile pages), player rankings and
 * people search. Desktop goes through the helper (`/send/api/*`); the
 * preview uses samples.
 *
 * Helper command ids (ctfgsdk aliases or manifest ids):
 *   list_achievements_catalog, list_titles_catalog, get_profile_card,
 *   set_my_active_title, set_my_featured_achievements, global_player_rankings,
 *   discover_friends, cult_user_search, request_friend.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { Rarity } from "@/lib/achievements";
import { onSession, useAccount } from "./account";
import { mapCard, SAMPLE_CARD, useProfile, type ProfileCard } from "./profile";
import { useSocial } from "./social";
import { loadRequests } from "./socialLive";
import { toast } from "./ui";

type Row = Record<string, unknown>;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface ServerAchievement {
  id: string;
  name: string;
  description: string;
  rarity: string;
  category: string;
}

export interface ServerTitle {
  id: string;
  name: string;
  /** "permanent" | "legendary" | … */
  kind: string;
  description: string;
}

export interface RankingRow {
  rank: number;
  userId: string;
  name: string;
  handle: string;
  score: number;
  tier: string;
  activeTitle: string | null;
  guildName?: string;
}

export interface PersonHit {
  id: string;
  name: string;
  handle: string;
  avatar?: string;
  bot: boolean;
}

export type Load<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; error: string; notFound?: boolean };

interface StandingState {
  achievements: ServerAchievement[];
  titles: ServerTitle[];
  catalogStatus: "idle" | "loading" | "ready" | "error";
  /** Other players' cards by user id. */
  cards: Record<string, Load<ProfileCard>>;
  rankings: RankingRow[];
  rankingsStatus: "idle" | "loading" | "ready" | "error";
  /** A title or featured change in flight. */
  saving: boolean;
}

/* ------------------------------------------------------------------ samples */

const SAMPLE_ACH: ServerAchievement[] = [
  { id: "first_dragon", name: "First Dragon", description: "Defeat a dragon-class entity.", rarity: "rare", category: "combat" },
  { id: "worldwalker_start", name: "Worldwalker", description: "Discover new biomes.", rarity: "uncommon", category: "exploration" },
  { id: "day_one_grind", name: "Day One Grind", description: "Accumulate 24h verified active playtime.", rarity: "common", category: "activity" },
  { id: "end_conqueror", name: "End Conqueror", description: "Complete major End progression.", rarity: "epic", category: "progression" },
  { id: "master_engineer", name: "Master Engineer", description: "Reach high technology score.", rarity: "rare", category: "technology" },
  { id: "thirty_day_streak", name: "30-Day Streak", description: "Maintain a 30-day active streak.", rarity: "legendary", category: "activity" },
];
const SAMPLE_TITLES: ServerTitle[] = [
  { id: "dragonslayer", name: "The Dragonslayer", kind: "permanent", description: "Slay 10 unique dragon-class entities." },
  { id: "architect", name: "The Architect", kind: "permanent", description: "Exceptional building score." },
  { id: "explorer", name: "The Explorer", kind: "permanent", description: "Exceptional exploration score." },
  { id: "industrialist", name: "The Industrialist", kind: "permanent", description: "Exceptional automation score." },
  { id: "warlord", name: "The Warlord", kind: "legendary", description: "Exceptional PvP standing." },
  { id: "worldwalker", name: "Worldwalker", kind: "permanent", description: "Discover most registered biomes." },
];
const SAMPLE_RANKINGS: RankingRow[] = [
  { rank: 1, userId: "f-nova", name: "NovaByte", handle: "nova", score: 18420, tier: "S+", activeTitle: "warlord" },
  { rank: 2, userId: "f-kestrel", name: "Kestrel", handle: "kestrel", score: 16110, tier: "S", activeTitle: "dragonslayer" },
  { rank: 3, userId: "f-moss", name: "MossyCobble", handle: "moss", score: 12990, tier: "S", activeTitle: "architect" },
  { rank: 4, userId: "f-ash", name: "Ashveil", handle: "ash", score: 9870, tier: "A", activeTitle: "explorer" },
  { rank: 5, userId: "f-juno", name: "Juno", handle: "juno", score: 7450, tier: "A", activeTitle: null },
];
const SAMPLE_PEOPLE: PersonHit[] = [
  { id: "p-redstone", name: "RedstoneRita", handle: "rita", bot: false },
  { id: "p-ravine", name: "RavineRunner", handle: "ravine", bot: false },
  { id: "p-rook", name: "Rook", handle: "rook", bot: false },
  { id: "p-chloe", name: "Chloe", handle: "chloe", bot: true },
];

/** A visitor's card in the preview, derived from the id so it stays put. */
function sampleCardFor(id: string): ProfileCard {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const tiers = ["S", "A", "B", "B", "C", "D"];
  const f = useSocial.getState().friends.find((x) => x.id === id);
  return {
    ...SAMPLE_CARD,
    userId: id,
    name: f?.name ?? "Player",
    handle: f?.handle ?? "player",
    score: 800 + (h % 9000),
    rank: 10 + (h % 400),
    tier: tiers[h % tiers.length],
    activeTitle: SAMPLE_TITLES[h % SAMPLE_TITLES.length].id,
    titles: [SAMPLE_TITLES[h % SAMPLE_TITLES.length].id],
    featured: [SAMPLE_ACH[h % SAMPLE_ACH.length].id],
    achievements: [{ id: SAMPLE_ACH[h % SAMPLE_ACH.length].id, rarity: SAMPLE_ACH[h % SAMPLE_ACH.length].rarity }],
    shareUrl: `https://api.cultforge.com/u/${id}`,
  };
}

/* ------------------------------------------------------------------ mapping */

const toAch = (o: Row): ServerAchievement | null => {
  const id = sc.str(o, "id");
  return id ? { id, name: sc.str(o, "name") || id, description: sc.str(o, "description"), rarity: sc.str(o, "rarity") || "common", category: sc.str(o, "category") || "other" } : null;
};
const toTitle = (o: Row): ServerTitle | null => {
  const id = sc.str(o, "id");
  return id ? { id, name: sc.str(o, "name") || id, kind: sc.str(o, "kind") || "permanent", description: sc.str(o, "description") } : null;
};
const toRanking = (o: Row): RankingRow | null => {
  const userId = sc.str(o, "user_id");
  if (!userId) return null;
  const name = sc.str(o, "username");
  const handle = sc.str(o, "handle_name").replace(/^@/, "");
  return {
    rank: Number(o.rank) || 0,
    userId,
    name: name || handle || "Player",
    handle: handle || name,
    score: Number(o.total_score ?? o.score ?? 0) || 0,
    tier: sc.str(o, "tier") || "E",
    activeTitle: sc.str(o, "active_title") || null,
    guildName: sc.str(o, "guild_name") || undefined,
  };
};
export const toPerson = (o: Row): PersonHit | null => {
  const id = sc.str(o, "user_id", "id");
  if (!id) return null;
  const name = sc.str(o, "username", "name");
  const handle = sc.str(o, "handle_name", "handle").replace(/^@/, "");
  return { id, name: name || handle || "Player", handle: handle || name, avatar: sc.avatarUrl(id), bot: sc.str(o, "account_kind") === "bot" };
};

/** Server rarities (common, uncommon, rare, epic, legendary) and title kinds on the launcher's rarity scale. */
export function rarityOf(v: string): Rarity {
  const r = v.toLowerCase();
  if (r === "legendary") return "legendary";
  if (r === "epic") return "epic";
  if (r === "rare" || r === "uncommon") return "rare";
  if (r === "mythic") return "mythic";
  return "common";
}
export const titleRarity = (t: ServerTitle | undefined): Rarity => (t?.kind === "legendary" ? "legendary" : "epic");

/** Tier colours for the S+…E bands. */
export const TIER_TONE: Record<string, string> = { "S+": "#ff5fa8", S: "#ffb84d", A: "#b77cff", B: "#5fb4ff", C: "#5fd39a", D: "#b9bfca", E: "#7c818c" };

/* -------------------------------------------------------------------- store */

export const useStanding = create<StandingState>()(() => ({
  achievements: native ? [] : SAMPLE_ACH,
  titles: native ? [] : SAMPLE_TITLES,
  catalogStatus: native ? "idle" : "ready",
  cards: {},
  rankings: native ? [] : SAMPLE_RANKINGS,
  rankingsStatus: native ? "idle" : "ready",
  saving: false,
}));

export async function loadCatalogs(force = false) {
  if (!native) return;
  const s = useStanding.getState();
  if (!force && (s.catalogStatus === "ready" || s.catalogStatus === "loading")) return;
  useStanding.setState({ catalogStatus: "loading" });
  try {
    const [a, t] = await Promise.all([sc.send("api", "list_achievements_catalog"), sc.send("api", "list_titles_catalog")]);
    useStanding.setState({
      achievements: sc.listOf(a).map(toAch).filter((x): x is ServerAchievement => !!x),
      titles: sc.listOf(t).map(toTitle).filter((x): x is ServerTitle => !!x),
      catalogStatus: "ready",
    });
  } catch {
    useStanding.setState({ catalogStatus: "error" });
  }
}

export async function loadRankings(force = false) {
  if (!native) return;
  const s = useStanding.getState();
  if (!force && (s.rankingsStatus === "ready" || s.rankingsStatus === "loading")) return;
  useStanding.setState({ rankingsStatus: "loading" });
  try {
    const raw = await sc.send("api", "global_player_rankings");
    useStanding.setState({ rankings: sc.listOf(raw).map(toRanking).filter((x): x is RankingRow => !!x), rankingsStatus: "ready" });
  } catch {
    useStanding.setState({ rankingsStatus: "error" });
  }
}

/** Someone's card (friend profile pages). Cached for the session; `force` reloads. */
export async function loadCard(userId: string, force = false) {
  if (!userId) return;
  const prev = useStanding.getState().cards[userId];
  if (!force && prev && prev.status !== "error") return;
  const put = (v: Load<ProfileCard>) => useStanding.setState((s) => ({ cards: { ...s.cards, [userId]: v } }));
  if (!native) {
    put({ status: "ready", data: sampleCardFor(userId) });
    return;
  }
  put({ status: "loading" });
  try {
    const card = mapCard(await sc.send("api", "get_profile_card", { identifier: userId }));
    if (!card) throw new Error("CultForge returned an empty profile");
    put({ status: "ready", data: card });
  } catch (e) {
    put({ status: "error", error: errMsg(e), notFound: e instanceof sc.SidecarError && e.status === 404 });
  }
}

/** Show a server title on your card. The server only accepts titles you've unlocked. */
export async function setActiveTitle(titleId: string): Promise<boolean> {
  const card = useProfile.getState().card;
  if (!card) return false;
  if (!native) {
    useProfile.setState({ card: { ...card, activeTitle: titleId } });
    return true;
  }
  useStanding.setState({ saving: true });
  try {
    const next = mapCard(await sc.mutate("api", "set_my_active_title", { title_id: titleId }, "PATCH"));
    useProfile.setState({ card: next ?? { ...card, activeTitle: titleId } });
    return true;
  } catch (e) {
    toast({ title: "Couldn't change your title", body: errMsg(e), tone: "bad" });
    return false;
  } finally {
    useStanding.setState({ saving: false });
  }
}

/** Up to five unlocked achievements on your card (an empty list clears them). */
export async function setFeatured(ids: string[]): Promise<boolean> {
  const card = useProfile.getState().card;
  if (!card) return false;
  const list = ids.slice(0, 5);
  if (!native) {
    useProfile.setState({ card: { ...card, featured: list } });
    return true;
  }
  const before = card.featured;
  useProfile.setState({ card: { ...card, featured: list } });
  useStanding.setState({ saving: true });
  try {
    const next = mapCard(await sc.mutate("api", "set_my_featured_achievements", { achievement_ids: list }, "PATCH"));
    if (next) useProfile.setState({ card: next });
    return true;
  } catch (e) {
    const cur = useProfile.getState().card;
    if (cur) useProfile.setState({ card: { ...cur, featured: before } });
    toast({ title: "Couldn't update featured achievements", body: errMsg(e), tone: "bad" });
    return false;
  } finally {
    useStanding.setState({ saving: false });
  }
}

/**
 * People search for "Add friend": prefix search on username or handle
 * (`discover_friends`, 2+ characters). When that finds nobody, an exact
 * username lookup (`cult_user_search`, scope=username) catches names the
 * prefix index missed.
 */
export async function searchPeople(query: string, signal?: AbortSignal): Promise<PersonHit[]> {
  const q = query.replace(/^@/, "").trim();
  if (q.length < 2) return [];
  if (!native) {
    const n = q.toLowerCase();
    return SAMPLE_PEOPLE.filter((p) => p.name.toLowerCase().startsWith(n) || p.handle.startsWith(n));
  }
  const meId = useSocial.getState().me.id;
  const raw = await sc.send("api", "discover_friends", { query: q, limit: 20 }, signal);
  const hits = sc.listOf(raw).map(toPerson).filter((p): p is PersonHit => !!p && p.id !== meId);
  if (hits.length) return hits;
  try {
    const one = toPerson(sc.objOf(await sc.send("api", "cult_user_search", { query: q, scope: "username" }, signal), ["data"]));
    return one && one.id !== meId ? [one] : [];
  } catch (e) {
    if (e instanceof sc.SidecarError && e.status === 404) return [];
    throw e;
  }
}

/** Send a friend request by user id (or username). Returns true when it went through. */
export async function requestFriend(target: string, label: string): Promise<boolean> {
  if (!native) {
    useSocial.getState().addFriend(label);
    return true;
  }
  try {
    await sc.mutate("api", "request_friend", { target });
    toast({ title: `Friend request sent to ${label}`, tone: "ok" });
    await loadRequests().catch(() => {});
    return true;
  } catch (e) {
    toast({ title: `Couldn't add ${label}`, body: errMsg(e), tone: "bad" });
    return false;
  }
}

let started = false;
export function startStanding() {
  if (started || !native) return;
  started = true;
  onSession({
    signedIn: () => void loadCatalogs(true),
    signedOut: () => useStanding.setState({ cards: {}, rankings: [], rankingsStatus: "idle" }),
  });
  if (useAccount.getState().status === "signed-in") void loadCatalogs(true);
}
