/**
 * Widgets under the LAN lobby: worlds hosted on your network (a table with
 * Join), launchers you've met, and a network check (lobby, port, who can be
 * reached, a firewall hint).
 */
import { useEffect, type ReactNode } from "react";
import { Eye, Globe, Handshake, Network, ShieldCheck } from "lucide-react";
import { Widget } from "@/components/home/Widgets";
import { Button } from "@/components/ui/Button";
import { PingBars } from "@/components/ui/Charts";
import { Chip, Dot } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Loader } from "@/data/types";
import { cn } from "@/lib/cn";
import { LOADER_LABEL, plural } from "@/lib/format";
import { useAchievements } from "@/stores/achievements";
import { useApp } from "@/stores/app";
import { buildFor, joinPeer, useLobby } from "@/stores/lobby";
import { go } from "@/stores/nav";
import { useSession } from "@/stores/session";
import { FaceTile } from "./FaceTile";
import { PEER_STATE } from "./peerState";

/** The UDP port lan_lobby.rs broadcasts on. */
const LOBBY_PORT = 47657;

const loaderLabel = (l: string) => LOADER_LABEL[l.toLowerCase() as Loader] ?? l;

function useVisible() {
  const init = useLobby((s) => s.init);
  useEffect(() => init(), [init]);
  const enabled = useLobby((s) => s.enabled);
  const running = useLobby((s) => s.running);
  return enabled && running;
}

function GoVisible({ text }: { text: string }) {
  const setEnabled = useLobby((s) => s.setEnabled);
  const starting = useLobby((s) => s.starting);
  return (
    <div className="flex flex-1 flex-col justify-between gap-4">
      <p className="text-[12.5px] leading-relaxed text-fg-3">{text}</p>
      <Button size="sm" variant="secondary" className="w-fit" loading={starting} icon={<Eye className="size-3.5" />} onClick={() => void setEnabled(true)}>
        Turn on the lobby
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ worlds */

/** Every world a launcher on this network hosts, with the build you'd join with. */
export function NetworkWorldsWidget({ className }: { className?: string }) {
  const visible = useVisible();
  const peers = useLobby((s) => s.peers);
  const builds = useApp((s) => s.builds);
  const busy = useSession((s) => s.phase !== "idle");
  const hosts = visible ? peers.filter((p) => p.hosting) : [];
  const cols = "grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_58px_72px] items-center gap-3";

  return (
    <Widget
      title="Worlds on your network"
      icon={<Globe className="size-3.5" />}
      className={className}
      action={visible ? <span className="text-[11.5px] text-fg-4 tabular">{plural(hosts.length, "world")}</span> : undefined}
    >
      {!visible ? (
        <GoVisible text="Worlds other CultForge launchers host on this network show up here, with the build you'd join them with." />
      ) : hosts.length ? (
        <div className="-mx-2">
          <div className={cn(cols, "px-2 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-4")}>
            <span>World</span>
            <span>Host</span>
            <span>Version</span>
            <span>Ping</span>
            <span />
          </div>
          <div className="space-y-0.5">
            {hosts.map((p) => {
              const h = p.hosting!;
              const fit = buildFor(p, builds);
              const blocked = p.state === "unreachable" || p.state === "quiet";
              const off = blocked || p.rttMs === undefined;
              return (
                <div key={p.id} className={cn(cols, "rounded-xl px-2 py-2 hover:bg-white/[0.03]")}>
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium">{h.world}</div>
                    <div className="truncate text-[11px] text-fg-4">{h.build}</div>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <FaceTile face={p.face} size={24} dim={blocked} />
                    <span className="truncate text-[12px] text-fg-2">{p.name}</span>
                  </div>
                  <div className="min-w-0 truncate text-[12px] text-fg-3 tabular">
                    {h.mc} · {loaderLabel(h.loader)}
                  </div>
                  <span className="flex items-center gap-1.5 text-[11px] text-fg-3 tabular">
                    <PingBars ping={p.rttMs ?? 0} offline={off} />
                    {off ? "–" : p.rttMs}
                  </span>
                  <Tooltip
                    side="top"
                    label={blocked ? "They can't be reached right now" : fit ? `Opens ${fit.name} and connects to ${p.addr}:${h.port}` : `Needs a Minecraft ${h.mc} ${loaderLabel(h.loader)} build`}
                  >
                    <Button size="xs" variant={fit ? "primary" : "outline"} className="w-[72px]" disabled={blocked || busy} onClick={() => joinPeer(p)}>
                      {fit ? "Join" : "Join…"}
                    </Button>
                  </Tooltip>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <p className="text-[12.5px] leading-relaxed text-fg-3">Nobody on your network is hosting a world. Host one from a build's Worlds tab and it shows up for everyone here.</p>
          <Button size="sm" variant="secondary" className="w-fit" onClick={() => go({ to: "play" })}>
            Pick a build to host
          </Button>
        </div>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------------- recently met */

const MAX_MET = 8;

/** Launchers you've met in the lobby: faces for the ones around now, a count for the rest. */
export function RecentlyMetWidget({ className }: { className?: string }) {
  const visible = useVisible();
  const met = useAchievements((s) => s.lanPeers);
  const peers = useLobby((s) => s.peers);
  const metSet = new Set(met);
  const around = visible ? peers.filter((p) => metSet.has(p.id)).sort((a, b) => b.lastSeenMs - a.lastSeenMs) : [];
  const shown = around.slice(0, MAX_MET);
  const elsewhere = met.length - around.length;

  return (
    <Widget title="Recently met" icon={<Handshake className="size-3.5" />} className={className} action={<span className="text-[11.5px] text-fg-4 tabular">{met.length} met</span>}>
      {shown.length ? (
        <div className="grid grid-cols-4 gap-x-2 gap-y-3">
          {shown.map((p) => {
            const st = PEER_STATE[p.state];
            return (
              <Tooltip key={p.id} side="top" label={`${p.name} · ${st.label}${p.hosting ? ` · hosting ${p.hosting.world}` : p.playing ? ` · playing ${p.playing.build}` : ""}`}>
                <button type="button" onClick={() => go({ to: "space", userId: `lan:${p.id}` })} className="flex w-full min-w-0 flex-col items-center gap-1.5 rounded-xl py-1 hover:bg-white/[0.03]">
                  <span className="relative">
                    <FaceTile face={p.face} size={40} dim={p.state === "unreachable" || p.state === "quiet"} />
                    <span className="absolute -bottom-1 -right-1 grid size-3.5 place-items-center rounded-full bg-ink-1">
                      <Dot tone={st.tone} />
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[11px] text-fg-2">{p.name}</span>
                </button>
              </Tooltip>
            );
          })}
        </div>
      ) : (
        <p className="text-[12.5px] leading-relaxed text-fg-3">
          {met.length ? `None of the ${plural(met.length, "launcher")} you've met are around right now.` : "Launchers you meet in the lobby show up here."}
        </p>
      )}
      {shown.length > 0 && (
        <div className="mt-auto pt-3 text-[11.5px] text-fg-4">
          {around.length > MAX_MET ? `+${around.length - MAX_MET} more around · ` : ""}
          {elsewhere > 0 ? `${plural(elsewhere, "other")} met before, not around now` : "Everyone you've met is here"}
        </div>
      )}
    </Widget>
  );
}

/* ----------------------------------------------------------- network check */

/** Is the lobby on, on which port, who can be reached, and what to try if not. */
export function NetworkCheckWidget({ className }: { className?: string }) {
  const visible = useVisible();
  const enabled = useLobby((s) => s.enabled);
  const starting = useLobby((s) => s.starting);
  const error = useLobby((s) => s.error);
  const peers = useLobby((s) => s.peers);

  const reach = visible ? peers.filter((p) => p.state === "online").length : 0;
  const oneWay = visible ? peers.filter((p) => p.state === "one-way").length : 0;
  const lost = visible ? peers.filter((p) => p.state === "unreachable").length : 0;
  const trouble = oneWay + lost;

  const lobby: { label: string; tone: "ok" | "warn" | "bad" | "neutral" } = error
    ? { label: "Error", tone: "bad" }
    : starting
      ? { label: "Starting…", tone: "warn" }
      : visible
        ? { label: "Visible", tone: "ok" }
        : { label: enabled ? "Not running" : "Off", tone: "neutral" };

  const overall = !visible ? { label: "Off", tone: "neutral" as const } : trouble ? { label: "Needs a look", tone: "warn" as const } : { label: "All clear", tone: "ok" as const };

  const hint = error
    ? error
    : !visible
      ? "The lobby is off, so nothing is sent or heard. Turn it on to find launchers on this network."
      : oneWay
        ? PEER_STATE["one-way"].tip
        : lost
          ? PEER_STATE.unreachable.tip
          : peers.length
            ? "Everyone you can see can hear you too."
            : "Nobody found yet. Others need CultForge open with the lobby on, on the same network.";

  const rows: [string, ReactNode][] = [
    [
      "Lobby",
      <span key="lobby" className="flex items-center gap-1.5">
        <Dot tone={lobby.tone} />
        {lobby.label}
      </span>,
    ],
    ["Port", <span key="port" className="font-mono text-[11.5px]">UDP {LOBBY_PORT}</span>],
    ["Reachable", visible ? `${reach} of ${peers.length}` : "–"],
    ["Trouble", visible ? <span key="trouble" className={cn(trouble && "text-warn")}>{trouble ? `${oneWay ? `${oneWay} can't hear you` : ""}${oneWay && lost ? " · " : ""}${lost ? `${lost} unreachable` : ""}` : "None"}</span> : "–"],
  ];

  return (
    <Widget
      title="Network check"
      icon={<Network className="size-3.5" />}
      className={className}
      action={
        <Chip tone={overall.tone} className="h-5">
          {overall.label}
        </Chip>
      }
    >
      <div className="space-y-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 text-[12px]">
            <span className="text-fg-3">{k}</span>
            <span className="min-w-0 truncate text-right text-fg-2 tabular">{v}</span>
          </div>
        ))}
      </div>
      <div className={cn("mt-4 flex gap-2.5 rounded-xl border p-3 text-[11.5px] leading-relaxed", trouble || error ? "border-warn/20 bg-warn/[0.06] text-fg-2" : "border-line bg-white/[0.02] text-fg-3")}>
        <ShieldCheck className={cn("mt-0.5 size-3.5 shrink-0", trouble || error ? "text-warn" : "text-fg-4")} />
        <span>{hint}</span>
      </div>
    </Widget>
  );
}
