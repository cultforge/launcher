/**
 * CultForge global chat: one room for every signed-in player.
 * History `GET /v1/chat/global/history?before_id=&limit=` (helper command
 * `api/global_chat_history`), send `POST /v1/chat/global {content}`
 * (`api/global_chat_send`), and `chat.message` frames the API fans out over
 * `/v1/ws` (relayed by the helper). The preview shows a sample room.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { onSession, useAccount } from "./account";
import { useSocial } from "./social";
import { toast } from "./ui";

type Row = Record<string, unknown>;

export interface GlobalMsg {
  /** Server ids are monotonic integers; local echoes are negative. */
  id: number;
  authorId: string;
  name: string;
  handle: string;
  avatar?: string;
  bot: boolean;
  text: string;
  at: number;
  pending?: boolean;
}

interface GlobalChatState {
  messages: GlobalMsg[];
  status: "idle" | "loading" | "ready" | "error";
  error?: string;
  /** No older messages left on the server. */
  exhausted: boolean;
  loadingOlder: boolean;
  /** Messages that arrived while the chat wasn't on screen. */
  unseen: number;
  visible: boolean;
  setVisible: (v: boolean) => void;
}

const M = 60_000;
const SAMPLE: GlobalMsg[] = [
  { id: 101, authorId: "f-nova", name: "NovaByte", handle: "nova", bot: false, text: "anyone up for the end raid on Lumen tonight?", at: Date.now() - 42 * M },
  { id: 102, authorId: "f-kestrel", name: "Kestrel", handle: "kestrel", bot: false, text: "after 9 yes", at: Date.now() - 40 * M },
  { id: 103, authorId: "p-chloe", name: "Chloe", handle: "chloe", bot: true, text: "Reminder: the guild sync hotfix is out. Repair any build that says *Needs repair*.", at: Date.now() - 25 * M },
  { id: 104, authorId: "f-moss", name: "MossyCobble", handle: "moss", bot: false, text: "is sodium 0.6 fine with iris on 1.21.4?", at: Date.now() - 6 * M },
];

function toMsg(o: Row): GlobalMsg | null {
  const id = Number(o.id);
  const text = sc.str(o, "content");
  if (!Number.isFinite(id) || !text) return null;
  const author = sc.objOf(o.author ?? {}, []);
  const authorId = sc.str(o, "author_id") || sc.str(author, "user_id");
  const name = sc.str(author, "username");
  const handle = sc.str(author, "handle_name").replace(/^@/, "");
  return {
    id,
    authorId,
    name: name || handle || "Player",
    handle: handle || name,
    avatar: authorId ? sc.avatarUrl(authorId) : undefined,
    bot: sc.str(author, "account_kind") === "bot",
    text,
    at: sc.when(o, "created_at"),
  };
}

const merge = (a: GlobalMsg[], b: GlobalMsg[]) => {
  const byId = new Map<number, GlobalMsg>();
  for (const m of [...a, ...b]) byId.set(m.id, m);
  return [...byId.values()].sort((x, y) => (x.id < 0 || y.id < 0 ? x.at - y.at : x.id - y.id)).slice(-400);
};

export const useGlobalChat = create<GlobalChatState>()((set) => ({
  messages: native ? [] : SAMPLE,
  status: native ? "idle" : "ready",
  exhausted: !native,
  loadingOlder: false,
  unseen: 0,
  visible: false,
  setVisible: (visible) => set(visible ? { visible, unseen: 0 } : { visible }),
}));

export async function loadGlobalChat() {
  if (!native) return;
  useGlobalChat.setState((s) => ({ status: s.messages.length ? s.status : "loading", error: undefined }));
  try {
    const raw = await sc.send("api", "global_chat_history", { limit: 50 });
    const list = sc.listOf(raw, ["messages", "data"]).map(toMsg).filter((m): m is GlobalMsg => !!m);
    useGlobalChat.setState((s) => ({ messages: merge(s.messages.filter((m) => m.id > 0), list), status: "ready", exhausted: list.length < 50 }));
  } catch (e) {
    useGlobalChat.setState({ status: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

export async function loadOlder() {
  const s = useGlobalChat.getState();
  if (!native || s.loadingOlder || s.exhausted) return;
  const oldest = s.messages.find((m) => m.id > 0);
  if (!oldest) return;
  useGlobalChat.setState({ loadingOlder: true });
  try {
    const raw = await sc.send("api", "global_chat_history", { before_id: oldest.id, limit: 50 });
    const list = sc.listOf(raw, ["messages", "data"]).map(toMsg).filter((m): m is GlobalMsg => !!m);
    useGlobalChat.setState((st) => ({ messages: merge(list, st.messages), exhausted: list.length < 50 }));
  } catch {
    /* try again on the next scroll */
  } finally {
    useGlobalChat.setState({ loadingOlder: false });
  }
}

let localId = -1;
export async function sendGlobal(text: string) {
  const content = text.trim().slice(0, 2000);
  if (!content) return;
  const me = useSocial.getState().me;
  const temp: GlobalMsg = { id: localId--, authorId: me.id, name: me.name, handle: me.handle, avatar: me.avatar, bot: false, text: content, at: Date.now(), pending: true };
  useGlobalChat.setState((s) => ({ messages: [...s.messages, temp] }));
  if (!native) {
    window.setTimeout(() => useGlobalChat.setState((s) => ({ messages: s.messages.map((m) => (m.id === temp.id ? { ...m, id: Date.now(), pending: false } : m)) })), 300);
    return;
  }
  try {
    const raw = await sc.mutate<unknown>("api", "global_chat_send", { content });
    const sent = toMsg(sc.objOf(raw, ["message", "data"]));
    useGlobalChat.setState((s) => ({ messages: merge(s.messages.filter((m) => m.id !== temp.id), sent ? [sent] : []) }));
  } catch (e) {
    useGlobalChat.setState((s) => ({ messages: s.messages.filter((m) => m.id !== temp.id) }));
    const blocked = /content_policy/i.test(JSON.stringify((e as sc.SidecarError).body ?? ""));
    toast({ title: blocked ? "Message not sent: it breaks the content rules" : "Message not sent", body: blocked ? undefined : e instanceof Error ? e.message : String(e), tone: "bad" });
  }
}

function handleFrame(f: sc.Frame) {
  if (f.type === "socket_open") {
    if (useAccount.getState().status === "signed-in" && useGlobalChat.getState().status !== "idle") void loadGlobalChat();
    return;
  }
  if (f.type !== "chat.message") return;
  const m = toMsg((f.payload && typeof f.payload === "object" ? f.payload : f) as Row);
  if (!m) return;
  useGlobalChat.setState((s) => {
    if (s.messages.some((x) => x.id === m.id)) return s;
    // Our own echo replaces the pending copy.
    const mine = s.messages.find((x) => x.pending && x.authorId === m.authorId && x.text === m.text);
    const rest = mine ? s.messages.filter((x) => x !== mine) : s.messages;
    return { messages: merge(rest, [m]), unseen: s.visible || m.authorId === useSocial.getState().me.id ? s.unseen : s.unseen + 1 };
  });
}

let started = false;
export function startGlobalChat() {
  if (started || !native) return;
  started = true;
  sc.onFrame(handleFrame);
  onSession({ signedIn: () => {}, signedOut: () => useGlobalChat.setState({ messages: [], status: "idle", unseen: 0, exhausted: false }) });
}
