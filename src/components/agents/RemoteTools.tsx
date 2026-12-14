/**
 * Cloud controls for a remote node's server, beyond start/stop/restart:
 * server.properties (server.config.read/update) and kick/ban
 * (server.player.kick/ban). Each goes through the command queue
 * (enqueue_command_for_a_node) and waits for the node's answer. The server
 * checks every key and value again (`_agent_remote.py`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Ban, RefreshCw, Search, UserX } from "lucide-react";
import { Button, HoldButton, Spinner } from "@/components/ui/Button";
import { Input, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { asRow } from "@/lib/apiRows";
import { cn } from "@/lib/cn";
import { commandData as resultData, isTerminal, runCommand, useAgents, type AgentCommand, type AgentNode, type AgentWorkload } from "@/stores/agentsLive";
import { toast } from "@/stores/ui";

/** One command from the store, by id (the store's own object, so the selector is stable). */
function useCommand(nodeId: string, id: string | null): AgentCommand | undefined {
  return useAgents((s) => (id ? s.commands[nodeId]?.find((c) => c.id === id) : undefined));
}

function CommandState({ cmd, waiting }: { cmd?: AgentCommand; waiting: string }) {
  if (!cmd) return null;
  if (!isTerminal(cmd.status))
    return (
      <span className="flex items-center gap-2 text-[12px] text-fg-3">
        <Spinner className="size-3.5" /> {cmd.status === "dispatched" ? waiting : "Queued. The node picks it up within a few seconds (up to 15 s when it polls)."}
      </span>
    );
  if (cmd.status === "succeeded") return null;
  return <span className="text-[12px] text-bad">{cmd.error ?? (cmd.status === "expired" ? "The node didn't pick it up in time." : "It didn't go through.")}</span>;
}

const REDACTED = "[redacted]";

export function PropertiesModal({ node, w, name, onClose }: { node: AgentNode; w: AgentWorkload; name: string; onClose: () => void }) {
  const [readId, setReadId] = useState<string | null>(null);
  const [saveId, setSaveId] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const asked = useRef(false);
  const read = useCommand(node.id, readId);
  const save = useCommand(node.id, saveId);
  const props = useMemo(() => {
    const p = asRow(resultData(read).properties);
    return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v ?? "")]));
  }, [read]);
  const keys = Object.keys(props)
    .filter((k) => !q || k.includes(q.toLowerCase()))
    .sort();
  const changed = Object.fromEntries(Object.entries(edits).filter(([k, v]) => props[k] !== v));
  const count = Object.keys(changed).length;

  const load = async () => {
    const c = await runCommand(node, { action: "server.config.read", workloadId: w.id, localServerId: w.localServerId });
    setReadId(c?.id ?? null);
  };
  // Once per open (StrictMode runs effects twice; the server refuses a duplicate in-flight read).
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void load();
  });

  const apply = async () => {
    const c = await runCommand(node, { action: "server.config.update", workloadId: w.id, localServerId: w.localServerId, payload: { values: changed } });
    setSaveId(c?.id ?? null);
  };
  const saved = save?.status === "succeeded";
  const savedAt = saved ? save.id : null;
  // The node wrote the file: read it back so the edits become the values.
  useEffect(() => {
    if (!savedAt) return;
    toast({ title: `Saved ${name}'s properties`, body: String(resultData(save).message ?? "") || "Some changes restart the server to take effect.", tone: "ok" });
    setEdits({});
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedAt]);

  return (
    <Modal open onClose={onClose} label={`${name} properties`} className="max-w-[620px]">
      <ModalHeader title={`${name}: server.properties`} sub={`Read from ${node.name} through CultForge. Only changed keys are sent.`} onClose={onClose} />
      <div className="px-6">
        <div className="flex items-center gap-2">
          <Input icon={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a key" wrapClassName="flex-1" />
          <Button variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={() => void load()} disabled={!!read && !isTerminal(read.status)}>
            Read again
          </Button>
        </div>
        <div className="mt-3 h-[360px] overflow-y-auto rounded-xl border border-line">
          {!read || !isTerminal(read.status) || read.status !== "succeeded" ? (
            <div className="grid h-full place-items-center px-6 text-center">{read ? <CommandState cmd={read} waiting={`${node.name} is reading the file…`} /> : <Spinner className="size-4" />}</div>
          ) : !keys.length ? (
            <div className="grid h-full place-items-center text-[12.5px] text-fg-3">{q ? "No key matches." : "This server has no server.properties yet. Start it once to create one."}</div>
          ) : (
            <div className="divide-y divide-line">
              {keys.map((k) => {
                const v = edits[k] ?? props[k];
                const bool = props[k] === "true" || props[k] === "false";
                return (
                  <label key={k} className={cn("flex items-center gap-3 px-3 py-2", changed[k] !== undefined && "bg-accent/[0.06]")}>
                    <span className="w-[220px] shrink-0 truncate font-mono text-[12px] text-fg-2">{k}</span>
                    {props[k] === REDACTED ? (
                      <span className="text-[12px] text-fg-4">Hidden by CultForge</span>
                    ) : bool ? (
                      <Switch checked={v === "true"} onChange={(on) => setEdits((e) => ({ ...e, [k]: String(on) }))} label={k} />
                    ) : (
                      <input
                        value={v}
                        onChange={(e) => setEdits((x) => ({ ...x, [k]: e.target.value }))}
                        spellCheck={false}
                        className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-ink-2 px-2.5 font-mono text-[12px] text-fg outline-none focus:border-line-2"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 px-6 pb-5 pt-4">
        <div className="min-w-0 text-[12px] text-fg-3">{save && !saved ? <CommandState cmd={save} waiting={`${node.name} is saving…`} /> : count ? `${count} change${count === 1 ? "" : "s"}. Some restart the server.` : "No changes."}</div>
        <div className="flex shrink-0 gap-2">
          {count > 0 && (
            <Button variant="ghost" onClick={() => setEdits({})}>
              Discard
            </Button>
          )}
          <HoldButton variant="primary" disabled={!count || node.status !== "online" || (!!save && !isTerminal(save.status))} onConfirm={() => void apply()}>
            Hold to apply
          </HoldButton>
        </div>
      </div>
    </Modal>
  );
}

const PLAYER = /^[A-Za-z0-9_]{1,16}$/;

export function PlayersModal({ node, w, name, onClose }: { node: AgentNode; w: AgentWorkload; name: string; onClose: () => void }) {
  const [player, setPlayer] = useState("");
  const [reason, setReason] = useState("");
  const [lastId, setLastId] = useState<string | null>(null);
  const last = useCommand(node.id, lastId);
  const ok = PLAYER.test(player.trim());
  const busy = !!last && !isTerminal(last.status);
  const send = async (action: "server.player.kick" | "server.player.ban") => {
    const c = await runCommand(node, { action, workloadId: w.id, localServerId: w.localServerId, payload: { player: player.trim(), ...(reason.trim() ? { reason: reason.trim() } : {}) } });
    setLastId(c?.id ?? null);
  };
  const done = last?.status === "succeeded" ? `${last.action === "server.player.ban" ? "Banned" : "Kicked"} ${String(resultData(last).player ?? "")}.` : null;

  return (
    <Modal open onClose={onClose} label={`Players on ${name}`} className="max-w-[460px]">
      <ModalHeader title={`Kick or ban on ${name}`} sub={`${node.name} runs it in the server console.`} onClose={onClose} />
      <div className="space-y-3 px-6">
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Minecraft name</span>
          <Input value={player} onChange={(e) => setPlayer(e.target.value)} placeholder="Steve" maxLength={16} spellCheck={false} />
          {player && !ok && <div className="mt-1 text-[11.5px] text-bad">Letters, numbers and _ only, up to 16.</div>}
        </div>
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Reason (optional)</span>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} placeholder="Shown to the player" />
        </div>
        <div className="min-h-5 text-[12px]">{done ? <span className="text-ok">{done}</span> : <CommandState cmd={last} waiting={`${node.name} is running it…`} />}</div>
      </div>
      <div className="flex justify-end gap-2 px-6 pb-5 pt-2">
        <Button icon={<UserX className="size-4" />} disabled={!ok || busy || node.status !== "online"} onClick={() => void send("server.player.kick")}>
          Kick
        </Button>
        <HoldButton icon={<Ban className="size-4" />} disabled={!ok || busy || node.status !== "online"} onConfirm={() => void send("server.player.ban")}>
          Hold to ban
        </HoldButton>
      </div>
    </Modal>
  );
}
