/**
 * LAN lobby, BGMI/COD style: you on a lit pedestal in the middle, launchers
 * on your network in the slots beside you. Each slot says whether they can be
 * reached (and what to try if not), their latency, what they play, and offers
 * Join when they host a world.
 */
import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Eye, EyeOff, Gamepad2, Hourglass, Info, Minus, Plus, Radio, Users } from "lucide-react";
import type { LobbyPeer, LobbyProfile, PeerState } from "@/backend/lobby";
import { Button, Spinner } from "@/components/ui/Button";
import { PingBars } from "@/components/ui/Charts";
import { Chip, Dot, Switch } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Loader } from "@/data/types";
import { cn } from "@/lib/cn";
import { LOADER_LABEL, plural } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { buildFor, joinPeer, MAX_PLAYERS, MIN_PLAYERS, seatPeers, useLobby } from "@/stores/lobby";
import { go } from "@/stores/nav";
import { FaceTile } from "./FaceTile";
import { PEER_STATE } from "./peerState";

const SLOTS_PER_SIDE = 3;
const loaderLabel = (l: string) => LOADER_LABEL[l.toLowerCase() as Loader] ?? l;
const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.25, ease: "easeOut" } } as const;

function seen(ms: number, now: number): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)} min ago`;
}

export function StatePill({ state, className }: { state: PeerState; className?: string }) {
  const m = PEER_STATE[state];
  return (
    <Tooltip
      side="top"
      label={
        <span className="block max-w-[260px] whitespace-normal py-0.5 leading-snug">
          <span className="block">{m.what}</span>
          {m.tip && <span className="mt-1 block text-fg-2">Try: {m.tip}</span>}
        </span>
      }
      className={className}
    >
      <Chip tone={m.tone} icon={<Dot tone={m.tone} />}>
        {m.label}
      </Chip>
    </Tooltip>
  );
}

function Activity({ p }: { p: Pick<LobbyPeer, "status" | "playing" | "hosting"> }) {
  if (p.hosting)
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <Radio className="size-3 shrink-0 text-accent" />
        <span className="truncate">Hosting {p.hosting.world}</span>
      </span>
    );
  if (p.playing)
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <Gamepad2 className="size-3 shrink-0" />
        <span className="truncate">Playing {p.playing.build}</span>
      </span>
    );
  return <span className="truncate text-fg-3">In the launcher</span>;
}

function JoinCard({ peer }: { peer: LobbyPeer }) {
  const builds = useApp((s) => s.builds);
  const h = peer.hosting;
  if (!h) return null;
  const fit = buildFor(peer, builds);
  const blocked = peer.state === "unreachable" || peer.state === "quiet";
  return (
    <div className="mt-2 w-full rounded-xl border border-line bg-ink-2/80 p-2">
      <div className="truncate text-[11.5px] font-medium text-fg">{h.world}</div>
      <div className="truncate text-[11px] text-fg-3">
        {h.mc} · {loaderLabel(h.loader)}
      </div>
      <Tooltip
        side="bottom"
        className="mt-2 w-full"
        label={
          blocked
            ? "They can't be reached right now"
            : fit
              ? `Opens ${fit.name} and connects to ${peer.addr}:${h.port}`
              : `Needs a Minecraft ${h.mc} ${loaderLabel(h.loader)} build`
        }
      >
        <Button size="sm" variant={fit ? "primary" : "outline"} className="w-full" disabled={blocked} onClick={() => joinPeer(peer)}>
          {fit ? "Join" : "Join…"}
        </Button>
      </Tooltip>
    </div>
  );
}

function PeerSlot({ peer, depth, now }: { peer: LobbyPeer; depth: number; now: number }) {
  const off = peer.state === "unreachable" || peer.state === "quiet";
  return (
    <motion.div {...fade} className="w-[148px] shrink-0">
      <div className="flex flex-col items-center text-center" style={{ opacity: 1 - depth * 0.08 }}>
        <div className="relative">
          <FaceTile face={peer.face} size={76 - depth * 6} dim={off} className="shadow-[0_18px_40px_-18px_rgb(0_0_0/0.9)]" />
          <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full bg-ink-1">
            <Dot tone={PEER_STATE[peer.state].tone} />
          </span>
        </div>
        <div className="mt-1 h-2 w-20 rounded-[50%] bg-white/[0.05] blur-[1px]" />
        <div className="mt-2 w-full truncate text-[13px] font-semibold text-fg" title={`${peer.name} · ${peer.addr}`}>
          {peer.name}
        </div>
        <StatePill state={peer.state} className="mt-1.5" />
        {!off && (
          <button type="button" onClick={() => go({ to: "space", userId: `lan:${peer.id}` })} className="mt-1 text-[11px] text-fg-3 underline-offset-2 hover:text-fg hover:underline">
            Visit space
          </button>
        )}
        <div className="mt-1.5 flex h-4 items-center gap-1.5 text-[11px] text-fg-3 tabular">
          {off ? (
            <span>Seen {seen(peer.lastSeenMs, now)}</span>
          ) : peer.rttMs !== undefined ? (
            <>
              <PingBars ping={peer.rttMs} />
              {peer.rttMs < 1 ? "<1" : peer.rttMs} ms
            </>
          ) : (
            <span>Measuring…</span>
          )}
        </div>
        <div className="mt-1 flex w-full justify-center text-[11.5px] text-fg-2">
          <Activity p={peer} />
        </div>
        <JoinCard peer={peer} />
      </div>
    </motion.div>
  );
}

function EmptySlot({ depth, searching }: { depth: number; searching: boolean }) {
  const size = 76 - depth * 6;
  return (
    <div className="flex w-[148px] shrink-0 flex-col items-center text-center" style={{ opacity: 0.55 - depth * 0.12 }}>
      <div className="rounded-[10px] border border-dashed border-line-2" style={{ width: size, height: size }} />
      <div className="mt-1 h-2 w-20 rounded-[50%] bg-white/[0.03]" />
      <div className="mt-2 text-[12px] text-fg-4">{searching ? "Open slot" : "Empty"}</div>
    </div>
  );
}

function MeSlot({ me, visible }: { me: LobbyProfile; visible: boolean }) {
  return (
    <div className="relative z-[1] flex w-[200px] shrink-0 flex-col items-center px-2 text-center">
      {/* Light beam and pedestal */}
      <div
        className={cn("pointer-events-none absolute -top-10 bottom-16 left-1/2 w-[180px] -translate-x-1/2 transition-opacity duration-500", visible ? "opacity-100" : "opacity-30")}
        style={{ background: "linear-gradient(to bottom, transparent, color-mix(in oklab, var(--a) 14%, transparent))", clipPath: "polygon(35% 0, 65% 0, 100% 100%, 0 100%)" }}
      />
      <FaceTile face={me.face} size={112} dim={!visible} className="relative shadow-[0_24px_60px_-20px_rgb(0_0_0/0.95)]" />
      <div className="relative mt-1 h-5 w-[170px]">
        <div
          className={cn("absolute inset-0 rounded-[50%] transition-opacity duration-500", visible ? "opacity-100" : "opacity-25")}
          style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--a) 60%, transparent), transparent)" }}
        />
        <div className={cn("absolute inset-x-5 inset-y-1 rounded-[50%] border", visible ? "border-accent/50" : "border-line-2")} />
      </div>
      <div className="mt-2 flex max-w-full items-center gap-1.5">
        <span className="truncate text-[15px] font-semibold text-fg">{me.name || "You"}</span>
        <span className="rounded-md bg-white/[0.08] px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-fg-2">You</span>
      </div>
      <div className="mt-1.5">
        {visible ? (
          <Chip tone="accent" icon={<Eye className="size-3" />}>
            Visible on LAN
          </Chip>
        ) : (
          <Chip icon={<EyeOff className="size-3" />}>Hidden</Chip>
        )}
      </div>
      <div className="mt-1.5 flex max-w-full justify-center text-[11.5px] text-fg-2">
        <Activity p={me} />
      </div>
      {me.hosting && <div className="mt-0.5 text-[11px] text-fg-3 tabular">Port {me.hosting.port} · {me.hosting.mc}</div>}
    </div>
  );
}

function CompactPeer({ peer, now }: { peer: LobbyPeer; now: number }) {
  const off = peer.state === "unreachable" || peer.state === "quiet";
  const builds = useApp((s) => s.builds);
  const fit = peer.hosting ? buildFor(peer, builds) : undefined;
  return (
    <motion.div {...fade} className="flex w-[260px] shrink-0 items-center gap-3 rounded-xl border border-line bg-ink-2/70 p-2.5">
      <FaceTile face={peer.face} size={36} dim={off} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold">{peer.name}</span>
          <span className="text-[11px] text-fg-3 tabular">{off ? seen(peer.lastSeenMs, now) : peer.rttMs !== undefined ? `${peer.rttMs} ms` : ""}</span>
        </div>
        <div className="mt-0.5 flex text-[11px] text-fg-3">
          <Activity p={peer} />
        </div>
      </div>
      {peer.hosting && !off ? (
        <Button size="xs" variant={fit ? "primary" : "outline"} onClick={() => joinPeer(peer)}>
          Join
        </Button>
      ) : (
        <StatePill state={peer.state} />
      )}
    </motion.div>
  );
}

function Floor() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute inset-0" style={{ background: "radial-gradient(55% 45% at 50% 92%, color-mix(in oklab, var(--a) 13%, transparent), transparent 70%)" }} />
      <div
        className="absolute inset-x-0 bottom-0 h-[45%] opacity-40"
        style={{
          backgroundImage: "linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.05) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          transform: "perspective(500px) rotateX(58deg)",
          transformOrigin: "bottom",
          maskImage: "linear-gradient(to top, black, transparent)",
        }}
      />
    </div>
  );
}

/** Lobby size stepper: [-] 8 players [+]. */
function MaxPlayers() {
  const max = useLobby((s) => s.maxPlayers);
  const setMax = useLobby((s) => s.setMaxPlayers);
  const step = "grid size-7 place-items-center rounded-full text-fg-3 transition-colors hover:bg-white/[0.06] hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <Tooltip side="bottom" label="Lobby size, you included. When it's full, more launchers wait in line and move up when a seat frees.">
      <div className="flex items-center gap-0.5 rounded-full border border-line bg-ink-2/80 p-0.5 text-[12.5px]">
        <button type="button" aria-label="Fewer players" className={step} disabled={max <= MIN_PLAYERS} onClick={() => setMax(max - 1)}>
          <Minus className="size-3.5" />
        </button>
        <span className="min-w-[74px] text-center tabular text-fg-2">
          <span className="font-semibold text-fg">{max}</span> players
        </span>
        <button type="button" aria-label="More players" className={step} disabled={max >= MAX_PLAYERS} onClick={() => setMax(max + 1)}>
          <Plus className="size-3.5" />
        </button>
      </div>
    </Tooltip>
  );
}

export function LanLobby({ className, action }: { className?: string; /** Extra control in the header (e.g. a close button). */ action?: ReactNode }) {
  const init = useLobby((s) => s.init);
  useEffect(() => init(), [init]);
  const enabled = useLobby((s) => s.enabled);
  const running = useLobby((s) => s.running);
  const starting = useLobby((s) => s.starting);
  const error = useLobby((s) => s.error);
  const peers = useLobby((s) => s.peers);
  const me = useLobby((s) => s.me);
  const setEnabled = useLobby((s) => s.setEnabled);
  const maxPlayers = useLobby((s) => s.maxPlayers);
  const now = useNow(5000);

  const visible = enabled && running;
  const shown = visible ? peers : [];
  const { seated, waiting } = seatPeers(shown, maxPlayers);
  const seats = maxPlayers - 1;
  const stage = Math.min(seats, SLOTS_PER_SIDE * 2);
  const slotted = seated.slice(0, stage);
  const extra = seated.slice(stage);
  const full = seated.length >= seats;
  // First found stands closest to you: right, left, right, left…
  const right = slotted.filter((_, i) => i % 2 === 0);
  const left = slotted.filter((_, i) => i % 2 === 1);
  // Same number of slots each side keeps you in the middle; empty seats up to the lobby size.
  const side = Math.max(left.length, right.length, Math.ceil(stage / 2));
  const leftSeats = Math.floor(stage / 2);
  const rightSeats = stage - leftSeats;
  const pad = (n: number, seatsHere: number) => Math.max(0, seatsHere - n);
  const ghost = (n: number, seatsHere: number) => Math.max(0, side - n - pad(n, seatsHere));
  const reachable = shown.filter((p) => p.state === "online").length;
  // Same count as the tab badge: launchers whose beacons arrive right now.
  const here = shown.filter((p) => p.state === "online" || p.state === "one-way").length;
  const trouble = shown.filter((p) => p.state === "one-way" || p.state === "unreachable").length;

  return (
    <section className={cn("relative overflow-hidden rounded-[22px] border border-line bg-ink-1", className)}>
      <Floor />
      <div className="relative flex flex-wrap items-start justify-between gap-4 px-6 pt-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-fg-3" />
            <h2 className="text-[15px] font-semibold tracking-tight">LAN lobby</h2>
            {visible && (
              <Chip tone={here ? "ok" : "neutral"} className="ml-1">
                {plural(here, "launcher")} nearby
              </Chip>
            )}
            {visible && (
              <Chip tone={full ? "warn" : "neutral"} className="tabular">
                {seated.length + 1}/{maxPlayers}
                {full ? " · full" : ""}
              </Chip>
            )}
          </div>
          <p className="mt-1 max-w-[560px] text-[12.5px] text-fg-3">
            CultForge launchers on your network. See who you can actually reach before anyone tries to join.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {action}
          <MaxPlayers />
          <label className="flex items-center gap-2.5 text-[12.5px] text-fg-2">
            {starting ? <Spinner className="size-3.5" /> : null}
            Visible on LAN
            <Switch checked={enabled} onChange={(v) => void setEnabled(v)} label="Visible on LAN" />
          </label>
        </div>
      </div>

      {/* Stage */}
      <div className="relative mt-4 overflow-x-auto px-6 pb-6 no-scrollbar">
        <div className="mx-auto flex w-max items-start justify-center gap-3 pt-10">
          <div className="flex flex-row-reverse items-start gap-3">
            <AnimatePresence initial={false}>
              {left.map((p, i) => (
                <PeerSlot key={p.id} peer={p} depth={i} now={now} />
              ))}
            </AnimatePresence>
            {Array.from({ length: pad(left.length, leftSeats) }, (_, i) => (
              <EmptySlot key={`l${i}`} depth={left.length + i} searching={visible} />
            ))}
            {Array.from({ length: ghost(left.length, leftSeats) }, (_, i) => (
              <div key={`lg${i}`} className="w-[148px] shrink-0" aria-hidden />
            ))}
          </div>
          <MeSlot me={me} visible={visible} />
          <div className="flex items-start gap-3">
            <AnimatePresence initial={false}>
              {right.map((p, i) => (
                <PeerSlot key={p.id} peer={p} depth={i} now={now} />
              ))}
            </AnimatePresence>
            {Array.from({ length: pad(right.length, rightSeats) }, (_, i) => (
              <EmptySlot key={`r${i}`} depth={right.length + i} searching={visible} />
            ))}
            {Array.from({ length: ghost(right.length, rightSeats) }, (_, i) => (
              <div key={`rg${i}`} className="w-[148px] shrink-0" aria-hidden />
            ))}
          </div>
        </div>
      </div>

      {/* Off: one clear action and what it shares */}
      <AnimatePresence initial={false}>
        {!enabled && (
          <motion.div {...fade} className="relative mx-6 mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-ink-2/80 px-5 py-4">
            <div className="max-w-[620px] text-[12.5px] leading-relaxed text-fg-2">
              <span className="font-medium text-fg">You're hidden.</span> Going visible shares your name, face, what you're playing and any world you host
              with launchers on this network only.
            </div>
            <Button variant="primary" icon={<Eye className="size-4" />} onClick={() => void setEnabled(true)}>
              Go visible on LAN
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {visible && extra.length > 0 && (
        <div className="relative px-6 pb-5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Also in your lobby · {extra.length}</div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <AnimatePresence initial={false}>
              {extra.map((p) => (
                <CompactPeer key={p.id} peer={p} now={now} />
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      {visible && waiting.length > 0 && (
        <div className="relative px-6 pb-5">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">
            <Hourglass className="size-3" />
            Lobby full · {waiting.length} waiting
            <span className="font-normal normal-case tracking-normal text-fg-4">· they move up when a seat frees, or raise the lobby size</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 opacity-70">
            <AnimatePresence initial={false}>
              {waiting.map((p) => (
                <CompactPeer key={p.id} peer={p} now={now} />
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      {enabled && (
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-6 py-3 text-[11.5px] text-fg-3">
          {error ? (
            <span className="text-bad">{error}</span>
          ) : starting ? (
            <span>Opening the lobby…</span>
          ) : shown.length === 0 ? (
            <span className="flex items-center gap-2">
              <Dot tone="accent" className="animate-breathe" />
              Looking for launchers on your network…
            </span>
          ) : (
            <span className="tabular">
              {reachable} reachable{trouble ? ` · ${trouble} with connection trouble` : ""}
            </span>
          )}
          <span className="flex-1" />
          <Tooltip
            side="top"
            label={
              <span className="block max-w-[300px] whitespace-normal py-0.5 leading-snug">
                Both launchers need the lobby on and the same network (not a guest Wi-Fi). Windows asks once to allow CultForge: pick Private networks. Over Tailscale or
                a VPN broadcasts don't travel; join by address instead.
              </span>
            }
          >
            <span className="flex items-center gap-1.5">
              <Info className="size-3.5" />
              Not seeing someone? · UDP 47657
            </span>
          </Tooltip>
        </div>
      )}
    </section>
  );
}
