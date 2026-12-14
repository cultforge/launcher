import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { ChatMsg, Guild, GuildMember, GuildPost, GuildRelease } from "@/data/types";
import * as live from "./guildsLive";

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
  /** Load a channel's history (desktop only). */
  openChannel: (guildId: string, channel: string) => void;
  /** Make an invite link for the guild. */
  invite: (guildId: string) => Promise<string | null>;
  /** Last time each channel (guildId/channel) was read, for unread badges. */
  lastRead: Record<string, number>;
  markRead: (guildId: string, channel: string) => void;
  /** Server-side channel state per "guildId/channel" (unread, mentions, rights); empty on older APIs. */
  channelInfo: Record<string, ChannelInfo>;
}

export interface ChannelInfo {
  unread: number;
  mentions: number;
  canPost: boolean;
  canManage: boolean;
  /** The API sent read state for this channel (so it takes mark-read calls). */
  fromServer: boolean;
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

export const useGuilds = create<GuildState>()((set) => ({
  guilds: [],
  activeId: "",
  posts: [],
  members: [],
  chat: [],
  releases: [],
  loading: false,
  lastRead: typeof localStorage === "undefined" ? {} : loadRead(),
  channelInfo: {},
  markRead: (guildId, channel) => {
    if (native) live.markChannelRead(guildId, channel);
    set((s) => {
      const lastRead = { ...s.lastRead, [`${guildId}/${channel}`]: Date.now() };
      localStorage.setItem(READ_KEY, JSON.stringify(lastRead));
      return { lastRead };
    });
  },

  openChannel: (guildId, channel) => {
    if (native) void live.openChannel(guildId, channel);
  },
  invite: (guildId) => live.createInvite(guildId),

  setActive: (id) => set({ activeId: id }),

  rsvp: (postId) => void live.toggleRsvp(postId),

  sendChat: (guildId, channel, text) => void live.sendChat(guildId, channel, text),

  publish: (guildId, post) => void live.publish(guildId, post),

  joinWithCode: (code) => {
    if (code.trim().length < 4) return false;
    void live.joinWithCode(code);
    return true;
  },

  installRelease: (releaseId, opts) => live.installRelease(releaseId, opts),
}));
