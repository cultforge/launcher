/**
 * Desktop social: friends, requests, DMs and notifications from the CultForge
 * APIs through the helper. Contracts: v2 friendsApi.ts, dmApi.ts, cultApi.ts.
 */
import * as sc from "@/backend/sidecar";
import type { DmMessage, DmThread, Friend, FriendRequest, Notice, Presence } from "@/data/types";
import { onSession } from "./account";
import { useSocial } from "./social";
import { notify } from "@/lib/notify";
import { toast, useUi } from "./ui";

type Row = Record<string, unknown>;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ------------------------------------------------------------------ mapping */

function toFriend(o: Row): Friend | null {
  const id = sc.str(o, "user_id", "id", "peer_id");
  const name = sc.str(o, "username", "name", "display_name");
  const handle = sc.str(o, "handle_name", "handle").replace(/^@/, "");
  if (!id && !name) return null;
  const online = o.is_online === true || o.online === true || /^(online|active)$/i.test(sc.str(o, "status"));
  const key = id || `user:${name.toLowerCase()}`;
  return {
    id: key,
    name: name || handle || "Player",
    handle: handle || name,
    presence: online ? "online" : "offline",
    hue: sc.hueFor(key),
    avatar: id ? sc.avatarUrl(id) : undefined,
    lastSeen: o.last_seen || o.last_seen_at ? sc.when(o, "last_seen", "last_seen_at") : undefined,
  };
}

function toRequest(o: Row, direction: "in" | "out"): FriendRequest | null {
  const peerId = sc.str(o, "peer_id", direction === "in" ? "from_id" : "to_id", "user_id");
  const id = sc.str(o, "connection_id", "id") || peerId;
  if (!id) return null;
  const name = sc.str(o, "username", "name") || sc.str(o, "handle_name") || "Player";
  return {
    id,
    peerId,
    name,
    handle: sc.str(o, "handle_name", "handle").replace(/^@/, "") || name,
    hue: sc.hueFor(peerId || id),
    avatar: peerId ? sc.avatarUrl(peerId) : undefined,
    direction,
    at: sc.when(o, "created_at", "requested_at"),
  };
}

function toMessage(o: Row, meId: string): DmMessage | null {
  const text = sc.str(o, "content");
  if (!text) return null;
  const sender = sc.str(o, "sender_id") || sc.str(sc.objOf(o.sender ?? {}, []), "user_id", "id");
  return { id: sc.str(o, "id") || `${sc.str(o, "created_at")}:${text.slice(0, 12)}`, from: sender && sender === meId ? "me" : "them", text, at: sc.when(o, "created_at") };
}

const threadId = (peerId: string) => `dm:${peerId}`;

const NOTICE_KIND = (k: string): Notice["kind"] =>
  k.startsWith("invite") ? "invite" : /^(friend|social|dm|direct|message)/.test(k) ? "social" : /^(build|update|mod)/.test(k) ? "update" : "system";

function toNotice(o: Row): Notice | null {
  const id = sc.str(o, "id");
  if (!id) return null;
  const kind = sc.str(o, "kind").toLowerCase() || "system";
  const payload = (o.payload && typeof o.payload === "object" ? o.payload : {}) as Row;
  const guildId = sc.str(payload, "guild_id", "guildId");
  return {
    id,
    kind: NOTICE_KIND(kind),
    title: sc.str(o, "title") || "Notification",
    body: sc.str(o, "body"),
    at: sc.when(o, "created_at"),
    read: o.is_read === true,
    cta: guildId ? { label: kind.startsWith("invite") ? "View guild" : "Open guild", action: "open-guilds", target: guildId } : undefined,
  };
}

/* ------------------------------------------------------------------ loading */

const meId = () => useSocial.getState().me.id;

export async function loadFriends() {
  const raw = await sc.send("api", "get_my_friends");
  const friends = sc.listOf(raw, ["data", "friends", "items"]).map(toFriend).filter((f): f is Friend => !!f);
  // Keep presence learned from realtime frames.
  const prev = new Map(useSocial.getState().friends.map((f) => [f.id, f.presence]));
  useSocial.setState({ friends: friends.map((f) => (prev.get(f.id) === "online" && f.presence === "offline" ? f : { ...f, presence: prev.get(f.id) ?? f.presence })) });
}

export async function loadRequests() {
  const raw = await sc.send<unknown>("api", "get_friend_requests", { scope: "both" });
  const o = (Array.isArray(raw) ? { incoming: raw } : sc.objOf(raw, ["data"])) as Row;
  const incoming = sc.listOf(o.incoming ?? []).map((r) => toRequest(r, "in"));
  const outgoing = sc.listOf(o.outgoing ?? []).map((r) => toRequest(r, "out"));
  useSocial.setState({ requests: [...incoming, ...outgoing].filter((r): r is FriendRequest => !!r) });
}

export async function loadConversations() {
  const raw = await sc.send("api", "list_dm_conversations");
  const me = meId();
  const s = useSocial.getState();
  const known = new Set(s.friends.map((f) => f.id));
  const peers: Friend[] = [];
  const threads: DmThread[] = [];
  for (const c of sc.listOf(raw, ["data", "conversations", "items"])) {
    const peerRow = sc.objOf(c.peer ?? {}, []);
    const peerId = sc.str(c, "peer_id") || sc.str(peerRow, "user_id", "id");
    if (!peerId) continue;
    if (!known.has(peerId)) {
      const p = toFriend({ ...peerRow, user_id: peerId });
      if (p) peers.push(p);
    }
    const existing = s.threads.find((t) => t.friendId === peerId);
    const last = c.last_message && typeof c.last_message === "object" ? toMessage(c.last_message as Row, me) : null;
    const messages = existing?.messages.length ? existing.messages : last ? [last] : [];
    if (last && existing?.messages.length && !existing.messages.some((m) => m.id === last.id)) messages.push(last);
    threads.push({ id: threadId(peerId), friendId: peerId, messages, unread: Number(c.unread_count ?? 0) || 0 });
  }
  // Threads opened locally but with no messages yet stay.
  for (const t of s.threads) if (!threads.some((x) => x.id === t.id) && !t.messages.length) threads.push(t);
  const prefs = useUi.getState().prefs;
  // "Show messages from: friends only" hides other people's threads on this PC.
  const shown = prefs.dmFrom === "friends" ? threads.filter((t) => known.has(t.friendId)) : threads;
  if (dmsLoaded) {
    for (const t of shown) {
      const before = s.threads.find((x) => x.id === t.id)?.unread ?? 0;
      if (t.unread <= before) continue;
      const who = [...s.friends, ...peers, ...s.peers].find((f) => f.id === t.friendId)?.name ?? "Someone";
      const text = t.messages[t.messages.length - 1]?.text;
      notify("messages", { title: `Message from ${who}`, body: prefs.messagePreviews ? text?.slice(0, 140) : undefined, action: { label: "Open", run: () => useUi.getState().openPanel("messages") } }, `dm-${t.friendId}`);
    }
  }
  dmsLoaded = true;
  useSocial.setState({ threads: shown, peers });
}

let dmsLoaded = false;

async function loadHistory(peerId: string) {
  const raw = await sc.send("api", "dm_history_with_peer", { peer_id: peerId, limit: 50 });
  const me = meId();
  const messages = sc
    .listOf(raw, ["messages", "data", "items"])
    .map((m) => toMessage(m, me))
    .filter((m): m is DmMessage => !!m)
    .sort((a, b) => a.at - b.at);
  useSocial.setState((s) => ({
    threads: s.threads.map((t) => (t.friendId === peerId ? { ...t, messages: [...messages, ...t.messages.filter((m) => m.pending)] } : t)),
  }));
}

const NOTIFY_KIND = { invite: "guild", update: "updates", social: "friends", system: "guild" } as const;
let noticesLoaded = false;

export async function loadNotices() {
  const raw = await sc.send("api", "list_my_notifications", { limit: 50 });
  const notices = sc.listOf(raw, ["data", "items", "notifications"]).map(toNotice).filter((n): n is Notice => !!n);
  const hidden = dismissed;
  if (noticesLoaded) {
    const seen = new Set(useSocial.getState().notices.map((n) => n.id));
    for (const n of notices) if (!n.read && !seen.has(n.id) && !hidden.has(n.id)) notify(NOTIFY_KIND[n.kind], { title: n.title, body: n.body || undefined }, `notice-${n.id}`);
  }
  noticesLoaded = true;
  useSocial.setState({ notices: notices.filter((n) => !hidden.has(n.id)) });
}

const dismissed = new Set<string>();
let noticeTimer = 0;

/** Load everything after sign-in. Each part fails on its own. */
export async function hydrateSocial() {
  await loadFriends().catch((e) => console.warn("friends", e));
  await Promise.all([
    loadRequests().catch((e) => console.warn("requests", e)),
    loadConversations().catch((e) => console.warn("dms", e)),
    loadNotices().catch((e) => console.warn("notifications", e)),
  ]);
  window.clearInterval(noticeTimer);
  noticeTimer = window.setInterval(() => void loadNotices().catch(() => {}), 60_000);
}

export function clearSocial() {
  window.clearInterval(noticeTimer);
  useSocial.setState({ friends: [], requests: [], threads: [], notices: [], peers: [] });
}

/* ------------------------------------------------------------------ actions */

export async function accept(requestId: string) {
  const r = useSocial.getState().requests.find((x) => x.id === requestId);
  if (!r) return;
  useSocial.setState((s) => ({ requests: s.requests.filter((x) => x.id !== requestId) }));
  try {
    await sc.mutate("api", "accept_friend", { peer_id: r.peerId || undefined, connection_id: r.id });
    toast({ title: `You and ${r.name} are now friends`, tone: "ok" });
    await loadFriends();
  } catch (e) {
    toast({ title: `Couldn't accept ${r.name}`, body: errMsg(e), tone: "bad" });
    await loadRequests().catch(() => {});
  }
}

export async function decline(requestId: string) {
  const r = useSocial.getState().requests.find((x) => x.id === requestId);
  if (!r) return;
  useSocial.setState((s) => ({ requests: s.requests.filter((x) => x.id !== requestId) }));
  try {
    await sc.mutate("api", "reject_friend", { peer_id: r.peerId || undefined, connection_id: r.id });
    toast({ title: r.direction === "in" ? `Declined ${r.name}` : `Cancelled request to ${r.name}` });
  } catch (e) {
    toast({ title: r.direction === "in" ? `Couldn't decline ${r.name}` : `Couldn't cancel the request`, body: errMsg(e), tone: "bad" });
    await loadRequests().catch(() => {});
  }
}

export async function addFriend(target: string) {
  const clean = target.replace(/^@/, "").trim();
  if (!clean) return;
  try {
    await sc.mutate("api", "request_friend", { target: clean });
    toast({ title: `Friend request sent to @${clean}`, tone: "ok" });
    await loadRequests().catch(() => {});
  } catch (e) {
    toast({ title: `Couldn't add @${clean}`, body: errMsg(e), tone: "bad" });
  }
}

const pendingRemovals = new Map<string, number>();
/** Hide now, remove for real after the Undo window. */
export function removeFriend(id: string) {
  const before = useSocial.getState().friends;
  const f = before.find((x) => x.id === id);
  if (!f) return;
  useSocial.setState((s) => ({ friends: s.friends.filter((x) => x.id !== id) }));
  pendingRemovals.set(
    id,
    window.setTimeout(() => {
      pendingRemovals.delete(id);
      sc.mutate("api", "remove_friend", { peer_id: id }, "DELETE").catch((e) => {
        toast({ title: `Couldn't remove ${f.name}`, body: errMsg(e), tone: "bad" });
        void loadFriends().catch(() => {});
      });
    }, 6000),
  );
  toast({
    title: `Removed ${f.name}`,
    action: {
      label: "Undo",
      run: () => {
        window.clearTimeout(pendingRemovals.get(id));
        pendingRemovals.delete(id);
        useSocial.setState((s) => ({ friends: s.friends.some((x) => x.id === id) ? s.friends : [f, ...s.friends] }));
      },
    },
  });
}

export function openThread(peerId: string) {
  let t = useSocial.getState().threads.find((x) => x.friendId === peerId);
  if (!t) {
    t = { id: threadId(peerId), friendId: peerId, messages: [], unread: 0 };
    useSocial.setState((s) => ({ threads: [t!, ...s.threads] }));
  }
  useUi.getState().setDmThread(t.id);
  useUi.getState().openPanel("messages");
  void loadHistory(peerId).catch((e) => toast({ title: "Couldn't load messages", body: errMsg(e), tone: "bad" }));
  readThread(t.id);
}

export function readThread(id: string) {
  const t = useSocial.getState().threads.find((x) => x.id === id);
  if (!t) return;
  if (t.unread) useSocial.setState((s) => ({ threads: s.threads.map((x) => (x.id === id ? { ...x, unread: 0 } : x)) }));
  if (t.unread) void sc.mutate("api", "mark_dms_from_peer_as_read", { peer_id: t.friendId }).catch(() => {});
}

export async function sendDm(id: string, text: string) {
  const body = text.trim();
  const t = useSocial.getState().threads.find((x) => x.id === id);
  if (!body || !t) return;
  const tempId = `local-${Date.now()}`;
  const patchThread = (fn: (m: DmMessage[]) => DmMessage[]) =>
    useSocial.setState((s) => ({ threads: s.threads.map((x) => (x.id === id ? { ...x, messages: fn(x.messages) } : x)) }));
  patchThread((m) => [...m, { id: tempId, from: "me", text: body, at: Date.now(), pending: true }]);
  try {
    const raw = await sc.mutate<unknown>("api", "send_dm", { peer_id: t.friendId, content: body });
    const sent = toMessage(sc.objOf(raw, ["message", "data"]), meId());
    patchThread((m) => m.map((x) => (x.id === tempId ? (sent ? { ...sent, from: "me" } : { ...x, pending: false }) : x)));
  } catch (e) {
    patchThread((m) => m.filter((x) => x.id !== tempId));
    const blocked = /content_policy/i.test(JSON.stringify((e as sc.SidecarError).body ?? ""));
    toast({ title: blocked ? "Message not sent: it breaks the content rules" : "Message not sent", body: blocked ? undefined : errMsg(e), tone: "bad" });
  }
}

export function markRead(id: string) {
  useSocial.setState((s) => ({ notices: s.notices.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
  void sc.mutate("api", "mark_notification_read", { notification_id: id }).catch(() => {});
}

export function markAllRead() {
  useSocial.setState((s) => ({ notices: s.notices.map((n) => ({ ...n, read: true })) }));
  void sc.mutate("api", "mark_all_notifications_read").catch(() => {});
}

/** There's no delete API: mark it read and hide it for this launch. */
export function dismissNotice(id: string) {
  dismissed.add(id);
  const n = useSocial.getState().notices.find((x) => x.id === id);
  useSocial.setState((s) => ({ notices: s.notices.filter((x) => x.id !== id) }));
  if (n && !n.read) void sc.mutate("api", "mark_notification_read", { notification_id: id }).catch(() => {});
}

/* ----------------------------------------------------------------- realtime */

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[.\s]/g, "_");

function setPresence(ids: Map<string, Presence>, snapshot: boolean) {
  useSocial.setState((s) => ({
    friends: s.friends.map((f) => {
      const p = ids.get(f.id);
      if (p) return { ...f, presence: p, lastSeen: p === "offline" ? Date.now() : f.lastSeen };
      return snapshot && f.presence !== "offline" ? { ...f, presence: "offline" } : f;
    }),
  }));
}

/** Presence and DM frames relayed by the helper (shapes vary; v2 presenceEvents.ts). */
export function handleSocialFrame(f: sc.Frame) {
  const type = norm(f.type ?? f.event ?? f.op);
  if (type.startsWith("dm_")) {
    void loadConversations().catch(() => {});
    const ui = useUi.getState();
    const open = ui.panel === "messages" && ui.dmThread ? useSocial.getState().threads.find((t) => t.id === ui.dmThread) : null;
    if (open) void loadHistory(open.friendId).catch(() => {});
    return;
  }
  if (type.includes("notification")) {
    void loadNotices().catch(() => {});
    return;
  }
  if (type.startsWith("friend_request") || type === "friend_accepted" || type === "friend_removed") {
    const before = new Set(useSocial.getState().requests.map((r) => r.id));
    void loadRequests()
      .then(() => {
        for (const r of useSocial.getState().requests) if (r.direction === "in" && !before.has(r.id)) notify("friends", { title: `${r.name} sent you a friend request`, action: { label: "View", run: () => useUi.getState().openPanel("notifications") } }, `fr-${r.id}`);
      })
      .catch(() => {});
    void loadFriends().catch(() => {});
    return;
  }
  const body = (["payload", "data", "body", "message"].map((k) => f[k]).find((v) => v && typeof v === "object") ?? f) as Row;
  if (["presence", "presence_update", "presence_changed", "user_presence", "friend_presence"].includes(type)) {
    const id = sc.str(body, "user_id", "userId", "id", "uid", "account_id", "accountId") || sc.str(sc.objOf(body.user ?? {}, []), "id");
    if (!id) return;
    let online: boolean | null = null;
    for (const k of ["online", "is_online", "isOnline"]) if (typeof body[k] === "boolean") online = body[k] as boolean;
    if (online === null) {
      const st = sc.str(body, "status", "state").toLowerCase();
      online = /^(online|active|present)$/.test(st) ? true : /^(offline|away|idle)$/.test(st) ? false : null;
    }
    if (online !== null) {
      const f = useSocial.getState().friends.find((x) => x.id === id);
      if (online && f && f.presence === "offline") notify("friends", { title: `${f.name} is online` }, `on-${id}`);
      setPresence(new Map([[id, online ? "online" : "offline"]]), false);
    }
    return;
  }
  if (["presence_snapshot", "presence_state", "online_snapshot", "friends_online", "roster"].includes(type)) {
    const list = ["online", "online_ids", "onlineIds", "users", "friends", "roster"].map((k) => body[k]).find(Array.isArray) as unknown[] | undefined;
    if (!list) return;
    const ids = new Map<string, Presence>();
    for (const x of list) {
      const id = typeof x === "string" ? x : x && typeof x === "object" ? sc.str(x as Row, "user_id", "id") : "";
      if (id) ids.set(id, "online");
    }
    setPresence(ids, true);
  }
}

/** Load social data whenever a session starts; clear it when it ends. Desktop only. */
export function startSocialLive() {
  onSession({ signedIn: () => void hydrateSocial(), signedOut: clearSocial });
  sc.onFrame(handleSocialFrame);
}
