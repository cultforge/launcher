/**
 * Chloe, CultForge's assistant, for players: chat (`POST /v1/chloe/chat`,
 * helper command `api/chat_with_chloe_(aiml_+_memory_+_optional_web)`), the
 * daily web-search quota (`api/your_chloe_web-search_quota`) and the actions
 * inbox. Actions Chloe proposes wait for you: confirm or deny through the
 * helper's `/chloe/actions/*` routes (they also run launcher-local tools and
 * report the result). Realtime: `chloe.action.pending|execute` from the API
 * and `chloe.action.local` from the helper (open a launcher page).
 * The local inventory (`/chloe/inventory`) is synced when the panel opens so
 * Chloe can answer "which builds/mods do I have".
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { onSession, useAccount } from "./account";
import { useApp } from "./app";
import { go, type Route } from "./nav";
import { toast } from "./ui";

type Row = Record<string, unknown>;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface ChloeMsg {
  id: string;
  from: "me" | "chloe";
  text: string;
  at: number;
  usedWeb?: boolean;
  sources?: string[];
  /** An action this reply created (waits in the inbox). */
  actionId?: string;
  pending?: boolean;
  error?: boolean;
}

export interface ChloeAction {
  id: string;
  tool: string;
  summary: string;
  /** "safe" | "launcher" | "confirm" | … */
  risk: string;
  status: string;
  source: string;
  args: Row;
  at: number;
  expiresAt: number | null;
}

export interface ChloeQuota {
  usedToday: number;
  dailyLimit: number | null;
  remaining: number | null;
  unlimited: boolean;
}

interface ChloeState {
  open: boolean;
  tab: "chat" | "actions";
  messages: ChloeMsg[];
  sending: boolean;
  quota: ChloeQuota | null;
  actions: ChloeAction[];
  /** Action ids being confirmed or denied. */
  busy: string[];
  setOpen: (open: boolean, tab?: "chat" | "actions") => void;
  setTab: (tab: "chat" | "actions") => void;
}

const SAMPLE_ACTIONS: ChloeAction[] = [
  { id: "ca-sample", tool: "open_launcher", summary: "Open your Friends page", risk: "launcher", status: "pending", source: "discord", args: { target: "friends" }, at: Date.now() - 4 * 60_000, expiresAt: Date.now() + 26 * 60_000 },
];

export const useChloe = create<ChloeState>()((set) => ({
  open: false,
  tab: "chat",
  messages: native
    ? []
    : [
        { id: "m1", from: "me", text: "which of my builds has sodium?", at: Date.now() - 6 * 60_000 },
        { id: "m2", from: "chloe", text: "**sodium** is installed locally (Skyward 1.21, Vanilla+ Lite).", at: Date.now() - 6 * 60_000 + 1500 },
      ],
  sending: false,
  quota: native ? null : { usedToday: 2, dailyLimit: 10, remaining: 8, unlimited: false },
  actions: native ? [] : SAMPLE_ACTIONS,
  busy: [],
  setTab: (tab) => set({ tab }),
  setOpen: (open, tab) => {
    set(tab ? { open, tab } : { open });
    if (open) {
      void loadQuota();
      void loadActions();
      void syncInventory();
    }
  },
}));

const uid = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function toAction(o: Row): ChloeAction | null {
  const id = sc.str(o, "id", "action_id");
  if (!id) return null;
  const exp = Date.parse(sc.str(o, "expires_at"));
  return {
    id,
    tool: sc.str(o, "tool"),
    summary: sc.str(o, "summary") || sc.str(o, "tool").replace(/_/g, " "),
    risk: sc.str(o, "risk") || "confirm",
    status: sc.str(o, "status") || "pending",
    source: sc.str(o, "source"),
    args: o.args && typeof o.args === "object" ? (o.args as Row) : {},
    at: sc.when(o, "created_at"),
    expiresAt: Number.isFinite(exp) ? exp : null,
  };
}

export async function loadQuota() {
  if (!native) return;
  try {
    const o = sc.objOf(await sc.send("api", "your_chloe_web-search_quota"), []);
    useChloe.setState({
      quota: {
        usedToday: Number(o.used_today) || 0,
        dailyLimit: o.daily_limit == null ? null : Number(o.daily_limit),
        remaining: o.remaining == null ? null : Number(o.remaining),
        unlimited: o.unlimited === true,
      },
    });
  } catch {
    /* quota is a nice-to-have */
  }
}

export async function loadActions() {
  if (!native) return;
  try {
    const raw = await sc.request<unknown>("/chloe/actions/pending");
    useChloe.setState({ actions: sc.listOf(raw).map(toAction).filter((a): a is ChloeAction => !!a && a.status === "pending") });
  } catch {
    /* keep what we have */
  }
}

/** Tell the helper which builds and mods are installed (Chloe's local tools read this). */
async function syncInventory() {
  if (!native) return;
  const { builds, content } = useApp.getState();
  if (useApp.getState().loading) return;
  const installed_builds = builds.map((b) => ({
    id: b.id,
    name: b.name,
    minecraft_version: b.mc,
    loader: b.loader,
    mods: content.filter((c) => c.buildId === b.id && c.kind === "mod").map((c) => c.name),
  }));
  await sc.request("/chloe/inventory", { method: "POST", body: { installed_builds } }).catch(() => {});
}

export async function sendToChloe(text: string) {
  const body = text.trim().slice(0, 2000);
  if (!body || useChloe.getState().sending) return;
  const mine: ChloeMsg = { id: uid(), from: "me", text: body, at: Date.now() };
  const waiting: ChloeMsg = { id: uid(), from: "chloe", text: "", at: Date.now(), pending: true };
  useChloe.setState((s) => ({ messages: [...s.messages, mine, waiting].slice(-200), sending: true }));
  const settle = (m: Partial<ChloeMsg>) => useChloe.setState((s) => ({ messages: s.messages.map((x) => (x.id === waiting.id ? { ...x, ...m, pending: false, at: Date.now() } : x)), sending: false }));
  if (!native) {
    await new Promise((r) => setTimeout(r, 700));
    settle({ text: "I can only talk in the desktop app. In the preview I'm a sample." });
    return;
  }
  try {
    const o = sc.objOf(await sc.mutate("api", "chat_with_chloe_(aiml_+_memory_+_optional_web)", { message: body }), []);
    const actionId = sc.str(o, "action_id") || undefined;
    settle({
      text: sc.str(o, "reply") || "…",
      usedWeb: o.used_web === true,
      sources: Array.isArray(o.sources) ? (o.sources as unknown[]).filter((x): x is string => typeof x === "string") : [],
      actionId: o.needs_confirm === true ? actionId : undefined,
    });
    if (typeof o.quota_remaining === "number" || o.unlimited === true) {
      useChloe.setState((s) => ({ quota: { usedToday: s.quota?.usedToday ?? 0, dailyLimit: s.quota?.dailyLimit ?? null, remaining: typeof o.quota_remaining === "number" ? o.quota_remaining : null, unlimited: o.unlimited === true } }));
    }
    if (actionId) void loadActions();
  } catch (e) {
    settle({ text: errMsg(e), error: true });
  }
}

/** Launcher pages Chloe may open (`open_launcher` target → route). */
function routeFor(target: string): Route | null {
  const t = target.toLowerCase().replace(/^cultforge:\/\/nav\//, "").split(/[/?#]/)[0];
  const map: Record<string, Route> = {
    home: { to: "home" },
    play: { to: "play" },
    builds: { to: "play" },
    store: { to: "store" },
    mods: { to: "store" },
    guilds: { to: "guilds" },
    guild: { to: "guilds" },
    servers: { to: "servers" },
    friends: { to: "friends" },
    settings: { to: "settings" },
    account: { to: "settings", section: "account" },
    profile: { to: "space" },
    space: { to: "space" },
    updates: { to: "home" },
  };
  return map[t] ?? null;
}

export async function confirmAction(id: string) {
  const a = useChloe.getState().actions.find((x) => x.id === id);
  useChloe.setState((s) => ({ busy: [...s.busy, id] }));
  try {
    if (!native) {
      await new Promise((r) => setTimeout(r, 400));
      const r = routeFor(String(a?.args.target ?? ""));
      if (r) go(r);
      useChloe.setState((s) => ({ actions: s.actions.filter((x) => x.id !== id) }));
      return;
    }
    const o = sc.objOf(await sc.request<unknown>(`/chloe/actions/${encodeURIComponent(id)}/confirm`, { method: "POST", body: {} }), []);
    const reply = sc.str(o, "reply") || sc.str(o, "local_message");
    if (o.local_ok === false) toast({ title: "Chloe couldn't finish that", body: sc.str(o, "local_message"), tone: "bad" });
    else if (reply) toast({ title: "Chloe", body: reply, tone: "ok" });
    if (reply) useChloe.setState((s) => ({ messages: [...s.messages, { id: uid(), from: "chloe" as const, text: reply, at: Date.now() }].slice(-200) }));
    useChloe.setState((s) => ({ actions: s.actions.filter((x) => x.id !== id) }));
  } catch (e) {
    toast({ title: "Couldn't confirm the action", body: errMsg(e), tone: "bad" });
    void loadActions();
  } finally {
    useChloe.setState((s) => ({ busy: s.busy.filter((x) => x !== id) }));
  }
}

export async function denyAction(id: string) {
  useChloe.setState((s) => ({ busy: [...s.busy, id] }));
  try {
    if (native) await sc.request(`/chloe/actions/${encodeURIComponent(id)}/deny`, { method: "POST", body: {} });
    useChloe.setState((s) => ({ actions: s.actions.filter((x) => x.id !== id) }));
  } catch (e) {
    toast({ title: "Couldn't deny the action", body: errMsg(e), tone: "bad" });
    void loadActions();
  } finally {
    useChloe.setState((s) => ({ busy: s.busy.filter((x) => x !== id) }));
  }
}

function handleFrame(f: sc.Frame) {
  const type = String(f.type ?? "");
  if (type === "socket_open") {
    if (useAccount.getState().status === "signed-in") void loadActions();
    return;
  }
  if (!type.startsWith("chloe.action")) return;
  const p = (f.payload && typeof f.payload === "object" ? f.payload : f) as Row;
  if (type === "chloe.action.pending") {
    const a = toAction({ ...p, id: sc.str(p, "action_id", "id") });
    if (!a) return void loadActions();
    useChloe.setState((s) => ({ actions: [a, ...s.actions.filter((x) => x.id !== a.id)] }));
    if (!useChloe.getState().open) toast({ title: "Chloe is waiting for you", body: a.summary, action: { label: "Review", run: () => useChloe.getState().setOpen(true, "actions") } });
    return;
  }
  if (type === "chloe.action.local") {
    // The helper ran open_launcher: show that page.
    const r = routeFor(sc.str(p, "target", "deep_link"));
    if (r) go(r);
    useChloe.setState((s) => ({ actions: s.actions.filter((x) => x.id !== sc.str(p, "action_id", "id")) }));
    return;
  }
  if (type === "chloe.action.execute") {
    const id = sc.str(p, "action_id", "id");
    const tool = sc.str(p, "tool");
    // Confirmed elsewhere (e.g. Discord). The helper runs its own tools; open_launcher is ours.
    if (tool === "open_launcher" && id) {
      void sc.request(`/chloe/actions/${encodeURIComponent(id)}/execute`, { method: "POST", body: { tool, args: p.args ?? {} } }).catch(() => {});
    }
    useChloe.setState((s) => ({ actions: s.actions.filter((x) => x.id !== id) }));
  }
}

let started = false;
export function startChloe() {
  if (started || !native) return;
  started = true;
  sc.onFrame(handleFrame);
  onSession({
    signedIn: () => void loadActions(),
    signedOut: () => useChloe.setState({ messages: [], actions: [], quota: null, open: false }),
  });
  if (useAccount.getState().status === "signed-in") void loadActions();
}
