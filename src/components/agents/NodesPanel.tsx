/**
 * Servers → Nodes: your CultAgent nodes (and your guilds' when you manage
 * agents). Each node shows its telemetry, the servers it runs with
 * start/stop/restart, recent commands, the staff console and server bindings.
 * Every control checks `nodeCaps`, which mirrors the server's own rules.
 * "Open controller" frames the node's own panel through the CultForge relay (RemoteAgent.tsx);
 * the cloud commands here stay as quick actions.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Activity, Check, ChevronRight, Cpu, Download, Trash, Link2, List, Monitor, MoreHorizontal, Play, Plus, RefreshCw, RotateCw, Send, ShieldCheck, SlidersHorizontal, Square, Star, Terminal, Unlink, UserX } from "lucide-react";
import { native } from "@/backend/tauri";
import { useConfirm } from "@/components/servers/Confirm";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Dot, Empty } from "@/components/ui/kit";
import { ContextMenu, Menu, type MenuItem } from "@/components/ui/Overlay";
import type { Server } from "@/data/types";
import { updateLine } from "@/lib/agentUpdate";
import { num, type Row } from "@/lib/apiRows";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { skipWhileBusy } from "@/lib/timeout";
import {
  actionLabel,
  bindServer,
  commandData,
  confirmCommand,
  detachNode,
  isTerminal,
  loadCommands,
  loadConsole,
  loadNodeDetail,
  loadNodes,
  loadTelemetry,
  loadWorkloads,
  makePrimary,
  nodeCaps,
  revokeNode,
  runCommand,
  unbindServer,
  useAgentCtx,
  useAgents,
  guildAgentEditor,
  type AgentBinding,
  type AgentCommand,
  type AgentCtx,
  type AgentNode,
  type AgentWorkload,
  type NodeCaps,
} from "@/stores/agentsLive";
import { useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { ApproveLoginModal, PairNodeModal } from "./AgentDialogs";
import { ThisPcCard } from "./LocalAgent";
import { PlayersModal, PropertiesModal } from "./RemoteTools";

type Tone = "neutral" | "accent" | "ok" | "warn" | "bad" | "info";

const EMPTY_W: AgentWorkload[] = [];
const EMPTY_B: AgentBinding[] = [];
const EMPTY_C: AgentCommand[] = [];

const NODE_TONE: Record<string, Tone> = { online: "ok", offline: "neutral", error: "bad", revoked: "bad" };
const NODE_LABEL: Record<string, string> = { online: "Online", offline: "Offline", error: "Error", revoked: "Revoked" };

const stateTone = (s: string): Tone => (/run|online|up/.test(s) ? "ok" : /start|stop(p)?ing|restart|provision/.test(s) ? "warn" : /crash|error|fail/.test(s) ? "bad" : "neutral");
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, " ") : s);

const CMD_TONE = (s: string): Tone => (s === "succeeded" ? "ok" : s === "failed" || s === "expired" ? "bad" : s === "awaiting_confirm" ? "warn" : "info");
const CMD_LABEL: Record<string, string> = { queued: "Queued", dispatched: "Sent to node", succeeded: "Done", failed: "Failed", expired: "Expired", awaiting_confirm: "Needs confirmation" };

/** Find the Gen3 server for a binding (`guild:<id>` / `personal:<id>` on desktop, plain ids in the preview). */
function serverFor(servers: Server[], kind: "guild" | "personal", rawId?: string): Server | undefined {
  if (!rawId) return undefined;
  return servers.find((s) => s.id === `${kind}:${rawId}` || s.id === rawId);
}

/* --------------------------------------------------------------- telemetry */

interface Tile {
  label: string;
  value: string;
  sub?: string;
  frac?: number;
}

const pick = (m: Row, ...paths: string[]): unknown => {
  for (const p of paths) {
    let v: unknown = m;
    for (const k of p.split(".")) v = v && typeof v === "object" ? (v as Row)[k] : undefined;
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};

function usage(m: Row, key: string, unit: "MB" | "GB"): Tile | null {
  const used = num(pick(m, `${key}.used_${unit.toLowerCase()}`, `${key}.used`, `system.${key}_used_${unit.toLowerCase()}`));
  const total = num(pick(m, `${key}.total_${unit.toLowerCase()}`, `${key}.total`, `system.${key}_total_${unit.toLowerCase()}`));
  const pct = num(pick(m, `${key}.percent`, `${key}.pct`, `system.${key}_percent`, key));
  const label = key.toUpperCase();
  if (used !== undefined && total) {
    const show = (v: number) => (unit === "MB" && v >= 1024 ? `${(v / 1024).toFixed(1)} GB` : `${Math.round(v)} ${unit}`);
    return { label, value: show(used), sub: `of ${show(total)}`, frac: used / total };
  }
  if (pct !== undefined) return { label, value: `${Math.round(pct)}%`, frac: pct / 100 };
  return null;
}

function tiles(metrics: Row): Tile[] {
  const out: Tile[] = [];
  const cpu = num(pick(metrics, "cpu.percent", "cpu.usage", "system.cpu_percent", "cpu"));
  if (cpu !== undefined) out.push({ label: "CPU", value: `${Math.round(cpu)}%`, frac: cpu / 100 });
  for (const t of [usage(metrics, "ram", "MB"), usage(metrics, "disk", "GB")]) if (t) out.push(t);
  const tps = num(pick(metrics, "tps", "minecraft.tps"));
  if (tps !== undefined) out.push({ label: "TPS", value: tps.toFixed(1), frac: tps / 20 });
  const mspt = num(pick(metrics, "mspt", "minecraft.mspt"));
  if (mspt !== undefined) out.push({ label: "MSPT", value: `${mspt.toFixed(1)} ms`, frac: Math.min(1, mspt / 50) });
  const players = num(pick(metrics, "players.online", "players.count", "minecraft.players", "players"));
  const max = num(pick(metrics, "players.max", "minecraft.max_players"));
  if (players !== undefined) out.push({ label: "Players", value: String(players), sub: max ? `of ${max}` : undefined, frac: max ? players / max : undefined });
  if (out.length) return out;
  // Unknown shape: show the plain values the server let us see.
  for (const [k, v] of Object.entries(metrics)) {
    if (out.length >= 6) break;
    if (typeof v === "number" || (typeof v === "string" && v.length < 24) || typeof v === "boolean") out.push({ label: k.replace(/_/g, " "), value: String(v) });
  }
  return out;
}

function TelemetryTiles({ node }: { node: AgentNode }) {
  const t = useAgents((s) => s.telemetry[node.id]);
  const now = useNow(5000);
  const list = useMemo(() => tiles(t?.metrics ?? {}), [t]);
  if (!t) return <div className="h-[74px] animate-pulse rounded-xl bg-ink-2" />;
  if (!list.length)
    return <div className="rounded-xl border border-dashed border-line px-4 py-3 text-[12.5px] text-fg-3">{node.status === "online" ? "No telemetry yet. The node sends it every few minutes." : "No telemetry while the node is offline."}</div>;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {list.map((x) => (
          <div key={x.label} className="rounded-xl border border-line bg-ink-2/60 px-3 py-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">{x.label}</div>
            <div className="mt-1 text-[16px] font-semibold tabular text-fg">{x.value}</div>
            <div className="text-[11px] text-fg-4">{x.sub ?? " "}</div>
            {x.frac !== undefined && (
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-4">
                <div className={cn("h-full rounded-full", x.frac > 0.85 ? "bg-bad" : x.frac > 0.65 ? "bg-warn" : "bg-accent")} style={{ width: `${Math.max(2, Math.min(100, x.frac * 100))}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
      {t.recordedAt && <div className="mt-1.5 text-[11px] text-fg-4">Reported {ago(t.recordedAt, now)}</div>}
    </div>
  );
}

/* ----------------------------------------------------------------- console */

function ConsoleView({ node, w }: { node: AgentNode; w: AgentWorkload }) {
  const snap = useAgents((s) => s.consoles[w.id]);
  const commands = useAgents((s) => s.commands[node.id] ?? EMPTY_C);
  const inflight = useAgents((s) => s.inflight);
  const [line, setLine] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const reading = commands.some((c) => c.workloadId === w.id && c.action === "server.console.read" && inflight[c.id]);
  const lines = snap?.lines ?? [];
  const now = useNow(10_000);

  useEffect(() => {
    void loadConsole(node.id, w.id).catch(() => {});
  }, [node.id, w.id]);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines.length]);

  const send = () => {
    const cmd = line.trim().replace(/^\//, "");
    if (!cmd) return;
    setLine("");
    void runCommand(node, { action: "server.console.execute", workloadId: w.id, localServerId: w.localServerId, payload: { command: cmd } });
  };

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-line bg-black">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[11px] text-fg-4">
        <span className="flex items-center gap-1.5">
          <Terminal className="size-3" /> Console · {snap?.updatedAt ? `snapshot ${ago(snap.updatedAt, now)}` : "no snapshot yet"}
        </span>
        <Button
          size="xs"
          variant="ghost"
          loading={reading}
          icon={<RefreshCw className="size-3" />}
          disabled={node.status !== "online"}
          onClick={() => void runCommand(node, { action: "server.console.read", workloadId: w.id, localServerId: w.localServerId })}
        >
          Read latest
        </Button>
      </div>
      <div ref={box} className="max-h-[220px] min-h-[96px] overflow-y-auto px-3 py-2 font-mono text-[11.5px] leading-[1.55]">
        {lines.length ? (
          lines.map((l) => (
            <div key={l.key} className={cn("whitespace-pre-wrap break-all", l.level === "warn" || l.level === "warning" ? "text-warn" : l.level === "error" ? "text-bad" : "text-fg-2")}>
              {l.text}
            </div>
          ))
        ) : (
          <div className="py-6 text-center text-fg-4">Nothing captured yet. Read latest asks the node for the console.</div>
        )}
      </div>
      <form
        className="flex items-center gap-2 border-t border-line px-2 py-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <span className="pl-1 font-mono text-[12px] text-fg-4">/</span>
        <input
          value={line}
          maxLength={200}
          onChange={(e) => setLine(e.target.value)}
          placeholder={node.status === "online" ? "say hello, list, time set day…" : "The node is offline"}
          disabled={node.status !== "online"}
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-fg outline-none placeholder:text-fg-4"
        />
        <IconButton label="Run command" size="sm" type="submit" disabled={!line.trim() || node.status !== "online"}>
          <Send className="size-3.5" />
        </IconButton>
      </form>
    </div>
  );
}

/* --------------------------------------------------------------- workloads */

function WorkloadRow({ node, w, caps, ctx, binding, ask }: { node: AgentNode; w: AgentWorkload; caps: NodeCaps; ctx: AgentCtx; binding?: AgentBinding; ask: ReturnType<typeof useConfirm>[1] }) {
  const servers = useServers((s) => s.servers);
  const commands = useAgents((s) => s.commands[node.id] ?? EMPTY_C);
  const inflight = useAgents((s) => s.inflight);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [tool, setTool] = useState<"props" | "players" | null>(null);
  const kind = w.guildServerId ? "guild" : "personal";
  const server = serverFor(servers, kind, w.guildServerId ?? w.personalServerId);
  const name = server?.name ?? w.name;
  const pending = commands.find((c) => c.workloadId === w.id && /^server\.(start|stop|restart)$/.test(c.action) && !isTerminal(c.status) && inflight[c.id]);
  const state = w.reported ?? w.desired;
  const bound = !!binding;
  const online = node.status === "online";
  const target = { kind, serverId: (w.guildServerId ?? w.personalServerId) as string, guildId: w.guildId } as const;
  const canBindHere = kind === "guild" ? !!w.guildId && guildAgentEditor(ctx, w.guildId) : caps.owner;

  const lifecycle = async (action: "server.start" | "server.stop" | "server.restart") => {
    if (action !== "server.start") {
      const verb = action === "server.stop" ? "Stop" : "Restart";
      const ok = await ask({
        title: `${verb} ${name}?`,
        body: (
          <>
            {node.name} will {verb.toLowerCase()} <b className="text-fg">{name}</b>. Players on it are disconnected{action === "server.restart" ? " until it's back up" : ""}.
          </>
        ),
        confirm: `${verb} ${name}`,
        danger: true,
      });
      if (!ok) return;
    }
    void runCommand(node, { action, workloadId: w.id, localServerId: w.localServerId });
  };

  const menu: MenuItem[] = [];
  if (caps.control && bound && online) {
    menu.push(
      { label: "Check status", icon: <Activity className="size-4" />, onSelect: () => void runCommand(node, { action: "server.status", workloadId: w.id, localServerId: w.localServerId }) },
      { label: "Server properties…", icon: <SlidersHorizontal className="size-4" />, onSelect: () => setTool("props") },
      { label: "Kick or ban a player…", icon: <UserX className="size-4" />, onSelect: () => setTool("players") },
    );
    if (w.buildId)
      menu.push({
        label: "Install its build again",
        icon: <Download className="size-4" />,
        onSelect: async () => {
          if (
            await ask({
              title: `Install the build on ${name} again?`,
              body: <>{node.name} installs the bound build's loader and mods into <b className="text-fg">{name}</b>, e.g. after a guild release. Best done while it's stopped.</>,
              confirm: "Install build",
            })
          )
            void runCommand(node, { action: "builds.provision", workloadId: w.id, localServerId: w.localServerId, payload: { build_id: w.buildId } });
        },
      });
    menu.push("sep");
  }
  if (bound && binding && !binding.primary && canBindHere && target.serverId)
    menu.push({ label: "Make this the primary node", icon: <Star className="size-4" />, onSelect: () => void makePrimary(node, target, name) });
  if (bound && canBindHere && target.serverId)
    menu.push({
      label: `Unbind ${name}`,
      icon: <Unlink className="size-4" />,
      danger: true,
      onSelect: async () => {
        if (await ask({ title: `Unbind ${name} from ${node.name}?`, body: `${node.name} stops running ${name} for CultForge. You can bind it again later.`, confirm: "Unbind", danger: true })) void unbindServer(node, target, name);
      },
    });
  if (menu.at(-1) === "sep") menu.pop();

  return (
    <ContextMenu items={menu} width={250} className="rounded-xl border border-line bg-ink-2/40 px-3.5 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13.5px] font-semibold text-fg">{name}</span>
            {binding?.primary && (
              <Chip tone="accent" className="h-5" icon={<Star className="size-3" />}>
                Primary
              </Chip>
            )}
            {!bound && <Chip className="h-5">Not bound</Chip>}
          </div>
          <div className="mt-0.5 truncate text-[11.5px] text-fg-3">
            {[w.mc && `Minecraft ${w.mc}`, w.loader && cap(w.loader), w.network === "playit" ? "playit tunnel" : "direct", w.localServerId && `local id ${w.localServerId}`].filter(Boolean).join(" · ")}
          </div>
        </div>
        <Chip tone={pending ? "info" : stateTone(state)} icon={pending ? <Spinner className="size-3" /> : <Dot tone={stateTone(state)} />}>
          {pending ? `${actionLabel(pending.action)}…` : cap(state)}
        </Chip>
        {caps.control && bound && (
          <div className="flex items-center gap-1">
            <IconButton label={online ? `Start ${name}` : "The node is offline"} size="sm" disabled={!online || !!pending || /run/.test(state)} onClick={() => void lifecycle("server.start")}>
              <Play className="size-3.5" />
            </IconButton>
            <IconButton label={online ? `Restart ${name}` : "The node is offline"} size="sm" disabled={!online || !!pending} onClick={() => void lifecycle("server.restart")}>
              <RotateCw className="size-3.5" />
            </IconButton>
            <IconButton label={online ? `Stop ${name}` : "The node is offline"} size="sm" className="hover:text-bad" disabled={!online || !!pending || /stop/.test(state)} onClick={() => void lifecycle("server.stop")}>
              <Square className="size-3.5" />
            </IconButton>
          </div>
        )}
        {caps.console && bound && (
          <IconButton label={consoleOpen ? "Hide console" : "Console (staff)"} size="sm" active={consoleOpen} onClick={() => setConsoleOpen((o) => !o)}>
            <Terminal className="size-3.5" />
          </IconButton>
        )}
        {menu.length > 0 && (
          <Menu
            items={menu}
            width={250}
            trigger={({ toggle }) => (
              <IconButton label="More" size="sm" onClick={toggle}>
                <MoreHorizontal className="size-3.5" />
              </IconButton>
            )}
          />
        )}
      </div>
      {consoleOpen && caps.console && <ConsoleView node={node} w={w} />}
      {tool === "props" && <PropertiesModal node={node} w={w} name={name} onClose={() => setTool(null)} />}
      {tool === "players" && <PlayersModal node={node} w={w} name={name} onClose={() => setTool(null)} />}
    </ContextMenu>
  );
}

/* ---------------------------------------------------------------- commands */

function CommandList({ node, caps }: { node: AgentNode; caps: NodeCaps }) {
  const commands = useAgents((s) => s.commands[node.id] ?? EMPTY_C);
  const workloads = useAgents((s) => s.workloads[node.id] ?? EMPTY_W);
  const now = useNow(10_000);
  const [open, setOpen] = useState<string | null>(null);
  if (!commands.length) return <div className="px-1 py-3 text-[12.5px] text-fg-3">No commands sent to this node yet.</div>;
  return (
    <div className="divide-y divide-line">
      {commands.slice(0, 8).map((c) => {
        const w = workloads.find((x) => x.id === c.workloadId);
        const live = !isTerminal(c.status) && c.status !== "awaiting_confirm";
        const data = c.status === "succeeded" ? commandData(c) : {};
        const hasResult = Object.keys(data).length > 0;
        return (
          <div key={c.id}>
            <div className="flex items-center gap-3 py-2 text-[12.5px]">
              <button
                type="button"
                disabled={!hasResult}
                onClick={() => setOpen((o) => (o === c.id ? null : c.id))}
                aria-expanded={hasResult ? open === c.id : undefined}
                className="flex w-[150px] shrink-0 items-center gap-1 text-left font-medium text-fg disabled:cursor-default"
              >
                <ChevronRight className={cn("size-3.5 shrink-0 text-fg-4 transition-transform", !hasResult && "invisible", open === c.id && "rotate-90")} />
                {actionLabel(c.action)}
              </button>
              <span className="min-w-0 flex-1 truncate text-fg-3">
                {w?.name ?? (c.workloadId ? "Server" : "Node")}
                {c.error && <span className="text-bad"> · {c.error}</span>}
              </span>
              <span className="shrink-0 text-[11.5px] text-fg-4 tabular">{c.created ? ago(c.created, now) : ""}</span>
              <Chip tone={CMD_TONE(c.status)} className="h-5" icon={live ? <Spinner className="size-3" /> : undefined}>
                {CMD_LABEL[c.status] ?? cap(c.status)}
              </Chip>
              {c.status === "awaiting_confirm" && caps.confirm && c.confirmToken && (
                <Button size="xs" variant="primary" icon={<Check className="size-3" />} onClick={() => void confirmCommand(node, c)}>
                  Confirm
                </Button>
              )}
            </div>
            {open === c.id && hasResult && (
              <pre className="mb-2 max-h-[240px] overflow-auto rounded-lg border border-line bg-black px-3 py-2 font-mono text-[11.5px] leading-[1.5] text-fg-2">{JSON.stringify(data, null, 2).slice(0, 6000)}</pre>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ detail */

/** What you can do to a node: its menu button and its right-click menu. */
function useNodeMenu(node: AgentNode, caps: NodeCaps, ask: ReturnType<typeof useConfirm>[1]): MenuItem[] {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === node.guildId));
  const nodeMenu: MenuItem[] = [];
  if (caps.control && node.status === "online")
    nodeMenu.push(
      { label: "Check node status", icon: <Activity className="size-4" />, onSelect: () => void runCommand(node, { action: "node.status" }) },
      { label: "Read node metrics", icon: <Cpu className="size-4" />, onSelect: () => void runCommand(node, { action: "node.metrics" }) },
      { label: "List every server on it", icon: <List className="size-4" />, onSelect: () => void runCommand(node, { action: "server.list" }) },
      "sep",
    );
  if (caps.manage && node.guildId)
    nodeMenu.push({
      label: `Detach from ${guild?.name ?? "the guild"}`,
      icon: <Unlink className="size-4" />,
      onSelect: async () => {
        if (await ask({ title: `Detach ${node.name} from ${guild?.name ?? "the guild"}?`, body: "Its guild servers stop running through it. The node itself keeps working for its owner.", confirm: "Detach", danger: true })) void detachNode(node);
      },
    });
  if (caps.manage && node.status !== "revoked")
    nodeMenu.push({
      label: "Remove node…",
      icon: <Trash className="size-4" />,
      danger: true,
      onSelect: async () => {
        if (await ask({ title: `Remove ${node.name}?`, body: <>It leaves your list and is signed out at once. Its servers and files stay on that machine. To bring it back, pair it again with <code className="font-mono">cf-agent login</code>.</>, confirm: "Remove node", danger: true }))
          void revokeNode(node);
      },
    });
  if (nodeMenu.at(-1) === "sep") nodeMenu.pop();
  return nodeMenu;
}

function NodeDetail({ node, ctx }: { node: AgentNode; ctx: AgentCtx }) {
  const caps = useMemo(() => nodeCaps(node, ctx), [node, ctx]);
  const workloads = useAgents((s) => s.workloads[node.id] ?? EMPTY_W);
  const bindings = useAgents((s) => s.bindings[node.id] ?? EMPTY_B);
  const servers = useServers((s) => s.servers);
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === node.guildId));
  const [confirmNode, ask] = useConfirm();
  const now = useNow(15_000);
  const update = updateLine(node.update);

  useEffect(() => {
    const current = useAgents.getState().nodes.find((n) => n.id === node.id);
    if (current) void loadNodeDetail(current);
    if (!native || !caps.view) return;
    const t = window.setInterval(
      skipWhileBusy(() =>
        Promise.allSettled([loadTelemetry(node.id), loadWorkloads(node.id), caps.control ? loadCommands(node.id) : null]),
      ),
      15_000,
    );
    return () => window.clearInterval(t);
  }, [node.id, caps.view, caps.control]);

  const boundIds = new Set(bindings.map((b) => b.guildServerId ?? b.personalServerId));
  const bindable = servers.filter((s) => {
    const raw = s.id.includes(":") ? s.id.slice(s.id.indexOf(":") + 1) : s.id;
    if (boundIds.has(raw)) return false;
    if (caps.bindGuild && s.scope === "guild" && s.guildId === node.guildId) return true;
    return caps.bindPersonal && s.scope === "personal";
  });
  const bindItems: MenuItem[] = bindable.map((s) => {
    const raw = s.id.includes(":") ? s.id.slice(s.id.indexOf(":") + 1) : s.id;
    return { label: s.name, hint: s.address, onSelect: () => void bindServer(node, { kind: s.scope === "guild" ? "guild" : "personal", serverId: raw, guildId: s.guildId }, true, s.name) };
  });

  const nodeMenu = useNodeMenu(node, caps, ask);

  return (
    <Card className="min-w-0 p-5">
      {confirmNode}
      <div className="flex items-start gap-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-ink-2 text-fg-2">
          <Cpu className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-[17px] font-semibold tracking-tight">{node.name}</h2>
            <Chip tone={NODE_TONE[node.status] ?? "neutral"} icon={<Dot tone={NODE_TONE[node.status] ?? "neutral"} pulse={node.status === "online"} />}>
              {NODE_LABEL[node.status] ?? cap(node.status)}
            </Chip>
            {guild && <Chip>{guild.tag}</Chip>}
            {caps.owner && <Chip tone="accent">Yours</Chip>}
          </div>
          <div className="mt-1 text-[12px] text-fg-3">
            {[node.platform && cap(node.platform), node.arch, node.version && `cf-agent ${node.version}`, node.lastSeen && `seen ${ago(node.lastSeen, now)}`].filter(Boolean).join(" · ")}
          </div>
          {update && <div className={cn("mt-1 text-[12px]", update.tone === "bad" ? "text-bad" : update.tone === "warn" ? "text-warn" : "text-fg-3")}>{update.text}</div>}
        </div>
        {node.status !== "revoked" && (
          <Button variant="primary" icon={<Monitor className="size-4" />} onClick={() => openController(node)}>
            Open controller
          </Button>
        )}
        {nodeMenu.length > 0 && (
          <Menu
            items={nodeMenu}
            width={240}
            trigger={({ toggle }) => (
              <IconButton label="Node actions" onClick={toggle}>
                <MoreHorizontal className="size-4" />
              </IconButton>
            )}
          />
        )}
      </div>

      {caps.view ? (
        <>
          <div className="mt-5">
            <TelemetryTiles node={node} />
          </div>
          <div className="mb-2 mt-6 flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-fg">Servers on this node</h3>
            {bindItems.length > 0 && (
              <Menu
                items={bindItems}
                width={280}
                trigger={({ toggle }) => (
                  <Button size="sm" variant="outline" icon={<Link2 className="size-3.5" />} onClick={toggle}>
                    Bind a server
                  </Button>
                )}
              />
            )}
          </div>
          <div className="space-y-2">
            {workloads.length ? (
              workloads.map((w) => <WorkloadRow key={w.id} node={node} w={w} caps={caps} ctx={ctx} binding={bindings.find((b) => b.workloadId === w.id)} ask={ask} />)
            ) : (
              <div className="rounded-xl border border-dashed border-line px-4 py-4 text-[12.5px] text-fg-3">
                {caps.bindGuild || caps.bindPersonal ? "Nothing runs here yet. Bind one of your servers to manage it from the launcher." : "This node doesn't run any servers yet."}
              </div>
            )}
          </div>
          {caps.control && (
            <>
              <h3 className="mb-1 mt-6 text-[13px] font-semibold text-fg">Recent commands</h3>
              <CommandList node={node} caps={caps} />
            </>
          )}
        </>
      ) : (
        <div className="mt-5 rounded-xl border border-dashed border-line px-4 py-4 text-[12.5px] text-fg-3">You can see this node is there, but its details need the agent.view permission in its guild.</div>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------------- page */

const openController = (node: AgentNode) => go({ to: "servers", tab: "agent", node: node.id });

function NodeCard({ node, active, onClick, ctx }: { node: AgentNode; active: boolean; onClick: () => void; ctx: AgentCtx }) {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === node.guildId));
  const count = useAgents((s) => (s.workloads[node.id] ?? EMPTY_W).length);
  const now = useNow(30_000);
  const owner = node.ownerId === ctx.me;
  const caps = useMemo(() => nodeCaps(node, ctx), [node, ctx]);
  const [confirmNode, ask] = useConfirm();
  const actions = useNodeMenu(node, caps, ask);
  const menu: MenuItem[] = node.status === "revoked" ? actions : [{ label: "Open controller", icon: <Monitor className="size-4" />, onSelect: () => openController(node) }, ...(actions.length ? (["sep"] as const) : []), ...actions];
  return (
    <ContextMenu items={menu} width={240} className="relative">
      {confirmNode}
      <button
        type="button"
        onClick={onClick}
        className={cn("flex w-full items-center gap-3 rounded-xl border py-2.5 pl-3 pr-11 text-left transition-colors", active ? "border-line-2 bg-ink-2" : "border-line bg-ink-1 hover:border-line-2")}
      >
        <span className="relative grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-ink-2 text-fg-3">
          <Cpu className="size-4" />
          <span className="absolute -bottom-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full bg-ink-1">
            <Dot tone={NODE_TONE[node.status] ?? "neutral"} />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-fg">{node.name}</span>
            {guild && <span className="shrink-0 rounded border border-line px-1 text-[10px] font-semibold text-fg-3">{guild.tag}</span>}
          </span>
          <span className="block truncate text-[11.5px] text-fg-3">
            {node.status === "online" ? `${count ? `${count} server${count === 1 ? "" : "s"} · ` : ""}online` : node.lastSeen ? `${NODE_LABEL[node.status] ?? node.status} · seen ${ago(node.lastSeen, now)}` : (NODE_LABEL[node.status] ?? node.status)}
            {!owner && " · shared"}
          </span>
        </span>
      </button>
      {node.status !== "revoked" && (
        <div className="absolute right-2 top-1/2 -translate-y-1/2">
          <IconButton label="Open controller" size="sm" onClick={() => openController(node)}>
            <Monitor className="size-3.5" />
          </IconButton>
        </div>
      )}
    </ContextMenu>
  );
}

export function NodesPanel() {
  const all = useAgents((s) => s.nodes);
  // A removed node is signed out for good; pairing again makes a new one.
  const nodes = useMemo(() => all.filter((n) => n.status !== "revoked"), [all]);
  const loaded = useAgents((s) => s.loaded);
  const loading = useAgents((s) => s.loading);
  const error = useAgents((s) => s.error);
  const guildKey = useGuilds((s) => s.guilds.map((g) => g.id).join(","));
  const ctx = useAgentCtx();
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"approve" | "pair" | null>(null);
  const node = nodes.find((n) => n.id === selected) ?? nodes[0];

  useEffect(() => {
    if (native && ctx.me) void loadNodes();
  }, [guildKey, ctx.me]);

  const editorGuilds = useGuilds((s) => s.guilds);
  const pairGuilds = useMemo(() => editorGuilds.filter((g) => guildAgentEditor(ctx, g.id)), [editorGuilds, ctx]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[640px]">
          <h2 className="text-[15px] font-semibold tracking-tight">CultAgent nodes</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-3">
            A node is a PC or VPS running <code className="font-mono text-fg-2">cf-agent</code>. It hosts your servers, reports how they're doing and takes start, stop and restart from here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {native && (
            <IconButton label="Refresh" onClick={() => void loadNodes()} disabled={loading}>
              {loading ? <Spinner className="size-4" /> : <RefreshCw className="size-4" />}
            </IconButton>
          )}
          <Button variant="outline" icon={<ShieldCheck className="size-4" />} onClick={() => setDialog("approve")}>
            Approve a login
          </Button>
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setDialog("pair")}>
            Pair a node
          </Button>
        </div>
      </div>

      <ThisPcCard />

      {error && <div className="rounded-xl border border-bad/25 bg-bad/5 px-4 py-3 text-[12.5px] text-bad">{error}</div>}

      {!nodes.length ? (
        <Card>
          <Empty
            icon={<Cpu className="size-5" />}
            title={loading || !loaded ? "Looking for your nodes…" : "No nodes yet"}
            body={
              <>
                Install cf-agent on the machine that should host your servers, run <code className="font-mono text-fg-2">cf-agent login</code> and approve the code here, or pair it with a one-time code.
              </>
            }
            action={
              <Button variant="primary" icon={<ShieldCheck className="size-4" />} onClick={() => setDialog("approve")}>
                Approve a login
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="space-y-2">
            <AnimatePresence initial={false}>
              {nodes.map((n) => (
                <motion.div key={n.id} layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <NodeCard node={n} active={n.id === node?.id} onClick={() => setSelected(n.id)} ctx={ctx} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          {node && <NodeDetail key={node.id} node={node} ctx={ctx} />}
        </div>
      )}

      <ApproveLoginModal open={dialog === "approve"} onClose={() => setDialog(null)} guilds={pairGuilds} />
      <PairNodeModal open={dialog === "pair"} onClose={() => setDialog(null)} guilds={pairGuilds} />
    </div>
  );
}

