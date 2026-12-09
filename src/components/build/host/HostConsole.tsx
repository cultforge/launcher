import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Copy, CornerDownLeft, Play, RotateCcw, Shield, SlidersHorizontal, Square, UserX } from "lucide-react";
import { Button, HoldButton, IconButton, Spinner } from "@/components/ui/Button";
import { Avatar, Chip, Dot, Progress, Segmented } from "@/components/ui/kit";
import type { HostLevel } from "@/backend/host";
import type { Build, World } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { clock, plural, size } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { isLive, useHost, type HostEntry, type HostLine } from "@/stores/host";
import { launch } from "@/stores/session";

const LEVEL_TONE: Record<HostLevel, string> = { INFO: "text-fg-2", WARN: "text-warn", ERROR: "text-bad", CMD: "text-accent" };
const QUICK = ["time set day", "weather clear", "save-all", "list"];
const EMPTY: HostLine[] = [];

/** "[12:00:01] [Server thread/INFO]: msg" (also Forge's longer prefixes) → time + message. */
function split(text: string): { time: string; msg: string } {
  const m = text.match(/^\[([^\]]+)\] \[[^\]]+\](?: \[[^\]]*\])?: (.*)$/);
  if (!m) return { time: "", msg: text };
  const time = m[1].match(/\d\d:\d\d:\d\d/)?.[0] ?? "";
  return { time, msg: m[2] };
}

const hueOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % 360;

function StateChip({ host }: { host: HostEntry }) {
  switch (host.state) {
    case "preparing":
      return <Chip tone="accent" icon={<Spinner className="size-3" />}>Preparing</Chip>;
    case "starting":
      return <Chip tone="accent" icon={<Spinner className="size-3" />}>Starting</Chip>;
    case "running":
      return <Chip tone="ok" icon={<Dot tone="ok" pulse />}>Running</Chip>;
    case "stopping":
      return <Chip tone="warn" icon={<Spinner className="size-3" />}>Stopping</Chip>;
    case "stopped":
      return <Chip>Stopped</Chip>;
    case "crashed":
      return <Chip tone="bad">Stopped with a problem</Chip>;
  }
}

function Uptime({ since }: { since: number }) {
  const now = useNow(1000);
  return <span className="tabular">{clock(now - since)}</span>;
}

export function HostConsole({ build, world, host, onEdit }: { build: Build; world: World; host: HostEntry; onEdit: () => void }) {
  const logs = useHost((s) => s.logs[build.id] ?? EMPTY);
  const lan = useHost((s) => s.lan);
  const send = useHost((s) => s.send);
  const stop = useHost((s) => s.stop);
  const start = useHost((s) => s.start);
  const saved = useHost((s) => s.saved[build.id]);
  const refreshLan = useHost((s) => s.refreshLan);

  const [filter, setFilter] = useState<"all" | "warn">("all");
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [hIdx, setHIdx] = useState(-1);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stick = useRef(true);

  const live = isLive(host.state);
  const running = host.state === "running";
  const shown = useMemo(() => (filter === "all" ? logs : logs.filter((l) => l.level === "WARN" || l.level === "ERROR")), [logs, filter]);
  const warnCount = useMemo(() => logs.filter((l) => l.level === "WARN" || l.level === "ERROR").length, [logs]);

  useEffect(() => {
    void refreshLan();
  }, [refreshLan]);

  // Autoscroll the log container itself (never scrollIntoView: it would move the modal/page).
  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [shown]);

  const submit = () => {
    const cmd = input.trim();
    if (!cmd) return;
    send(build.id, cmd);
    setHistory((h) => [...h.filter((x) => x !== cmd), cmd].slice(-50));
    setHIdx(-1);
    setInput("");
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "ArrowUp" && history.length) {
      e.preventDefault();
      const i = hIdx < 0 ? history.length - 1 : Math.max(0, hIdx - 1);
      setHIdx(i);
      setInput(history[i]);
    } else if (e.key === "ArrowDown" && hIdx >= 0) {
      e.preventDefault();
      const i = hIdx + 1;
      if (i >= history.length) {
        setHIdx(-1);
        setInput("");
      } else {
        setHIdx(i);
        setInput(history[i]);
      }
    }
  };

  const prefill = (text: string) => {
    setInput(text);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };

  const addr = (ip: string) => (host.port === 25565 ? ip : `${ip}:${host.port}`);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-6 pb-3 pt-1 text-[12px] text-fg-3">
        <StateChip host={host} />
        {running && (
          <span>
            Up <Uptime since={host.startedMs} />
          </span>
        )}
        {running && <span>· {plural(host.players.length, "player")}</span>}
        <span>· port {host.port}</span>
        <span>· {host.gui ? "Server window on" : "Headless"}</span>
      </div>

      {host.state === "preparing" && host.progress && (
        <div className="mx-6 mb-3 rounded-xl border border-line bg-ink-2 px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[12px]">
            <span className="text-fg-2">{host.progress.label}</span>
            {host.progress.total > 0 && (
              <span className="text-fg-3 tabular">
                {size(host.progress.done / 1_048_576)} of {size(host.progress.total / 1_048_576)}
              </span>
            )}
          </div>
          <Progress value={host.progress.total > 0 ? host.progress.done / host.progress.total : 0} indeterminate={host.progress.total <= 0} />
        </div>
      )}

      {host.state === "crashed" && host.message && (
        <div className="selectable mx-6 mb-3 whitespace-pre-wrap rounded-xl border border-bad/25 bg-bad/10 px-3 py-2 text-[12.5px] text-bad">{host.message}</div>
      )}

      <div className="grid grid-cols-12 gap-4 px-6 pb-5">
        {/* console */}
        <div className="col-span-12 flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-ink-2/60 md:col-span-8">
          <div className="flex items-center justify-between gap-2 border-b border-line px-2 py-1.5">
            <Segmented
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Console" },
                { value: "warn", label: "Problems", count: warnCount },
              ]}
            />
            <IconButton label="Copy log" size="sm" onClick={() => copy(logs.map((l) => l.text).join("\n"), "Server log copied")}>
              <Copy className="size-3.5" />
            </IconButton>
          </div>
          <div
            ref={logRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
            }}
            className="selectable h-[300px] overflow-y-auto px-3 py-2 font-mono text-[11.5px] leading-[1.65]"
          >
            {shown.length ? (
              shown.map((l) => {
                const { time, msg } = split(l.text);
                return (
                  <div key={l.id} className="flex gap-2.5">
                    <span className="w-14 shrink-0 text-fg-4 tabular">{time}</span>
                    <span className={cn("min-w-0 whitespace-pre-wrap break-words", LEVEL_TONE[l.level])}>{msg}</span>
                  </div>
                );
              })
            ) : (
              <div className="py-10 text-center text-fg-4">{live ? "Waiting for the server…" : "No output."}</div>
            )}
          </div>
          <div className="border-t border-line p-2">
            <div className="mb-2 flex flex-wrap gap-1">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={!running}
                  onClick={() => send(build.id, q)}
                  className="h-6 rounded-md border border-line px-2 font-mono text-[11px] text-fg-3 transition-colors hover:border-line-2 hover:text-fg disabled:opacity-40"
                >
                  {q}
                </button>
              ))}
              <button
                type="button"
                disabled={!running}
                onClick={() => prefill("whitelist add ")}
                className="h-6 rounded-md border border-line px-2 font-mono text-[11px] text-fg-3 transition-colors hover:border-line-2 hover:text-fg disabled:opacity-40"
              >
                whitelist add…
              </button>
            </div>
            <label className="flex h-9 items-center gap-2 rounded-[10px] border border-line bg-ink-1 px-3 focus-within:border-accent/60">
              <span className="font-mono text-[12px] text-fg-4">/</span>
              <input
                ref={inputRef}
                value={input}
                disabled={!running}
                onChange={(e) => {
                  setInput(e.target.value);
                  setHIdx(-1);
                }}
                onKeyDown={onKey}
                spellCheck={false}
                placeholder={running ? "Type a command · ↑ for history" : "Commands work while the server runs"}
                className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-fg outline-none placeholder:text-fg-4 disabled:opacity-60"
              />
              <CornerDownLeft className="size-3.5 text-fg-4" />
            </label>
          </div>
        </div>

        {/* join + players */}
        <div className="col-span-12 space-y-4 md:col-span-4">
          <div className="rounded-xl border border-line p-3">
            <div className="mb-2 text-[11.5px] font-medium uppercase tracking-[0.08em] text-fg-3">Join</div>
            <div className="space-y-1">
              {lan.map((a) => (
                <div key={a.ip} className="flex items-center gap-2 rounded-lg bg-ink-2 px-2.5 py-1.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg selectable">{addr(a.ip)}</span>
                  <span className="text-[10.5px] text-fg-3">{a.iface}</span>
                  <IconButton label="Copy address" size="sm" className="size-6" onClick={() => copy(addr(a.ip), "Address copied")}>
                    <Copy className="size-3" />
                  </IconButton>
                </div>
              ))}
              <div className="flex items-center gap-2 rounded-lg bg-ink-2 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg selectable">{addr("localhost")}</span>
                <span className="text-[10.5px] text-fg-3">This PC</span>
                <IconButton label="Copy address" size="sm" className="size-6" onClick={() => copy(addr("localhost"), "Address copied")}>
                  <Copy className="size-3" />
                </IconButton>
              </div>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-fg-3">
              Friends on your network also see it under Multiplayer. Outside it, use Tailscale or forward port {host.port}.
            </p>
            <Button
              size="sm"
              variant={running ? "primary" : "secondary"}
              className="mt-3 w-full"
              disabled={!running}
              icon={<Play className="size-3.5 fill-current" />}
              onClick={() => launch(build.id, `${world.name} (hosted)`, `localhost:${host.port}`)}
            >
              Play on this server
            </Button>
          </div>

          <div className="rounded-xl border border-line p-3">
            <div className="mb-2 text-[11.5px] font-medium uppercase tracking-[0.08em] text-fg-3">Players</div>
            {host.players.length ? (
              <div className="space-y-0.5">
                {host.players.map((p) => (
                  <div key={p} className="group flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-white/[0.03]">
                    <Avatar name={p} hue={hueOf(p)} size={22} square />
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{p}</span>
                    <IconButton label={`Make ${p} an operator`} size="sm" className="size-6 opacity-0 group-hover:opacity-100" onClick={() => send(build.id, `op ${p}`)}>
                      <Shield className="size-3" />
                    </IconButton>
                    <IconButton label={`Kick ${p}`} size="sm" className="size-6 opacity-0 group-hover:opacity-100" onClick={() => send(build.id, `kick ${p}`)}>
                      <UserX className="size-3" />
                    </IconButton>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[12px] text-fg-3">{running ? "Nobody yet." : "—"}</div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-line px-6 py-4">
        <span className="text-[12px] text-fg-3">{live ? "Closing this window keeps the server running." : "The world is saved. You can play it in singleplayer again."}</span>
        {live ? (
          <HoldButton icon={<Square className="size-3.5 fill-current" />} onConfirm={() => stop(build.id)} disabled={host.state === "stopping"} duration={900}>
            {host.state === "stopping" ? "Stopping…" : "Hold to stop server"}
          </HoldButton>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="ghost" icon={<SlidersHorizontal className="size-3.5" />} onClick={onEdit}>
              Change settings
            </Button>
            <Button variant="primary" icon={<RotateCcw className="size-3.5" />} disabled={!saved} onClick={() => saved && void start(build, world, saved)}>
              Start again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
