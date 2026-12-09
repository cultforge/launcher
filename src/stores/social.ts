import { create } from "zustand";
import { native } from "@/backend/tauri";
import type { DmThread, Friend, FriendRequest, Me, Notice } from "@/data/types";
import * as mock from "@/data/mock";
import { uid } from "@/lib/rng";
import * as live from "./socialLive";
import { toast, useUi } from "./ui";

const REPLIES = [
  "on my way",
  "lol yes",
  "give me 5 min, finishing a build",
  "did you sync the new release?",
  "bring torches this time 😅",
  "gg",
  "sounds good",
];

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

export const useSocial = create<SocialState>()((set, get) => ({
  me: native ? { id: "", name: "You", handle: "", hue: 20 } : mock.ME,
  friends: native ? [] : mock.friends,
  peers: [],
  requests: native ? [] : mock.requests,
  notices: native ? [] : mock.notices,
  threads: native ? [] : mock.threads,

  markRead: (id) => (native ? live.markRead(id) : set((s) => ({ notices: s.notices.map((n) => (n.id === id ? { ...n, read: true } : n)) }))),
  markAllRead: () => (native ? live.markAllRead() : set((s) => ({ notices: s.notices.map((n) => ({ ...n, read: true })) }))),
  dismissNotice: (id) => (native ? live.dismissNotice(id) : set((s) => ({ notices: s.notices.filter((n) => n.id !== id) }))),

  accept: (requestId) => {
    if (native) return void live.accept(requestId);
    const r = get().requests.find((x) => x.id === requestId);
    if (!r) return;
    set((s) => ({
      requests: s.requests.filter((x) => x.id !== requestId),
      friends: [{ id: uid("f"), name: r.name, handle: r.handle, presence: "online", hue: r.hue }, ...s.friends],
    }));
    toast({ title: `You and ${r.name} are now friends`, tone: "ok" });
  },

  decline: (requestId) => {
    if (native) return void live.decline(requestId);
    const before = get().requests;
    const r = before.find((x) => x.id === requestId);
    set((s) => ({ requests: s.requests.filter((x) => x.id !== requestId) }));
    if (r) toast({ title: r.direction === "in" ? `Declined ${r.name}` : `Cancelled request to ${r.name}`, action: { label: "Undo", run: () => set({ requests: before }) } });
  },

  addFriend: (handle) => {
    if (native) return void live.addFriend(handle);
    const clean = handle.replace(/^@/, "").trim();
    if (!clean) return;
    if (get().friends.some((f) => f.handle === clean) || get().requests.some((r) => r.handle === clean)) {
      toast({ title: `@${clean} is already on your list`, tone: "warn" });
      return;
    }
    set((s) => ({
      requests: [
        { id: uid("r"), name: clean.charAt(0).toUpperCase() + clean.slice(1), handle: clean, hue: Math.floor(Math.random() * 360), direction: "out", at: Date.now() },
        ...s.requests,
      ],
    }));
    toast({ title: `Friend request sent to @${clean}`, tone: "ok" });
  },

  removeFriend: (id) => {
    if (native) return live.removeFriend(id);
    const before = get().friends;
    const f = before.find((x) => x.id === id);
    set((s) => ({ friends: s.friends.filter((x) => x.id !== id) }));
    if (f) toast({ title: `Removed ${f.name}`, action: { label: "Undo", run: () => set({ friends: before }) } });
  },

  openThread: (friendId) => {
    if (native) return live.openThread(friendId);
    let t = get().threads.find((x) => x.friendId === friendId);
    if (!t) {
      t = { id: uid("t"), friendId, messages: [], unread: 0 };
      set((s) => ({ threads: [t!, ...s.threads] }));
    }
    useUi.getState().setDmThread(t.id);
    useUi.getState().openPanel("messages");
    get().readThread(t.id);
  },

  send: (threadId, text) => {
    if (native) return void live.sendDm(threadId, text);
    const body = text.trim();
    if (!body) return;
    set((s) => ({
      threads: s.threads.map((t) =>
        t.id === threadId ? { ...t, messages: [...t.messages, { id: uid("m"), from: "me", text: body, at: Date.now() }] } : t,
      ),
    }));
    window.setTimeout(() => set((s) => ({ threads: s.threads.map((t) => (t.id === threadId ? { ...t, typing: true } : t)) })), 700);
    window.setTimeout(() => {
      const reply = REPLIES[Math.floor(Math.random() * REPLIES.length)];
      const ui = useUi.getState();
      const viewing = ui.panel === "messages" && ui.dmThread === threadId;
      set((s) => ({
        threads: s.threads.map((t) =>
          t.id === threadId
            ? { ...t, typing: false, unread: viewing ? 0 : t.unread + 1, messages: [...t.messages, { id: uid("m"), from: "them", text: reply, at: Date.now() }] }
            : t,
        ),
      }));
    }, 2200);
  },

  readThread: (threadId) => (native ? live.readThread(threadId) : set((s) => ({ threads: s.threads.map((t) => (t.id === threadId ? { ...t, unread: 0 } : t)) }))),
}));
