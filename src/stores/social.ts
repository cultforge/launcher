import { create } from "zustand";
import type { DmThread, Friend, FriendRequest, Me, Notice } from "@/data/types";
import * as live from "./socialLive";

interface SocialState {
  me: Me;
  friends: Friend[];
  /** People you have DMs with who aren't friends (desktop). */
  peers: Friend[];
  requests: FriendRequest[];
  notices: Notice[];
  threads: DmThread[];
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismissNotice: (id: string) => void;
  accept: (requestId: string) => void;
  decline: (requestId: string) => void;
  addFriend: (handle: string) => void;
  removeFriend: (id: string) => void;
  openThread: (friendId: string) => void;
  send: (threadId: string, text: string) => void;
  readThread: (threadId: string) => void;
}

/** Social data comes from the account (socialLive); the browser preview has none. */
export const useSocial = create<SocialState>()(() => ({
  me: { id: "", name: "You", handle: "", hue: 20 },
  friends: [],
  peers: [],
  requests: [],
  notices: [],
  threads: [],

  markRead: (id) => live.markRead(id),
  markAllRead: () => live.markAllRead(),
  dismissNotice: (id) => live.dismissNotice(id),
  accept: (requestId) => void live.accept(requestId),
  decline: (requestId) => void live.decline(requestId),
  addFriend: (handle) => void live.addFriend(handle),
  removeFriend: (id) => live.removeFriend(id),
  openThread: (friendId) => live.openThread(friendId),
  send: (threadId, text) => void live.sendDm(threadId, text),
  readThread: (threadId) => live.readThread(threadId),
}));
