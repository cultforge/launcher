/**
 * CultAgent nodes (cf-agent on a PC or VPS that runs game servers).
 * Routes: agents.py + me_game.py on the api host, through the helper's
 * `/send/api/*`. Nothing here is shown unless the server says the viewer may
 * use it: node ownership, platform admin, or the guild permissions in the
 * guild manifest's `viewer` (agent.view, agent.manage, agent.command,
 * agent.console, guild.edit; the guild owner has them all).
 *
 * Command status: the server has no push for commands yet (the helper only
 * forwards `agent.command.updated` frames if one ever arrives), so a command
 * is polled with GET /v1/agents/{id}/commands/{cid} until it finishes.
 */
import { useMemo } from "react";
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { asRow, dataOf, errText, listOf, recordOf, statusOf, strings, text, time, type Row } from "@/lib/apiRows";
import { confirmAction } from "@/components/adminkit/confirm";
import { onSession } from "./account";
import { useAdmin } from "./admin";
import { type GuildAccess, useGuildAccess, loadGuildAccess } from "./guildAccess";
import { useSocial } from "./social";
import { toast } from "./ui";

export interface AgentNode {
  id: string;
  ownerId: string;
  guildId?: string;
  name: string;
  platform?: string;
  arch?: string;
  version?: string;
  capabilities: string[];
  /** online · offline · error · revoked */
  status: string;
  lastSeen?: number;
  created?: number;
}

export interface AgentWorkload {
  id: string;
  nodeId: string;
  guildId?: string;
  guildServerId?: string;
  personalServerId?: string;
  buildId?: string;
  name: string;
  localServerId?: string;
  mc?: string;
  loader?: string;
  network: string;
  desired: string;
  reported?: string;
  updated?: number;
}

export interface AgentBinding {
  id: string;
  nodeId: string;
  scope: string;
  guildId?: string;
  guildServerId?: string;
  personalServerId?: string;
  workloadId?: string;
  primary: boolean;
  revoked: boolean;
}

export interface AgentCommand {
  id: string;
  nodeId: string;
  workloadId?: string;
  action: string;
  /** queued · dispatched · succeeded · failed · expired · awaiting_confirm */
  status: string;
  error?: string;
  result?: Row;
  created?: number;
  finished?: number;
  /** Only returned once, when the server wants a second confirmation. */
  confirmToken?: string;
}

export interface AgentTelemetry {
  metrics: Row;
  recordedAt?: number;
}

export interface ConsoleLine {
  key: string;
  text: string;
  level?: string;
  at?: number;
}

export interface ConsoleSnap {
  lines: ConsoleLine[];
  updatedAt?: number;
}

interface AgentsState {
  nodes: AgentNode[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  workloads: Record<string, AgentWorkload[]>;
  bindings: Record<string, AgentBinding[]>;
  commands: Record<string, AgentCommand[]>;
  telemetry: Record<string, AgentTelemetry>;
  /** By workload id. */
  consoles: Record<string, ConsoleSnap>;
  /** Command ids being sent or polled. */
  inflight: Record<string, true>;
}

/* ------------------------------------------------------------------ mapping */

const TERMINAL = new Set(["succeeded", "failed", "expired", "cancelled", "rejected"]);
export const isTerminal = (status: string) => TERMINAL.has(status);

function toNode(o: Row): AgentNode | null {
  const id = text(o, "id");
  if (!id) return null;
  return {
    id,
    ownerId: text(o, "owner_id"),
    guildId: text(o, "guild_id") || undefined,
    name: text(o, "name") || "CultAgent",
    platform: text(o, "platform") || undefined,
    arch: text(o, "arch") || undefined,
    version: text(o, "agent_version") || undefined,
    capabilities: strings(o.capabilities),
    status: text(o, "status").toLowerCase() || "offline",
    lastSeen: time(o.last_seen_at),
    created: time(o.created_at),
  };
}

function toWorkload(o: Row): AgentWorkload | null {
  const id = text(o, "id");
  if (!id) return null;
  return {
    id,
    nodeId: text(o, "node_id"),
    guildId: text(o, "guild_id") || undefined,
    guildServerId: text(o, "guild_server_id") || undefined,
    personalServerId: text(o, "personal_server_id") || undefined,
    buildId: text(o, "build_id") || undefined,
    name: text(o, "display_name") || "Server",
    localServerId: text(o, "local_server_id") || undefined,
    mc: text(o, "minecraft_version") || undefined,
    loader: text(o, "loader") || undefined,
    network: text(o, "network_mode") || "direct",
    desired: text(o, "desired_state") || "stopped",
    reported: text(o, "reported_state") || undefined,
    updated: time(o.updated_at),
  };
}

function toBinding(o: Row): AgentBinding | null {
  const id = text(o, "id");
  if (!id) return null;
  return {
    id,
    nodeId: text(o, "node_id"),
    scope: text(o, "scope"),
    guildId: text(o, "guild_id") || undefined,
    guildServerId: text(o, "guild_server_id") || undefined,
    personalServerId: text(o, "personal_server_id") || undefined,
    workloadId: text(o, "workload_id") || undefined,
    primary: o.is_primary === true,
    revoked: !!o.revoked_at,
  };
}

function toCommand(o: Row): AgentCommand | null {
  const id = text(o, "id", "command_id");
  if (!id) return null;
  const payload = asRow(o.payload);
  const result = o.result && typeof o.result === "object" ? (o.result as Row) : undefined;
  return {
    id,
    nodeId: text(o, "node_id"),
    workloadId: text(o, "workload_id") || undefined,
    action: text(o, "action"),
    status: text(o, "status", "state").toLowerCase() || "queued",
    error: text(o, "error") || (result ? text(result, "error", "message") : "") || undefined,
    result,
    created: time(o.created_at),
    finished: time(o.finished_at ?? o.completed_at),
    confirmToken: text(payload, "confirm_token") || undefined,
  };
}

function toConsole(o: Row): ConsoleSnap {
  const lines = (Array.isArray(o.lines) ? o.lines : []).map((l, i): ConsoleLine => {
    if (typeof l === "string") return { key: `l${i}`, text: l };
    const r = asRow(l);
    return {
      key: text(r, "seq", "id") || `l${i}`,
      text: text(r, "line", "text", "message", "msg"),
      level: text(r, "level", "lvl").toLowerCase() || undefined,
      at: time(r.ts ?? r.time ?? r.at),
    };
  });
  return { lines: lines.filter((l) => l.text), updatedAt: time(o.updated_at) };
}

/* ------------------------------------------------------------- permissions */

export interface AgentCtx {
  me: string;
  admin: boolean;
  access: Record<string, GuildAccess>;
}

const has = (a: GuildAccess | undefined, perm: string) => !!a && (a.owner || a.perms.includes(perm));

/** GuildMaster / agent.manage / guild.edit / owner / platform admin (server `_require_guild_agent_editor`). */
export const guildAgentEditor = (ctx: AgentCtx, guildId: string) => ctx.admin || has(ctx.access[guildId], "agent.manage") || has(ctx.access[guildId], "guild.edit");

/** Whether the viewer may see or manage any node in this guild (scope=all listing). */
export const canListGuildNodes = guildAgentEditor;

export interface NodeCaps {
  owner: boolean;
  /** Telemetry, workloads, bindings (agent.view). */
  view: boolean;
  /** Commands: list, enqueue, console snapshot (owner, admin, guild owner, guild.edit, agent.manage). */
  control: boolean;
  /** Second confirmation of a held command (agent.command). */
  confirm: boolean;
  /** Raw console (staff: agent.console or guild.edit). */
  console: boolean;
  /** Revoke credentials, detach from the guild (agent.manage). */
  manage: boolean;
  /** Bind this node to servers of its guild (node owner + guild agent editor). */
  bindGuild: boolean;
  /** Bind this node to your personal servers (owner of a node not attached to a guild). */
  bindPersonal: boolean;
}

export function nodeCaps(node: AgentNode, ctx: AgentCtx): NodeCaps {
  const owner = !!ctx.me && node.ownerId === ctx.me;
  const a = node.guildId ? ctx.access[node.guildId] : undefined;
  const top = ctx.admin || owner;
  const live = node.status !== "revoked";
  const control = top || !!a?.owner || has(a, "guild.edit") || has(a, "agent.manage");
  return {
    owner,
    view: top || has(a, "agent.view") || has(a, "agent.manage") || has(a, "guild.edit"),
    control: control && live,
    confirm: (top || has(a, "agent.command") || has(a, "guild.edit")) && live,
    console: control && live && (top || !!a?.owner || has(a, "guild.edit") || has(a, "agent.console")),
    manage: top || has(a, "agent.manage") || has(a, "guild.edit"),
    bindGuild: live && !!node.guildId && top && guildAgentEditor(ctx, node.guildId),
    bindPersonal: live && owner && !node.guildId,
  };
}

/* -------------------------------------------------------------- preview set */

const MIN = 60_000;
const T0 = Date.now();

const MOCK_NODES: AgentNode[] = [
  { id: "n-tower", ownerId: "u-me", name: "Nova's tower", platform: "windows", arch: "x86_64", version: "0.1.4", capabilities: ["server.start", "server.stop", "console"], status: "online", lastSeen: T0 - 9_000, created: T0 - 40 * 24 * 60 * MIN },
  { id: "n-ash", ownerId: "u-kairo", guildId: "g-ash", name: "Ashen rack 01", platform: "linux", arch: "x86_64", version: "0.1.4", capabilities: ["server.start", "server.stop", "console", "playit"], status: "online", lastSeen: T0 - 4_000, created: T0 - 120 * 24 * 60 * MIN },
  { id: "n-laptop", ownerId: "u-me", name: "Old laptop", platform: "linux", arch: "aarch64", version: "0.1.2", capabilities: [], status: "offline", lastSeen: T0 - 3 * 24 * 60 * MIN, created: T0 - 200 * 24 * 60 * MIN },
];

const MOCK_WORKLOADS: Record<string, AgentWorkload[]> = {
  "n-tower": [{ id: "w-coop", nodeId: "n-tower", personalServerId: "s-coop", name: "Skyforge Co-op", localServerId: "skyforge", mc: "1.21.4", loader: "fabric", network: "playit", desired: "running", reported: "running", updated: T0 - 2 * MIN }],
  "n-ash": [
    { id: "w-ash", nodeId: "n-ash", guildId: "g-ash", guildServerId: "s-ash", name: "Ashen SMP", localServerId: "ashen-smp", mc: "1.20.1", loader: "forge", network: "direct", desired: "running", reported: "running", updated: T0 - MIN },
    { id: "w-hard", nodeId: "n-ash", guildId: "g-ash", guildServerId: "s-hard", name: "Hardcore S3", localServerId: "hardcore-s3", mc: "1.21.1", loader: "neoforge", network: "direct", desired: "stopped", reported: "stopped", updated: T0 - 50 * MIN },
  ],
  "n-laptop": [],
};

const MOCK_BINDINGS: Record<string, AgentBinding[]> = {
  "n-tower": [{ id: "b-1", nodeId: "n-tower", scope: "personal", personalServerId: "s-coop", workloadId: "w-coop", primary: true, revoked: false }],
  "n-ash": [
    { id: "b-2", nodeId: "n-ash", scope: "guild", guildId: "g-ash", guildServerId: "s-ash", workloadId: "w-ash", primary: true, revoked: false },
    { id: "b-3", nodeId: "n-ash", scope: "guild", guildId: "g-ash", guildServerId: "s-hard", workloadId: "w-hard", primary: true, revoked: false },
  ],
  "n-laptop": [],
};

const MOCK_TELEMETRY: Record<string, AgentTelemetry> = {
  "n-tower": { recordedAt: T0 - 12_000, metrics: { status: "online", version: "1.21.4", players: { online: 2, max: 6 }, cpu: { percent: 23 }, ram: { used_mb: 5300, total_mb: 32768 }, disk: { used_gb: 212, total_gb: 931 }, tps: 20, mspt: 11.6 } },
  "n-ash": { recordedAt: T0 - 6_000, metrics: { status: "online", version: "1.20.1", players: { online: 21, max: 80 }, cpu: { percent: 61 }, ram: { used_mb: 11800, total_mb: 16384 }, disk: { used_gb: 140, total_gb: 480 }, tps: 19.4, mspt: 38.2 } },
  "n-laptop": { metrics: {} },
};

const MOCK_COMMANDS: Record<string, AgentCommand[]> = {
  "n-tower": [{ id: "c-1", nodeId: "n-tower", workloadId: "w-coop", action: "server.start", status: "succeeded", created: T0 - 64 * MIN, finished: T0 - 63 * MIN }],
  "n-ash": [
    { id: "c-2", nodeId: "n-ash", workloadId: "w-hard", action: "server.stop", status: "succeeded", created: T0 - 52 * MIN, finished: T0 - 51 * MIN },
    { id: "c-3", nodeId: "n-ash", workloadId: "w-ash", action: "server.restart", status: "expired", error: "Command expired (agent offline or timed out).", created: T0 - 26 * 60 * MIN, finished: T0 - 26 * 60 * MIN + 2 * MIN },
  ],
  "n-laptop": [],
};

const MOCK_CONSOLE: Record<string, ConsoleSnap> = {
  "w-ash": {
    updatedAt: T0 - 20_000,
    lines: [
      "[12:01:04 INFO]: Starting minecraft server version 1.20.1",
      "[12:01:19 INFO]: Done (14.92s)! For help, type \"help\"",
      "[12:14:52 INFO]: Kairo joined the game",
      "[12:15:33 INFO]: Mira joined the game",
      "[12:31:07 WARN]: Can't keep up! Is the server overloaded? Running 2104ms or 42 ticks behind",
      "[12:40:11 INFO]: Kairo has made the advancement [Diamonds!]",
    ].map((t, i) => ({ key: `m${i}`, text: t, level: t.includes("WARN") ? "warn" : "info" })),
  },
  "w-coop": { updatedAt: T0 - 90_000, lines: [{ key: "c0", text: "[18:02:11 INFO]: Done (6.41s)! For help, type \"help\"", level: "info" }] },
};

export const useAgents = create<AgentsState>()(() => ({
  nodes: native ? [] : MOCK_NODES,
  loaded: !native,
  loading: false,
  error: null,
  workloads: native ? {} : MOCK_WORKLOADS,
  bindings: native ? {} : MOCK_BINDINGS,
  commands: native ? {} : MOCK_COMMANDS,
  telemetry: native ? {} : MOCK_TELEMETRY,
  consoles: native ? {} : MOCK_CONSOLE,
  inflight: {},
}));

/** Who is looking: their id, admin flag and guild permissions. */
export function useAgentCtx(): AgentCtx {
  const me = useSocial((s) => s.me.id);
  const admin = useAdmin((s) => s.isAdmin === true);
  const access = useGuildAccess((s) => s.access);
  return useMemo(() => ({ me, admin, access }), [me, admin, access]);
}

export function agentCtx(): AgentCtx {
  return { me: useSocial.getState().me.id, admin: useAdmin.getState().isAdmin === true, access: useGuildAccess.getState().access };
}

/* ------------------------------------------------------------------ loading */

/** Your nodes, plus every node of the guilds where you manage agents. */
export async function loadNodes() {
  if (!native) return;
  useAgents.setState({ loading: true, error: null });
  try {
    const access = await loadGuildAccess();
    const ctx = agentCtx();
    const [mine, ...perGuild] = await Promise.all([
      sc.send("api", "list_my_cultagent_nodes", { limit: 100 }),
      ...Object.keys(access)
        .filter((gid) => canListGuildNodes(ctx, gid))
        .map((gid) => sc.send("api", "list_cultagent_nodes_for_a_guild", { guild_id: gid, scope: "all", limit: 100 }).catch(() => null)),
    ]);
    const byId = new Map<string, AgentNode>();
    for (const raw of [mine, ...perGuild]) for (const o of listOf(raw)) {
      const n = toNode(o);
      if (n) byId.set(n.id, n);
    }
    useAgents.setState({ nodes: [...byId.values()].sort((a, b) => Number(b.status === "online") - Number(a.status === "online") || a.name.localeCompare(b.name)), loaded: true, loading: false });
  } catch (e) {
    useAgents.setState({ loading: false, loaded: true, error: errText(e, "Couldn't load your nodes") });
  }
}

const patch = <K extends "workloads" | "bindings" | "commands" | "telemetry">(key: K, nodeId: string, value: AgentsState[K][string]) =>
  useAgents.setState((s) => ({ [key]: { ...s[key], [nodeId]: value } }) as Partial<AgentsState>);

export async function loadWorkloads(nodeId: string) {
  if (!native) return;
  const raw = await sc.send("api", "list_workloads_on_a_node", { node_id: nodeId });
  patch("workloads", nodeId, listOf(raw).map(toWorkload).filter((w): w is AgentWorkload => !!w));
}

export async function loadBindings(nodeId: string) {
  if (!native) return;
  const raw = await sc.send("api", "list_agent_server_bindings", { node_id: nodeId, limit: 100 });
  patch("bindings", nodeId, listOf(raw).map(toBinding).filter((b): b is AgentBinding => !!b && !b.revoked));
}

export async function loadTelemetry(nodeId: string) {
  if (!native) return;
  const o = recordOf(await sc.send("api", "get_filtered_telemetry_for_a_node", { node_id: nodeId })) ?? {};
  patch("telemetry", nodeId, { metrics: asRow(o.metrics), recordedAt: time(o.recorded_at) });
}

export async function loadCommands(nodeId: string) {
  if (!native) return;
  const raw = await sc.send("api", "list_commands_for_a_node", { node_id: nodeId, limit: 25 });
  const fresh = listOf(raw).map(toCommand).filter((c): c is AgentCommand => !!c);
  // Keep confirm tokens we were handed when enqueuing (lists never carry them).
  const prev = new Map((useAgents.getState().commands[nodeId] ?? []).map((c) => [c.id, c]));
  patch("commands", nodeId, fresh.map((c) => ({ ...c, confirmToken: c.confirmToken ?? prev.get(c.id)?.confirmToken })));
  for (const c of fresh) if (!isTerminal(c.status) && c.status !== "awaiting_confirm") track(nodeId, c.id);
}

/** Everything the viewer may see about one node. Errors from parts they can't read are ignored. */
export async function loadNodeDetail(node: AgentNode) {
  if (!native) return;
  const caps = nodeCaps(node, agentCtx());
  const jobs: Promise<unknown>[] = [];
  if (caps.view) jobs.push(loadWorkloads(node.id), loadBindings(node.id), loadTelemetry(node.id));
  if (caps.control) jobs.push(loadCommands(node.id));
  const results = await Promise.allSettled(jobs);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed && statusOf(failed.reason) !== 403) toast({ title: `Couldn't load all of ${node.name}`, body: errText(failed.reason), tone: "warn" });
}

/* ----------------------------------------------------------------- commands */

const ACTION_LABEL: Record<string, string> = {
  "server.start": "Start",
  "server.stop": "Stop",
  "server.restart": "Restart",
  "server.status": "Status check",
  "server.console.read": "Read console",
  "server.console.execute": "Console command",
  "server.player.kick": "Kick player",
  "server.player.ban": "Ban player",
  "node.status": "Node status",
  "node.metrics": "Node metrics",
  "server.list": "List servers",
  "server.config.read": "Read properties",
  "server.config.update": "Change properties",
  "builds.provision": "Install build",
  "server.eula.accept": "Accept EULA and start",
};
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? a;

/** cf-agent answers `{ ok, command, data, error }`; the handler's own result is `data`. */
export const commandData = (c?: AgentCommand): Row => asRow(dataOf(c?.result ?? {}));

/** The launcher must pass `confirm: true` for these (server LAUNCHER_HIGH_RISK). */
const HIGH_RISK = new Set(["server.stop", "server.restart", "server.config.update", "builds.provision", "server.player.ban", "server.eula.accept"]);

const MOJANG_EULA = "https://aka.ms/MinecraftEULA";

/** CultAgent 0.2.4+ refuses to start a server whose Minecraft EULA nobody accepted (`eula_required`). */
function eulaNeeded(cmd: AgentCommand) {
  return commandData(cmd).eula_required === true || /^eula_required/.test(cmd.error ?? "");
}

/** Never accepted silently: the user opens Mojang's EULA, then explicitly chooses Accept and start. */
function askEula(cmd: AgentCommand) {
  const node = useAgents.getState().nodes.find((n) => n.id === cmd.nodeId);
  const data = commandData(cmd);
  const url = typeof data.eula_url === "string" && data.eula_url.startsWith("https://") ? data.eula_url : MOJANG_EULA;
  const localServerId = text(data, "server_id") || undefined;
  if (!node) return;
  toast({
    title: "This server needs the Minecraft EULA",
    body: "CultAgent won't start it until someone accepts Mojang's EULA for it.",
    tone: "warn",
    ttl: 20_000,
    action: {
      label: "Read the EULA",
      run: () => {
        void sc.openExternal(url).catch(() => window.open(url, "_blank", "noopener"));
        confirmAction({
          title: "Accept the Minecraft EULA?",
          target: localServerId ?? "This server",
          targetSub: node.name,
          effects: [`You agree to Mojang's Minecraft EULA (${url}) for this server.`, "CultAgent records that you accepted it, and when.", "Then the server starts."],
          confirmLabel: "Accept and start",
          run: () => runCommand(node, { action: "server.eula.accept", workloadId: cmd.workloadId, localServerId, payload: { accept: true, start: true } }),
        });
      },
    },
  });
}

const timers = new Map<string, number>();

function upsertCommand(cmd: AgentCommand) {
  useAgents.setState((s) => {
    const list = s.commands[cmd.nodeId] ?? [];
    const prev = list.find((c) => c.id === cmd.id);
    const next = { ...prev, ...cmd, confirmToken: cmd.confirmToken ?? prev?.confirmToken };
    return { commands: { ...s.commands, [cmd.nodeId]: prev ? list.map((c) => (c.id === cmd.id ? next : c)) : [next, ...list].slice(0, 40) } };
  });
}

function settle(cmd: AgentCommand) {
  window.clearTimeout(timers.get(cmd.id));
  timers.delete(cmd.id);
  useAgents.setState((s) => {
    const inflight = { ...s.inflight };
    delete inflight[cmd.id];
    return { inflight };
  });
  if (/^server\.(start|stop|restart|eula\.accept)$/.test(cmd.action)) void loadWorkloads(cmd.nodeId).catch(() => {});
  if (cmd.status === "failed" && /^server\.(start|restart)$/.test(cmd.action) && eulaNeeded(cmd)) return askEula(cmd);
  if (cmd.action === "server.console.read" && cmd.workloadId) void loadConsole(cmd.nodeId, cmd.workloadId).catch(() => {});
  if (cmd.status === "failed" || cmd.status === "expired") toast({ title: `${actionLabel(cmd.action)} didn't go through`, body: cmd.error ?? (cmd.status === "expired" ? "The node didn't pick it up in time." : undefined), tone: "bad" });
}

/** Poll one command until it finishes (2.5 s, then slower; gives up after 3 min). */
function track(nodeId: string, commandId: string, started = Date.now()) {
  if (!native || timers.has(commandId)) return;
  useAgents.setState((s) => ({ inflight: { ...s.inflight, [commandId]: true } }));
  const tick = async () => {
    timers.delete(commandId);
    try {
      const cmd = toCommand(recordOf(await sc.send("api", "get_a_queued_command_and_its_result", { node_id: nodeId, command_id: commandId })) ?? {});
      if (cmd) {
        upsertCommand(cmd);
        if (isTerminal(cmd.status)) return settle(cmd);
        if (cmd.status === "awaiting_confirm") return settle(cmd);
      }
    } catch {
      /* try again */
    }
    const age = Date.now() - started;
    if (age > 180_000) {
      useAgents.setState((s) => {
        const inflight = { ...s.inflight };
        delete inflight[commandId];
        return { inflight };
      });
      return;
    }
    timers.set(commandId, window.setTimeout(() => void tick(), age > 30_000 ? 6000 : 2500));
  };
  timers.set(commandId, window.setTimeout(() => void tick(), 1500));
}

/** Live updates if the helper ever relays them (payload: {id, node_id, status, result}). */
function handleAgentFrame(f: sc.Frame) {
  if (String(f.type ?? "").toLowerCase() !== "agent.command.updated") return;
  const cmd = toCommand(asRow(dataOf(f.payload ?? f)));
  if (!cmd || !cmd.nodeId) return;
  upsertCommand(cmd);
  if (isTerminal(cmd.status)) settle(cmd);
}

export interface CommandInput {
  action: string;
  workloadId?: string;
  localServerId?: string;
  payload?: Row;
}

/** Enqueue a command (start/stop/restart, console…). The caller has already asked for confirmation where it matters. */
export async function runCommand(node: AgentNode, input: CommandInput): Promise<AgentCommand | null> {
  const confirm = HIGH_RISK.has(input.action);
  if (!native) return simulate(node, input);
  try {
    const raw = await sc.mutate("api", "enqueue_command_for_a_node", {
      node_id: node.id,
      action: input.action,
      payload: input.payload ?? {},
      workload_id: input.workloadId,
      local_server_id: input.localServerId,
      ...(confirm ? { confirm: true } : {}),
    });
    const cmd = toCommand(recordOf(raw) ?? {});
    if (!cmd) throw new Error("The server didn't return the command");
    cmd.nodeId ||= node.id;
    upsertCommand(cmd);
    if (cmd.status === "awaiting_confirm") {
      toast({ title: `${actionLabel(cmd.action)} needs one more confirmation`, body: "This node's command profile holds it until you confirm.", tone: "warn" });
    } else track(node.id, cmd.id);
    return cmd;
  } catch (e) {
    toast({ title: `${actionLabel(input.action)} on ${node.name} failed`, body: errText(e), tone: "bad" });
    return null;
  }
}

/** Release a command the server is holding (`awaiting_confirm`). */
export async function confirmCommand(node: AgentNode, cmd: AgentCommand) {
  if (!native) return upsertCommand({ ...cmd, status: "queued", confirmToken: undefined });
  if (!cmd.confirmToken) {
    toast({ title: "This command can't be confirmed from here", body: "Its confirmation code was issued to whoever sent it.", tone: "warn" });
    return;
  }
  try {
    const raw = await sc.mutate("api", "confirm_a_high-risk_command_(e.g._backup.restore)", { node_id: node.id, command_id: cmd.id, confirm_token: cmd.confirmToken });
    const next = toCommand(recordOf(raw) ?? {});
    if (next) {
      upsertCommand({ ...next, nodeId: next.nodeId || node.id, confirmToken: undefined });
      track(node.id, next.id);
    }
  } catch (e) {
    toast({ title: "Couldn't confirm the command", body: errText(e), tone: "bad" });
  }
}

/* ------------------------------------------------------------------ console */

export async function loadConsole(nodeId: string, workloadId: string) {
  if (!native) return;
  const o = recordOf(await sc.send("api", "cached_console_snapshot_for_a_bound_workload", { node_id: nodeId, workload_id: workloadId })) ?? {};
  useAgents.setState((s) => ({ consoles: { ...s.consoles, [workloadId]: toConsole(o) } }));
}

/* ---------------------------------------------------------------- lifecycle */

export interface PairingCode {
  code: string;
  expiresAt?: number;
  guildId?: string;
}

/** A short-lived code for `cf-agent register --code <code>` on the machine to add. */
export async function createPairing(guildId?: string): Promise<PairingCode | null> {
  if (!native) return { code: "K7Q2-9XMD", expiresAt: Date.now() + 10 * MIN, guildId };
  try {
    const o = recordOf(await sc.mutate("api", "create_a_short-lived_pairing_code_for_cf-agent_claim", guildId ? { guild_id: guildId } : {})) ?? {};
    const code = text(o, "code");
    if (!code) throw new Error("The server didn't return a code");
    return { code, expiresAt: time(o.expires_at), guildId: text(o, "guild_id") || undefined };
  } catch (e) {
    toast({ title: "Couldn't create a pairing code", body: errText(e), tone: "bad" });
    return null;
  }
}

/** The server's own page for `cf-agent login` codes (DEVICE_VERIFICATION_URI). */
export const DEVICE_LINK_URL = "https://cultforge.com/agent/link";

/**
 * Approve a pending `cf-agent login` (`approve_a_pending_device_login_(browser_/_launcher)`;
 * the helper's `/send/{module}/{command:path}` route carries the slash since MX04).
 * An older helper answers 404: the code then opens on the server's approval page.
 */
export async function approveDevice(userCode: string, guildId?: string): Promise<"approved" | "browser" | null> {
  const code = userCode.trim().toUpperCase();
  if (!native) return "approved";
  try {
    await sc.request(`/send/api/${encodeURIComponent("approve_a_pending_device_login_(browser_/_launcher)")}`, { method: "POST", body: { user_code: code, ...(guildId ? { guild_id: guildId } : {}) } });
    void loadNodes();
    return "approved";
  } catch (e) {
    if (statusOf(e) === 404 && !/device|code/i.test(errText(e, ""))) {
      await sc.openExternal(`${DEVICE_LINK_URL}?code=${encodeURIComponent(code)}`).catch(() => {});
      return "browser";
    }
    toast({ title: "Couldn't approve that login", body: errText(e), tone: "bad" });
    return null;
  }
}

export async function revokeNode(node: AgentNode) {
  if (!native) {
    useAgents.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === node.id ? { ...n, status: "revoked" } : n)) }));
    toast({ title: `${node.name} can no longer sign in`, tone: "ok" });
    return;
  }
  try {
    await sc.mutate("api", "revoke_agent_credentials", { node_id: node.id });
    toast({ title: `${node.name} can no longer sign in`, body: "Pair it again to bring it back.", tone: "ok" });
    await loadNodes();
  } catch (e) {
    toast({ title: `Couldn't revoke ${node.name}`, body: errText(e), tone: "bad" });
  }
}

export async function detachNode(node: AgentNode) {
  if (!node.guildId) return;
  if (!native) {
    useAgents.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === node.id ? { ...n, guildId: undefined } : n)) }));
    return;
  }
  try {
    await sc.mutate("api", "detach_an_agent_node_from_a_guild", { guild_id: node.guildId, node_id: node.id });
    toast({ title: `${node.name} left the guild`, tone: "ok" });
    await loadNodes();
  } catch (e) {
    toast({ title: `Couldn't detach ${node.name}`, body: errText(e), tone: "bad" });
  }
}

/* ----------------------------------------------------------------- bindings */

export interface BindTarget {
  kind: "guild" | "personal";
  serverId: string;
  guildId?: string;
}

async function bindingCall(label: string, run: () => Promise<unknown>, nodeId: string) {
  try {
    await run();
    toast({ title: label, tone: "ok" });
  } catch (e) {
    toast({ title: "That didn't work", body: errText(e), tone: "bad" });
  }
  await Promise.allSettled([loadBindings(nodeId), loadWorkloads(nodeId)]);
}

export function bindServer(node: AgentNode, t: BindTarget, primary: boolean, serverName: string) {
  if (!native) return mockBind(node, t, primary);
  return bindingCall(
    `${serverName} now runs on ${node.name}`,
    () =>
      t.kind === "guild"
        ? sc.mutate("api", "bind_guild_server_to_agent", { guild_id: t.guildId, server_id: t.serverId, node_id: node.id, as_primary: primary })
        : sc.mutate("api", "bind_personal_server_to_agent", { server_id: t.serverId, node_id: node.id, as_primary: primary }),
    node.id,
  );
}

export function unbindServer(node: AgentNode, t: BindTarget, serverName: string) {
  if (!native) {
    useAgents.setState((s) => ({ bindings: { ...s.bindings, [node.id]: (s.bindings[node.id] ?? []).filter((b) => (t.kind === "guild" ? b.guildServerId : b.personalServerId) !== t.serverId) } }));
    return Promise.resolve();
  }
  return bindingCall(
    `${serverName} is no longer bound to ${node.name}`,
    () =>
      t.kind === "guild"
        ? sc.mutate("api", "unbind_guild_server_from_agent", { guild_id: t.guildId, server_id: t.serverId, node_id: node.id }, "DELETE")
        : sc.mutate("api", "unbind_personal_server_from_agent", { server_id: t.serverId, node_id: node.id }, "DELETE"),
    node.id,
  );
}

export function makePrimary(node: AgentNode, t: BindTarget, serverName: string) {
  if (!native) {
    useAgents.setState((s) => ({ bindings: { ...s.bindings, [node.id]: (s.bindings[node.id] ?? []).map((b) => ((t.kind === "guild" ? b.guildServerId : b.personalServerId) === t.serverId ? { ...b, primary: true } : b)) } }));
    return Promise.resolve();
  }
  return bindingCall(
    `${node.name} is now the primary node for ${serverName}`,
    () =>
      t.kind === "guild"
        ? sc.mutate("api", "set_primary_agent_for_a_guild_server", { guild_id: t.guildId, server_id: t.serverId, node_id: node.id }, "PUT")
        : sc.mutate("api", "set_primary_agent_for_a_personal_server", { server_id: t.serverId, node_id: node.id }, "PUT"),
    node.id,
  );
}

/* -------------------------------------------------------------- preview sim */

function mockBind(node: AgentNode, t: BindTarget, primary: boolean) {
  const id = `b-${Math.random().toString(36).slice(2, 7)}`;
  const wl = `w-${Math.random().toString(36).slice(2, 7)}`;
  useAgents.setState((s) => ({
    bindings: { ...s.bindings, [node.id]: [...(s.bindings[node.id] ?? []), { id, nodeId: node.id, scope: t.kind, guildId: t.guildId, guildServerId: t.kind === "guild" ? t.serverId : undefined, personalServerId: t.kind === "personal" ? t.serverId : undefined, workloadId: wl, primary, revoked: false }] },
    workloads: { ...s.workloads, [node.id]: [...(s.workloads[node.id] ?? []), { id: wl, nodeId: node.id, guildId: t.guildId, guildServerId: t.kind === "guild" ? t.serverId : undefined, personalServerId: t.kind === "personal" ? t.serverId : undefined, name: "New server", network: "direct", desired: "stopped", reported: "stopped" }] },
  }));
  return Promise.resolve();
}

/** What the preview's fake node answers (shaped like cf-agent's dispatch result). */
const PREVIEW_RESULT: Record<string, Row> = {
  "server.status": { ok: true, data: { state: "running", pid: 18244, uptime_seconds: 5400, players_online: 2 } },
  "node.status": { ok: true, data: { running: true, servers: 1, network: "playit" } },
  "server.list": { ok: true, data: { servers: [{ id: "skyforge", name: "Skyforge Co-op", state: "running", port: 25565 }] } },
  "server.config.read": {
    ok: true,
    data: { properties: { motd: "Skyforge Co-op", "max-players": "6", difficulty: "normal", gamemode: "survival", pvp: "true", "white-list": "true", "view-distance": "10", "simulation-distance": "8", "spawn-protection": "16", "online-mode": "true", "rcon.password": "[redacted]" } },
  },
};

function simulate(node: AgentNode, input: CommandInput): AgentCommand {
  const cmd: AgentCommand = { id: `c-${Math.random().toString(36).slice(2, 8)}`, nodeId: node.id, workloadId: input.workloadId, action: input.action, status: "queued", created: Date.now() };
  upsertCommand(cmd);
  useAgents.setState((s) => ({ inflight: { ...s.inflight, [cmd.id]: true } }));
  window.setTimeout(() => upsertCommand({ ...cmd, status: "dispatched" }), 900);
  window.setTimeout(() => {
    const done = { ...cmd, status: node.status === "online" ? "succeeded" : "expired", finished: Date.now(), error: node.status === "online" ? undefined : "Command expired (agent offline or timed out).", result: node.status === "online" ? (PREVIEW_RESULT[input.action] ?? { ok: true }) : undefined };
    upsertCommand(done);
    useAgents.setState((s) => {
      const inflight = { ...s.inflight };
      delete inflight[cmd.id];
      const state = input.action === "server.stop" ? "stopped" : input.action === "server.start" || input.action === "server.restart" ? "running" : null;
      if (!state || done.status !== "succeeded" || !input.workloadId) return { inflight };
      return { inflight, workloads: { ...s.workloads, [node.id]: (s.workloads[node.id] ?? []).map((w) => (w.id === input.workloadId ? { ...w, desired: state, reported: state, updated: Date.now() } : w)) } };
    });
    if (input.action === "server.console.execute" && input.workloadId) {
      const wl = input.workloadId;
      useAgents.setState((s) => {
        const snap = s.consoles[wl] ?? { lines: [] };
        return { consoles: { ...s.consoles, [wl]: { updatedAt: Date.now(), lines: [...snap.lines, { key: `x${Date.now()}`, text: `> ${String(input.payload?.command ?? "")}`, level: "info" }] } } };
      });
    }
    if (done.status === "expired") toast({ title: `${actionLabel(cmd.action)} didn't go through`, body: done.error, tone: "bad" });
  }, 2600);
  return cmd;
}

/* -------------------------------------------------------------------- start */

let started = false;
/** Load nodes when a session starts (desktop); relays command frames. */
export function startAgents() {
  if (started || !native) return;
  started = true;
  onSession({
    signedIn: () => useAgents.setState({ loaded: false }),
    signedOut: () => useAgents.setState({ nodes: [], loaded: false, workloads: {}, bindings: {}, commands: {}, telemetry: {}, consoles: {}, inflight: {} }),
  });
  sc.onFrame(handleAgentFrame);
}

startAgents();

