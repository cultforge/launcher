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
 *
 * Chloe 2 is a classic task-oriented assistant (no LLM): each reply carries
 * the recognised `intent` + `confidence`, quick-reply `suggestions` and, for
 * multi-step requests, a `plan` whose steps report their status. A step that
 * needs your OK waits on a pending action; confirming or denying it (inline
 * or in the inbox) resumes the plan and returns the updated one.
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
  /** Quick replies (only the latest Chloe message shows them). */
  suggestions?: string[];
  /** Multi-step plan progress; an update of the same plan replaces the older card. */
  plan?: ChloePlan;
  intent?: string;
  confidence?: number;
}

export type ChloeStepStatus =
  | "pending"
  | "running"
  | "done"
  | "waiting"
  | "input"
  | "skipped"
  | "failed"
  | "denied";

export interface ChloePlanStep {
  id: string;
  label: string;
  tool: string;
  risk: string;
  status: ChloeStepStatus;
  note: string;
  actionId?: string;
}

export interface ChloePlan {
  id: string;
  goal: string;
  title: string;
  /** "running" | "waiting" | "input" | "done" | "failed" | "cancelled" */
  status: string;
  steps: ChloePlanStep[];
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

// ---------------------------------------------------------------- store

export const useChloe = create<ChloeState>()((set) => ({
  open: false,
  tab: "chat",
  messages: [],
  sending: false,
  quota: null,
  actions: [],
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

const uid = () =>
  `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const STEP_STATUSES: readonly string[] = [
  "pending",
  "running",
  "done",
  "waiting",
  "input",
  "skipped",
  "failed",
  "denied",
];

function toPlan(v: unknown): ChloePlan | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Row;
  const id = sc.str(o, "id");
  if (!id || !Array.isArray(o.steps)) return undefined;
  const steps = (o.steps as unknown[]).flatMap((x): ChloePlanStep[] => {
    if (!x || typeof x !== "object") return [];
    const r = x as Row;
    const st = sc.str(r, "status");
    return [
      {
        id: sc.str(r, "id"),
        label: sc.str(r, "label") || sc.str(r, "tool").replace(/_/g, " "),
        tool: sc.str(r, "tool"),
        risk: sc.str(r, "risk") || "safe",
        status: (STEP_STATUSES.includes(st)
          ? st
          : "pending") as ChloeStepStatus,
        note: sc.str(r, "note"),
        actionId: sc.str(r, "action_id") || undefined,
      },
    ];
  });
  return {
    id,
    goal: sc.str(o, "goal"),
    title: sc.str(o, "title") || "Plan",
    status: sc.str(o, "status") || "running",
    steps,
  };
}

const strings = (v: unknown) =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string" && !!x.trim())
    : [];

/** Keep at most 200 messages; a newer card of the same plan replaces the older ones. */
function withPlanUpdate(list: ChloeMsg[]): ChloeMsg[] {
  const trimmed = list.slice(-200);
  let latest = -1;
  for (let i = trimmed.length - 1; i >= 0; i--) {
    if (trimmed[i].plan) {
      latest = i;
      break;
    }
  }
  if (latest < 0) return trimmed;
  const pid = trimmed[latest].plan?.id;
  return trimmed.map((x, i) =>
    i !== latest && x.plan?.id === pid ? { ...x, plan: undefined } : x,
  );
}

/** Append a Chloe message (a plan that resumed after confirm/deny, or a note). */
function pushChloe(m: Omit<ChloeMsg, "id" | "from" | "at">) {
  useChloe.setState((s) => ({
    messages: withPlanUpdate([
      ...s.messages,
      { id: uid(), from: "chloe" as const, at: Date.now(), ...m },
    ]),
  }));
}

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
    useChloe.setState({
      actions: sc
        .listOf(raw)
        .map(toAction)
        .filter((a): a is ChloeAction => !!a && a.status === "pending"),
    });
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
    mods: content
      .filter((c) => c.buildId === b.id && c.kind === "mod")
      .map((c) => c.name),
  }));
  await sc
    .request("/chloe/inventory", { method: "POST", body: { installed_builds } })
    .catch(() => {});
}

export async function sendToChloe(text: string) {
  const body = text.trim().slice(0, 2000);
  if (!body || useChloe.getState().sending) return;
  const mine: ChloeMsg = { id: uid(), from: "me", text: body, at: Date.now() };
  const waiting: ChloeMsg = {
    id: uid(),
    from: "chloe",
    text: "",
    at: Date.now(),
    pending: true,
  };
  useChloe.setState((s) => ({
    messages: [...s.messages, mine, waiting].slice(-200),
    sending: true,
  }));
  const settle = (m: Partial<ChloeMsg>) =>
    useChloe.setState((s) => ({
      messages: withPlanUpdate(
        s.messages.map((x) =>
          x.id === waiting.id
            ? { ...x, ...m, pending: false, at: Date.now() }
            : x,
        ),
      ),
      sending: false,
    }));
  try {
    const o = sc.objOf(
      await sc.mutate("api", "chat_with_chloe_(aiml_+_memory_+_optional_web)", {
        message: body,
      }),
      [],
    );
    const actionId = sc.str(o, "action_id") || undefined;
    settle({
      text: sc.str(o, "reply") || "…",
      usedWeb: o.used_web === true,
      sources: strings(o.sources),
      actionId: o.needs_confirm === true ? actionId : undefined,
      suggestions: strings(o.suggestions).slice(0, 4),
      plan: toPlan(o.plan),
      intent: sc.str(o, "intent") || undefined,
      confidence: typeof o.confidence === "number" ? o.confidence : undefined,
    });
    if (typeof o.quota_remaining === "number" || o.unlimited === true) {
      useChloe.setState((s) => ({
        quota: {
          usedToday: s.quota?.usedToday ?? 0,
          dailyLimit: s.quota?.dailyLimit ?? null,
          remaining:
            typeof o.quota_remaining === "number" ? o.quota_remaining : null,
          unlimited: o.unlimited === true,
        },
      }));
    }
    // "yes"/"no" typed in chat settles pending actions on the server: refresh the inbox too.
    if (actionId || useChloe.getState().actions.length) void loadActions();
  } catch (e) {
    settle({ text: errMsg(e), error: true });
  }
}

/** Launcher pages Chloe may open (`open_launcher` target → route). */
function routeFor(target: string): Route | null {
  const t = target
    .toLowerCase()
    .replace(/^cultforge:\/\/nav\//, "")
    .split(/[/?#]/)[0];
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
  useChloe.setState((s) => ({ busy: [...s.busy, id] }));
  try {
    const o = sc.objOf(
      await sc.request<unknown>(
        `/chloe/actions/${encodeURIComponent(id)}/confirm`,
        { method: "POST", body: {} },
      ),
      [],
    );
    const reply = sc.str(o, "reply") || sc.str(o, "local_message");
    if (o.local_ok === false)
      toast({
        title: "Chloe couldn't finish that",
        body: sc.str(o, "local_message"),
        tone: "bad",
      });
    else if (reply && !useChloe.getState().open)
      toast({ title: "Chloe", body: reply, tone: "ok" });
    const plan = toPlan(o.plan);
    if (reply || plan)
      pushChloe({
        text: reply || "Done.",
        plan,
        suggestions: strings(o.suggestions).slice(0, 4),
      });
    useChloe.setState((s) => ({
      actions: s.actions.filter((x) => x.id !== id),
    }));
  } catch (e) {
    toast({
      title: "Couldn't confirm the action",
      body: errMsg(e),
      tone: "bad",
    });
    void loadActions();
  } finally {
    useChloe.setState((s) => ({ busy: s.busy.filter((x) => x !== id) }));
  }
}

export async function denyAction(id: string) {
  useChloe.setState((s) => ({ busy: [...s.busy, id] }));
  try {
    if (native) {
      const o = sc.objOf(
        await sc.request<unknown>(
          `/chloe/actions/${encodeURIComponent(id)}/deny`,
          { method: "POST", body: {} },
        ),
        [],
      );
      const plan = toPlan(o.plan);
      const reply = sc.str(o, "reply");
      if (plan || reply)
        pushChloe({
          text: reply || "Okay, skipped that.",
          plan,
          suggestions: strings(o.suggestions).slice(0, 4),
        });
    }
    useChloe.setState((s) => ({
      actions: s.actions.filter((x) => x.id !== id),
    }));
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
    useChloe.setState((s) => ({
      actions: [a, ...s.actions.filter((x) => x.id !== a.id)],
    }));
    if (!useChloe.getState().open)
      toast({
        title: "Chloe is waiting for you",
        body: a.summary,
        action: {
          label: "Review",
          run: () => useChloe.getState().setOpen(true, "actions"),
        },
      });
    return;
  }
  if (type === "chloe.action.local") {
    // The helper ran open_launcher: show that page.
    const r = routeFor(sc.str(p, "target", "deep_link"));
    if (r) go(r);
    useChloe.setState((s) => ({
      actions: s.actions.filter((x) => x.id !== sc.str(p, "action_id", "id")),
    }));
    return;
  }
  if (type === "chloe.action.execute") {
    const id = sc.str(p, "action_id", "id");
    const tool = sc.str(p, "tool");
    // Confirmed elsewhere (e.g. Discord). The helper runs its own tools; open_launcher is ours.
    if (tool === "open_launcher" && id) {
      void sc
        .request(`/chloe/actions/${encodeURIComponent(id)}/execute`, {
          method: "POST",
          body: { tool, args: p.args ?? {} },
        })
        .catch(() => {});
    }
    useChloe.setState((s) => ({
      actions: s.actions.filter((x) => x.id !== id),
    }));
  }
}

let started = false;
export function startChloe() {
  if (started || !native) return;
  started = true;
  sc.onFrame(handleFrame);
  onSession({
    signedIn: () => void loadActions(),
    signedOut: () =>
      useChloe.setState({
        messages: [],
        actions: [],
        quota: null,
        open: false,
      }),
  });
  if (useAccount.getState().status === "signed-in") void loadActions();
}
