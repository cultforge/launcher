import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { ChatMsg, Guild, GuildMember, GuildPost, GuildRelease } from "@/data/types";
import * as mock from "@/data/mock";
import { uid } from "@/lib/rng";
import { useApp } from "./app";
import { simulateGuildSync } from "./guildMock";
import * as live from "./guildsLive";
import { toast } from "./ui";

interface GuildState {
  guilds: Guild[];
  activeId: string;
  posts: GuildPost[];
  members: GuildMember[];
  chat: ChatMsg[];
  releases: GuildRelease[];
  loading: boolean;
  setActive: (id: string) => void;
  rsvp: (postId: string) => void;
  sendChat: (guildId: string, channel: string, text: string) => void;
  publish: (guildId: string, post: Pick<GuildPost, "kind" | "title" | "body" | "startsAt" | "tag">) => void;
  joinWithCode: (code: string) => boolean;
  /** Install, update, or (reinstall) check every file and repair what's wrong. Returns the build id at once. */
  installRelease: (releaseId: string, opts?: { reinstall?: boolean }) => string | null;
  /** Load a channel's history (desktop; the preview has it all in memory). */
  openChannel: (guildId: string, channel: string) => void;
  /** Make an invite link for the guild. */
  invite: (guildId: string) => Promise<string | null>;
  /** Last time each channel (guildId/channel) was read, for unread badges. */
  lastRead: Record<string, number>;
  markRead: (guildId: string, channel: string) => void;
}

const READ_KEY = "cf-gen3-guild-read";
const loadRead = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) ?? "{}");
  } catch {
    return {};
  }
};
/** Unread messages in a channel (not your own). */
export function unreadIn(chat: ChatMsg[], lastRead: Record<string, number>, guildId: string, channel: string): number {
  const since = lastRead[`${guildId}/${channel}`] ?? STARTED - 30 * 60_000;
  let n = 0;
  for (const m of chat) if (m.guildId === guildId && m.channel === channel && !m.mine && m.at > since) n++;
  return n;
}
const STARTED = Date.now();

export const useGuilds = create<GuildState>()((set, get) => ({
  guilds: native ? [] : mock.guilds,
  activeId: native ? "" : "g-ash",
  posts: native ? [] : mock.posts,
  members: native ? [] : mock.members,
  chat: native ? [] : mock.chat,
  releases: native ? [] : mock.releases,
  loading: false,
  lastRead: typeof localStorage === "undefined" ? {} : loadRead(),
  markRead: (guildId, channel) =>
    set((s) => {
      const lastRead = { ...s.lastRead, [`${guildId}/${channel}`]: Date.now() };
      localStorage.setItem(READ_KEY, JSON.stringify(lastRead));
      return { lastRead };
    }),

  openChannel: (guildId, channel) => {
    if (native) void live.openChannel(guildId, channel);
  },
  invite: async (guildId) => {
    if (native) return live.createInvite(guildId);
    const g = get().guilds.find((x) => x.id === guildId);
    return `https://invite.cultforge.com/${g?.tag ?? "CF"}-7Q2K`;
  },

  setActive: (id) => set({ activeId: id }),

  rsvp: (postId) =>
    native
      ? void live.toggleRsvp(postId)
      : set((s) => ({
      posts: s.posts.map((p) => (p.id === postId ? { ...p, rsvp: !p.rsvp, going: (p.going ?? 0) + (p.rsvp ? -1 : 1) } : p)),
    })),

  sendChat: (guildId, channel, text) => {
    if (native) return void live.sendChat(guildId, channel, text);
    const body = text.trim();
    if (!body) return;
    const me = mock.ME;
    set((s) => ({ chat: [...s.chat, { id: uid("c"), guildId, channel, author: me.name, hue: me.hue, text: body, at: Date.now(), mine: true }] }));
  },

  publish: (guildId, post) => {
    if (native) return void live.publish(guildId, post);
    set((s) => ({
      posts: [{ id: uid("gp"), guildId, author: mock.ME.name, at: Date.now(), going: post.kind === "event" ? 1 : undefined, rsvp: post.kind === "event" ? true : undefined, ...post }, ...s.posts],
    }));
    toast({ title: post.kind === "event" ? "Event scheduled" : "Update posted", body: post.title, tone: "ok" });
  },

  joinWithCode: (code) => {
    if (native) {
      if (code.trim().length < 4) return false;
      void live.joinWithCode(code);
      return true;
    }
    const clean = code.trim().toUpperCase();
    if (clean.replace(/[^A-Z0-9]/g, "").length < 8) return false;
    if (get().guilds.some((g) => g.id === "g-lumen")) {
      toast({ title: "You're already in Lumen Collective", tone: "warn" });
      return false;
    }
    const g: Guild = {
      id: "g-lumen", name: "Lumen Collective", tag: "LUM", motto: "Cathedrals, not cobble boxes.", level: 9, xp: 21_000, xpNext: 30_000,
      members: 64, online: 11, hues: [45, 300], role: "Member", founded: Date.now() - 200 * 86_400_000, channels: ["general", "builds"],
    };
    set((s) => ({
      guilds: [...s.guilds, g],
      activeId: g.id,
      posts: [{ id: uid("gp"), guildId: g.id, kind: "news", title: "Welcome to Lumen", body: "Say hi in #general. The cathedral build starts Friday.", author: "Ilse", at: Date.now(), pinned: true, tag: "Welcome" }, ...s.posts],
      members: [...s.members, { id: uid("gm"), guildId: g.id, name: mock.ME.name, hue: mock.ME.hue, role: "Member", presence: "online", xp: 0, joinedAt: Date.now(), me: true }],
    }));
    toast({ title: "Welcome to Lumen Collective", tone: "ok" });
    return true;
  },

  installRelease: (releaseId, opts) => {
    if (native) return live.installRelease(releaseId, opts);
    const r = get().releases.find((x) => x.id === releaseId);
    if (!r) return null;
    const existing = r.buildId && useApp.getState().builds.some((b) => b.id === r.buildId) ? r.buildId : undefined;
    const id = existing ?? `b-${r.id}`;
    simulateGuildSync(r, id, opts);
    if (!existing) set((s) => ({ releases: s.releases.map((x) => (x.id === releaseId ? { ...x, buildId: id } : x)) }));
    return id;
  },
}));
