import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ACHIEVEMENTS, achievementPoints, MEDALS, medalFor, progressOf, TITLES, type AchievementProgress, type Stats, type TitleDef } from "@/lib/achievements";
import { registerBundlePart } from "@/lib/settingsBundle";
import { DEFAULT_SKIN, faceHex, sameHead } from "@/lib/skin";
import { useLobby } from "@/stores/lobby";
import { rankFor, xpFromActivity, type RankProgress } from "@/lib/ranks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { useHost } from "@/stores/host";
import { useProfile } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { toast } from "@/stores/ui";

interface AchievementState {
  /** Things only the launcher sees happen (not derivable from current state). */
  hosted: number;
  lanPeers: string[];
  /** Medals already announced, so unlock toasts fire once. */
  medals: Record<string, number>;
  titles: string[];
  seeded: boolean;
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
    const { hosted, lanPeers, equippedTitle, showcase } = useAchievements.getState();
    return { hosted, lanPeers, equippedTitle, showcase };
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

export function summarize(base: Stats & { baseXp?: number }): AchievementSummary {
  // Two passes: medals from launcher activity, then the level including achievement points.
  const first = ACHIEVEMENTS.map((d) => progressOf(d, base));
  const stats = base.baseXp === undefined ? base : { ...base, level: rankFor(base.baseXp + achievementPoints(first) * 10).rank.level };
  const list = ACHIEVEMENTS.map((d) => progressOf(d, stats));
  const medals = Object.fromEntries(list.map((p) => [p.def.id, p.medal]));
  const medalCounts = [0, 0, 0, 0, 0];
  for (const p of list) for (let m = 0; m <= p.medal; m++) medalCounts[medalFor(p.def, m)]++;
  return {
    stats,
    list,
    points: achievementPoints(list),
    medalCounts,
    titles: TITLES.map(({ test, ...t }) => ({ ...t, unlocked: test(stats, medals) })),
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
  return useMemo(() => summarize(computeStats()), [builds, content, worlds, backups, sessions, friends, chat, posts, guilds, profile, a.hosted, a.lanPeers.length]);
}

/** Your rank: launcher activity, profile score and achievement points. */
export function useMyRank(): RankProgress {
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions.length);
  const score = useProfile((s) => s.card?.score ?? 0);
  const { points } = useAchievementSummary();
  return useMemo(
    () => rankFor(xpFromActivity({ playMinutes: builds.reduce((a, b) => a + b.playtimeMin, 0), sessions, builds: builds.length, score, achievementPoints: points })),
    [builds, sessions, score, points],
  );
}

/** The equipped title, falling back to Newcomer if it's no longer unlocked. */
export function useEquippedTitle(): TitleState {
  const id = useAchievements((s) => s.equippedTitle);
  const { titles } = useAchievementSummary();
  const order = ["common", "rare", "epic", "legendary", "mythic"];
  const best = titles.filter((t) => t.unlocked).reduce((a, t) => (order.indexOf(t.rarity) >= order.indexOf(a.rarity) ? t : a), titles[0]);
  return id === "auto" ? best : (titles.find((t) => t.id === id && t.unlocked) ?? best);
}

/* ---------------------------------------------------------------- watcher */

let started = false;

/** Announce new medals and titles (once each) and count hosted worlds. */
export function startAchievements() {
  if (started) return;
  started = true;
  let timer = 0;
  const check = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const sum = summarize(computeStats());
      const st = useAchievements.getState();
      const medals = Object.fromEntries(sum.list.map((p) => [p.def.id, p.medal]));
      const titles = sum.titles.filter((t) => t.unlocked).map((t) => t.id);
      if (st.seeded) {
        for (const p of sum.list) {
          if (p.medal > (st.medals[p.def.id] ?? -1)) {
            toast({ title: `Achievement · ${p.def.name}`, body: `${MEDALS[medalFor(p.def, p.medal)]} medal unlocked`, tone: "ok" });
          }
        }
        for (const t of sum.titles) {
          if (t.unlocked && !st.titles.includes(t.id)) toast({ title: `New title · ${t.name}`, body: "Equip it in your space.", tone: "ok" });
        }
      }
      useAchievements.setState({ medals, titles, seeded: true });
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
