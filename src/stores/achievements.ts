import { useMemo } from "react";
import { native } from "@/backend/tauri";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ACHIEVEMENTS, achievementPoints, MEDALS, medalFor, progressOf, TITLES, type AchievementProgress, type Stats, type TitleDef } from "@/lib/achievements";
import { challengeProgress, challengeXp, weekActivity, weekKey } from "@/lib/challenges";
import { registerBundlePart } from "@/lib/settingsBundle";
import { DEFAULT_SKIN, faceHex, sameHead } from "@/lib/skin";
import { useLobby } from "@/stores/lobby";
import { rankFor, xpFromActivity, type RankProgress } from "@/lib/ranks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { useHost } from "@/stores/host";
import { useProfile } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { titleRarity, useStanding } from "@/stores/standing";
import { go } from "@/stores/nav";
import { toast } from "@/stores/ui";

interface AchievementState {
  /** Things only the launcher sees happen (not derivable from current state). */
  hosted: number;
  lanPeers: string[];
  /** Medals earned for good (highest step per achievement), so unlocks fire once and never drop. */
  medals: Record<string, number>;
  /** Titles earned for good. */
  titles: string[];
  seeded: boolean;
  /** When each medal step / title was first earned here ("<id>" or "title:<id>"). */
  unlockedAt: Record<string, number>;
  /** Weekly challenges paid out: "w<weekStart>:<challengeId>". */
  challengeLog: string[];
  /** Show a pop-up when something unlocks. */
  toasts: boolean;
  setToasts: (on: boolean) => void;
  equippedTitle: string;
  /** Up to three achievement ids shown in your space. */
  showcase: string[];
  equipTitle: (id: string) => void;
  setShowcase: (ids: string[]) => void;
  metPeer: (id: string) => void;
}

export const useAchievements = create<AchievementState>()(
  persist(
    (set) => ({
      hosted: 0,
      lanPeers: [],
      medals: {},
      titles: [],
      seeded: false,
      toasts: true,
      setToasts: (toasts) => set({ toasts }),
      unlockedAt: {},
      challengeLog: [],
      equippedTitle: "auto",
      showcase: [],
      equipTitle: (equippedTitle) => set({ equippedTitle }),
      setShowcase: (showcase) => set({ showcase: showcase.slice(0, 3) }),
      metPeer: (id) => set((s) => (s.lanPeers.includes(id) ? s : { lanPeers: [...s.lanPeers, id].slice(-500) })),
    }),
    { name: "cultforge.gen3.achievements" },
  ),
);

registerBundlePart({
  id: "achievements",
  label: "Title, pinned medals and launcher-only progress",
  export: () => {
    const { hosted, lanPeers, equippedTitle, showcase, toasts, challengeLog } = useAchievements.getState();
    return { hosted, lanPeers, equippedTitle, showcase, toasts, challengeLog };
  },
  import: (d) => {
    useAchievements.setState(d as Partial<AchievementState>);
  },
});

/** Everything the achievements measure, from current launcher state. */
export function computeStats(): Stats & { baseXp: number } {
  const { builds, content, worlds, backups, sessions } = useApp.getState();
  const { friends } = useSocial.getState();
  const { guilds, chat, posts } = useGuilds.getState();
  const { showcase } = useProfile.getState();
  const skin = useProfile.getState().skin;
  const a = useAchievements.getState();
  const playMin = builds.reduce((n, b) => n + b.playtimeMin, 0);
  const baseXp = xpFromActivity({ playMinutes: playMin, sessions: sessions.length, builds: builds.length, score: useProfile.getState().card?.score ?? 0 });
  const base = rankFor(baseXp);
  return {
    playHours: playMin / 60,
    sessions: sessions.length,
    longestSession: sessions.reduce((m, s) => Math.max(m, s.minutes), 0),
    nightSessions: sessions.filter((s) => new Date(s.startedAt).getHours() < 5).length,
    builds: builds.length,
    mods: content.filter((c) => c.kind === "mod").length,
    loaders: new Set(builds.map((b) => b.loader)).size,
    versions: new Set(builds.map((b) => b.mc)).size,
    shaders: content.filter((c) => c.kind === "shader").length,
    backups: backups.length,
    worlds: worlds.length,
    friends: friends.length,
    messages: chat.filter((m) => m.mine).length,
    rsvps: posts.filter((p) => p.rsvp).length,
    guilds: guilds.length,
    staff: guilds.filter((g) => g.role !== "Member").length,
    guildHours: builds.filter((b) => b.kind === "guild").reduce((n, b) => n + b.playtimeMin, 0) / 60,
    hosted: a.hosted,
    lanPeers: a.lanPeers.length,
    level: base.rank.level,
    customHead: skin.kind !== "custom" || !sameHead(skin, DEFAULT_SKIN) ? 1 : 0,
    showcase: showcase.length,
    baseXp,
  };
}

export type TitleState = Omit<TitleDef, "test"> & { unlocked: boolean };

export interface AchievementSummary {
  stats: Stats;
  list: AchievementProgress[];
  points: number;
  medalCounts: number[];
  titles: TitleState[];
}

export function summarize(base: Stats & { baseXp?: number }, earned: { medals: Record<string, number>; titles: string[] } = useAchievements.getState()): AchievementSummary {
  // Two passes: medals from launcher activity, then the level including achievement points.
  const first = ACHIEVEMENTS.map((d) => progressOf(d, base, earned.medals[d.id]));
  const stats = base.baseXp === undefined ? base : { ...base, level: rankFor(base.baseXp + achievementPoints(first) * 10).rank.level };
  const list = ACHIEVEMENTS.map((d) => progressOf(d, stats, earned.medals[d.id]));
  const medals = Object.fromEntries(list.map((p) => [p.def.id, p.medal]));
  const medalCounts = [0, 0, 0, 0, 0];
  for (const p of list) for (let m = 0; m <= p.medal; m++) medalCounts[medalFor(p.def, m)]++;
  return {
    stats,
    list,
    points: achievementPoints(list),
    medalCounts,
    titles: TITLES.map(({ test, ...t }) => ({ ...t, unlocked: earned.titles.includes(t.id) || test(stats, medals) })),
  };
}

/** Live achievements, recomputed when the underlying state changes. */
export function useAchievementSummary(): AchievementSummary {
  const builds = useApp((s) => s.builds);
  const content = useApp((s) => s.content.length);
  const worlds = useApp((s) => s.worlds.length);
  const backups = useApp((s) => s.backups.length);
  const sessions = useApp((s) => s.sessions.length);
  const friends = useSocial((s) => s.friends.length);
  const chat = useGuilds((s) => s.chat.length);
  const posts = useGuilds((s) => s.posts);
  const guilds = useGuilds((s) => s.guilds);
  const profile = useProfile();
  const a = useAchievements();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => summarize(computeStats(), a), [builds, content, worlds, backups, sessions, friends, chat, posts, guilds, profile, a]);
}

/** Your rank: launcher activity, profile score and achievement points. */
export function useMyRank(): RankProgress {
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions.length);
  const score = useProfile((s) => s.card?.score ?? 0);
  const { points } = useAchievementSummary();
  const log = useAchievements((s) => s.challengeLog);
  return useMemo(
    () => rankFor(xpFromActivity({ playMinutes: builds.reduce((a, b) => a + b.playtimeMin, 0), sessions, builds: builds.length, score, achievementPoints: points }) + challengeXp(log)),
    [builds, sessions, score, points, log],
  );
}

/** Equipped values that mean "the active title on my CultForge card". */
export const SERVER_TITLE = "cf:active";

/**
 * The title on your nameplate. On desktop the CultForge card is the source of
 * truth: "Automatic" and "CultForge title" show the card's active title (what
 * other players see) when it has one. A launcher title is shown on this PC
 * only. Falls back to your rarest launcher title.
 */
export function useEquippedTitle(): TitleState & { source: "cultforge" | "launcher" } {
  const id = useAchievements((s) => s.equippedTitle);
  const { titles } = useAchievementSummary();
  const active = useProfile((s) => s.card?.activeTitle ?? null);
  const catalog = useStanding((s) => s.titles);
  return useMemo(() => {
    const order = ["common", "rare", "epic", "legendary", "mythic"];
    const best = titles.filter((t) => t.unlocked).reduce((a, t) => (order.indexOf(t.rarity) >= order.indexOf(a.rarity) ? t : a), titles[0]);
    if (active && (id === "auto" || id === SERVER_TITLE)) {
      const t = catalog.find((x) => x.id === active);
      return { id: SERVER_TITLE, name: t?.name ?? active.replace(/[_-]+/g, " "), rarity: titleRarity(t), how: t?.description ?? "Your CultForge title", unlocked: true, source: "cultforge" as const };
    }
    const local = id === "auto" || id === SERVER_TITLE ? best : (titles.find((t) => t.id === id && t.unlocked) ?? best);
    return { ...local, source: "launcher" as const };
  }, [id, titles, active, catalog]);
}

/* ---------------------------------------------------------------- watcher */

let started = false;

/** Announce new medals and titles (once each) and count hosted worlds. */
/** Unlocks during the first minute are recorded quietly: that's data loading in, not you earning. */
const QUIET_MS = 60_000;
/** At most one achievement pop-up per this long; more unlocks wait and share the next one. */
const COOLDOWN_MS = 90_000;

export function startAchievements() {
  if (started) return;
  started = true;
  const startedAt = Date.now();
  let timer = 0;
  let flushTimer = 0;
  let lastToast = 0;
  const pending: string[] = [];

  const flush = () => {
    flushTimer = 0;
    if (!pending.length) return;
    const wait = lastToast + COOLDOWN_MS - Date.now();
    if (wait > 0) {
      flushTimer = window.setTimeout(flush, wait);
      return;
    }
    const names = pending.splice(0);
    lastToast = Date.now();
    if (!useAchievements.getState().toasts) return;
    const open = { label: "View", run: () => go({ to: "space", tab: "achievements" }) };
    if (names.length === 1) toast({ title: "Unlocked", body: names[0], tone: "ok", action: open });
    else toast({ title: `${names.length} new unlocks`, body: names.slice(0, 3).join(" · ") + (names.length > 3 ? ` · +${names.length - 3} more` : ""), tone: "ok", action: open });
  };

  const check = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      // Desktop: wait for the real builds, sessions and backups before judging anything.
      if (native && (useApp.getState().source !== "disk" || useApp.getState().loading)) return;
      const st = useAchievements.getState();
      const sum = summarize(computeStats(), st);
      // Earned is for good: keep the highest step ever reached, and every title ever unlocked.
      const medals = { ...st.medals };
      const unlockedAt = { ...st.unlockedAt };
      const now = Date.now();
      // Times are only known for things earned after the first look (older ones stay undated).
      const stamp = (key: string) => {
        if (st.seeded) unlockedAt[key] = now;
      };
      const fresh: string[] = [];
      for (const p of sum.list) {
        const had = st.medals[p.def.id] ?? -1;
        if (p.medal > had) {
          medals[p.def.id] = p.medal;
          stamp(p.def.id);
          fresh.push(`${p.def.name} (${MEDALS[medalFor(p.def, p.medal)]})`);
        }
      }
      const titles = [...st.titles];
      for (const t of sum.titles) {
        if (t.unlocked && !titles.includes(t.id)) {
          titles.push(t.id);
          stamp(`title:${t.id}`);
          fresh.push(`Title: ${t.name}`);
        }
      }
      // Weekly challenges: pay once per challenge per week.
      const app = useApp.getState();
      const wk = weekKey(now);
      const log = [...st.challengeLog];
      for (const c of challengeProgress(weekActivity(app.sessions, app.backups, now))) {
        const key = `${wk}:${c.def.id}`;
        if (c.done && !log.includes(key)) {
          log.push(key);
          fresh.push(`Challenge: ${c.def.name} (+${c.def.xp} XP)`);
        }
      }
      if (!fresh.length && st.seeded) return;
      useAchievements.setState({ medals, titles, unlockedAt, challengeLog: log.slice(-400), seeded: true });
      const quiet = !st.seeded || Date.now() - startedAt < QUIET_MS;
      if (quiet || !fresh.length) return;
      pending.push(...fresh);
      if (!flushTimer) flushTimer = window.setTimeout(flush, 2500);
    }, 1500);
  };
  useApp.subscribe(check);
  useSocial.subscribe(check);
  useGuilds.subscribe(check);
  useProfile.subscribe(check);
  // Count a hosted world each time a host reaches "running".
  const running = new Set<string>();
  useHost.subscribe((s) => {
    for (const [id, h] of Object.entries(s.hosts)) {
      if (h.state === "running" && !running.has(id)) {
        running.add(id);
        useAchievements.setState((a) => ({ hosted: a.hosted + 1 }));
        check();
      } else if (h.state !== "running") running.delete(id);
    }
  });
  // LAN Party: every launcher you've seen online in the lobby.
  useLobby.subscribe((s, p) => {
    if (s.peers === p.peers) return;
    for (const peer of s.peers) if (peer.state === "online" || peer.state === "one-way") useAchievements.getState().metPeer(peer.id);
    check();
  });
  check();
}

/** Start the LAN lobby (it stays off unless enabled) and keep its face in step with your head. */
export function startLobbyFace() {
  const lobby = useLobby.getState();
  lobby.init();
  let last = "";
  const sync = () => {
    const skin = useProfile.getState().skin;
    const key = JSON.stringify(skin);
    if (key === last) return;
    last = key;
    void faceHex(skin)
      .then((face) => useLobby.getState().setFace(face))
      .catch(() => {});
  };
  useProfile.subscribe(sync);
  sync();
}
