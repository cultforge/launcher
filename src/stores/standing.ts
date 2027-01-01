/**
 * CultForge standing beyond your own card: the server's achievement and
 * title catalogs, choosing your active title and featured achievements,
 * other players' cards (real friend profile pages), player rankings and
 * people search, through the helper (`/send/api/*`).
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
import { mapCard, useProfile, type ProfileCard } from "./profile";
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
  achievements: [],
  titles: [],
  catalogStatus: native ? "idle" : "ready",
  cards: {},
  rankings: [],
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

export interface GuildRankRow {
  rank: number;
  guildId: string;
  name: string;
  score: number;
  tier: string;
  verified: boolean;
}
export type Board = { kind: "guild"; guildId: string } | { kind: "players" } | { kind: "guilds" };

/** One ranking board, ranked by the server. Throws when it can't be loaded. */
export async function fetchBoard(b: Board): Promise<RankingRow[] | GuildRankRow[]> {
  if (b.kind === "guilds") {
    return sc.listOf(await sc.send("api", "global_guild_rankings", { limit: 100 })).map((o) => ({
      rank: Number(o.rank) || 0,
      guildId: sc.str(o, "guild_id"),
      name: sc.str(o, "guild_name") || "Guild",
      score: Number(o.total_score) || 0,
      tier: sc.str(o, "tier") || "E",
      verified: sc.str(o, "verification_status") === "verified",
    }));
  }
  const raw = b.kind === "players" ? await sc.send("api", "global_player_rankings", { limit: 100 }) : await sc.send("guilds", "guild_leaderboard_rankings", { guild_id: b.guildId, board: "score", limit: 100 });
  return sc.listOf(raw).map(toRanking).filter((x): x is RankingRow => !!x);
}

/** Someone's card (friend profile pages). Cached for the session; `force` reloads. */
export async function loadCard(userId: string, force = false) {
  if (!userId) return;
  const prev = useStanding.getState().cards[userId];
  if (!force && prev && prev.status !== "error") return;
  const put = (v: Load<ProfileCard>) => useStanding.setState((s) => ({ cards: { ...s.cards, [userId]: v } }));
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
