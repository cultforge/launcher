import { useEffect, useState } from "react";
import { Activity, Award, Eye, Gauge, Globe, LogIn, LogOut, MessageCircle, Power, Skull, Sparkles, Users } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Chip, Empty, Segmented } from "@/components/ui/kit";
import type { Guild, Server } from "@/data/types";
import { cn } from "@/lib/cn";
import { ago, timeOfDay } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { EVENT_FILTERS, feedKey, isFresh, loadFeed, rawServerId, useActivity, type GameEvent, type LivePlayer, type LiveShare } from "@/stores/guildsActivity";
import { useServers } from "@/stores/servers";

const KIND_ICON = {
  death: <Skull />,
  advancement: <Award />,
  join: <LogIn />,
  leave: <LogOut />,
  chat: <MessageCircle />,
  server: <Power />,
  other: <Sparkles />,
};
const KIND_TONE = {
  death: "bg-bad/12 text-bad",
  advancement: "bg-accent/15 text-accent",
  join: "bg-ok/12 text-ok",
  leave: "bg-white/[0.06] text-fg-3",
  chat: "bg-info/12 text-info",
  server: "bg-white/[0.06] text-fg-2",
  other: "bg-white/[0.06] text-fg-2",
};

const playtime = (sec?: number) => (sec ? (sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m` : `${Math.max(1, Math.round(sec / 60))}m`) : "");

/** One game-log line in plain words. */
export function eventText(e: GameEvent): { who: string; what: string } {
  const who = e.player || "The server";
  switch (e.kind) {
    case "death":
      return { who, what: e.cause ? e.cause.replace(new RegExp(`^${e.player.replace(/[^A-Za-z0-9_]/g, "")}\\s+`, "i"), "") : e.killer ? `was killed by ${e.killer}` : "died" };
    case "advancement":
      return { who, what: e.title ? `made the advancement ${e.title}` : "made an advancement" };
    case "join":
      return { who, what: "joined the game" };
    case "leave":
      return { who, what: e.playtimeSec ? `left after ${playtime(e.playtimeSec)}` : "left the game" };
    case "server":
      return { who: "Server", what: e.type.replace(/^server\./, "").replace(/[._]/g, " ") };
    default:
      return { who, what: e.cause || e.title || e.type.replace(/^player\./, "").replace(/[._]/g, " ") };
  }
}

export function EventLine({ e, server, staff, dense }: { e: GameEvent; server?: string; staff?: boolean; dense?: boolean }) {
  const t = eventText(e);
  return (
    <li className={cn("flex gap-3 rounded-xl px-3", dense ? "py-1.5" : "py-2")}>
      <span className={cn("mt-0.5 grid shrink-0 place-items-center rounded-full [&>svg]:size-3.5", dense ? "size-6" : "size-7", KIND_TONE[e.kind])}>{KIND_ICON[e.kind]}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 truncate text-[13px]">
            <span className="font-semibold">{t.who}</span> <span className="text-fg-2">{t.what}</span>
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-fg-4 tabular" title={new Date(e.at).toLocaleString()}>
            {Date.now() - e.at < 86_400_000 ? timeOfDay(e.at) : ago(e.at)}
          </span>
        </div>
        {(server || (e.kind === "death" && e.killer && !e.cause?.includes(e.killer))) && (
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-fg-4">
            {server && <span>{server}</span>}
            {e.kind === "death" && e.killer && !e.cause?.includes(e.killer) && <span>· {e.killer}</span>}
          </div>
        )}
        {staff && e.line && <div className="selectable mt-1 truncate rounded-md bg-black/50 px-2 py-1 font-mono text-[10.5px] text-fg-3">{e.line}</div>}
      </div>
    </li>
  );
}

/**
 * The guild's game log: deaths, advancements, joins and leaves on its servers,
 * filtered by server and kind, paged back in time. Everyone in the guild sees
 * it; staff also see the console line behind each event.
 */
export function GameLog({ guild, serverId: fixedServer, compact, title = "Game log" }: { guild: Guild; serverId?: string; compact?: boolean; title?: string }) {
  const allServers = useServers((s) => s.servers);
  const servers = allServers.filter((s) => s.guildId === guild.id && s.scope === "guild");
  const [server, setServer] = useState(fixedServer ?? "");
  const [filter, setFilter] = useState("all");
  const key = feedKey(guild.id, server, filter);
  const feed = useActivity((s) => s.feeds[key]);
  useNow(30_000);

  useEffect(() => {
    void loadFeed(guild.id, server, filter);
  }, [guild.id, server, filter]);

  const names = new Map(servers.map((s) => [rawServerId(s.id), s.name]));
  const shown = compact ? (feed?.events ?? []).slice(0, 6) : (feed?.events ?? []);
  const staff = feed?.visibility === "full";
  return (
    <Card className={cn(compact ? "p-2" : "p-3")}>
      <div className={cn("flex flex-wrap items-center gap-2", compact ? "px-3 pb-1 pt-2" : "px-2 pb-2")}>
        <Activity className="size-4 text-fg-3" />
        <span className={cn("font-semibold", compact ? "text-[12px] uppercase tracking-[0.08em] text-fg-3" : "text-[14px]")}>{title}</span>
        {staff && !compact && (
          <Chip tone="info" className="h-5" icon={<Eye className="size-3" />}>
            Staff view
          </Chip>
        )}
        <div className="flex-1" />
        {!compact && !fixedServer && servers.length > 1 && (
          <select
            value={server}
            onChange={(e) => setServer(e.target.value)}
            aria-label="Server"
            className="h-7 rounded-lg border border-line bg-ink-2 px-2 text-[12px] text-fg-2 outline-none focus:border-accent/60"
          >
            <option value="">All servers</option>
            {servers.map((s) => (
              <option key={s.id} value={rawServerId(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {!compact && <Segmented size="sm" value={filter} onChange={setFilter} options={EVENT_FILTERS.map((f) => ({ value: f.id, label: f.label }))} />}
      </div>
      {feed?.error ? (
        <div className="px-3 py-6 text-center text-[12.5px] text-fg-3">{feed.error}</div>
      ) : !feed || (feed.loading && !feed.events.length) ? (
        <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-fg-3">
          <Spinner className="size-3.5" /> Reading the log…
        </div>
      ) : shown.length ? (
        <ol className={cn(!compact && "max-h-[560px] overflow-y-auto")}>
          {shown.map((e) => (
            <EventLine key={e.id} e={e} staff={staff} dense={compact} server={!fixedServer && !server && servers.length > 1 ? names.get(e.serverId ?? "") : undefined} />
          ))}
        </ol>
      ) : compact ? (
        <div className="px-3 py-4 text-[12.5px] text-fg-3">Nothing has happened on the servers yet.</div>
      ) : (
        <Empty icon={<Activity className="size-5" />} title="Nothing in the log yet" body="Deaths, advancements, joins and leaves show up here when a guild server runs CultAgent." />
      )}
      {!compact && feed?.more && (
        <div className="flex justify-center pt-2">
          <Button size="sm" variant="ghost" loading={feed.loading} onClick={() => void loadFeed(guild.id, server, filter, true)}>
            Load older
          </Button>
        </div>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------- live share */

export function stateLabel(l: LiveShare): string {
  const s = l.state.toLowerCase();
  if (l.status === "starting") return "Starting";
  if (l.status === "offline") return /crash/.test(s) ? "Crashed" : "Stopped";
  return "Running";
}

function TpsMeter({ tps }: { tps: number }) {
  const tone = tps >= 18 ? "text-ok" : tps >= 14 ? "text-warn" : "text-bad";
  return (
    <span className={cn("flex items-center gap-1.5 tabular", tone)} title="Ticks per second (20 is perfect)">
      <Gauge className="size-3.5" /> {tps.toFixed(1)} TPS
    </span>
  );
}

/** Live line for a server card: state, TPS, players, world. */
export function LiveSummary({ server, className }: { server: Server; className?: string }) {
  const live = useActivity((s) => s.live[rawServerId(server.id)]);
  const now = useNow(15_000);
  if (!isFresh(live, now)) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-fg-3", className)}>
      <span className={cn("flex items-center gap-1.5 font-medium", live.status === "online" ? "text-ok" : live.status === "starting" ? "text-warn" : "text-fg-3")}>
        <span className={cn("size-1.5 rounded-full", live.status === "online" ? "bg-ok" : live.status === "starting" ? "bg-warn" : "bg-fg-4")} /> {stateLabel(live)}
      </span>
      {live.tps !== undefined && live.status === "online" && <TpsMeter tps={live.tps} />}
      <span className="flex items-center gap-1.5 tabular">
        <Users className="size-3.5" /> {live.count}
        {live.max ? ` / ${live.max}` : ""}
      </span>
      {live.world && (
        <span className="flex items-center gap-1.5">
          <Globe className="size-3.5" /> {live.world}
        </span>
      )}
      {live.version && <span>Minecraft {live.version}</span>}
      <span className="text-fg-4">updated {ago(live.at, now)}</span>
    </div>
  );
}

/** Who's on the server right now (from the live share). Staff also see where. Click a player for everything the server reports. */
export function Roster({ server, onPick }: { server: Server; onPick?: (p: LivePlayer) => void }) {
  const live = useActivity((s) => s.live[rawServerId(server.id)]);
  if (!isFresh(live) || !live.players.length) return null;
  const full = live.visibility === "full";
  return (
    <div className="flex flex-wrap gap-1.5">
      {live.players.map((p) => (
        <button
          type="button"
          key={p.uuid ?? p.name}
          onClick={() => onPick?.(p)}
          disabled={!onPick}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-white/[0.03] pl-1 pr-2.5 text-[12px] text-fg-2 enabled:hover:border-white/25 enabled:hover:text-fg"
          title={[p.gamemode, p.dimension, p.ping !== undefined ? `${p.ping} ms` : "", full && p.pos ? `${Math.round(p.pos.x)}, ${Math.round(p.pos.y)}, ${Math.round(p.pos.z)}` : ""].filter(Boolean).join(" · ")}
        >
          <img src={`https://mc-heads.net/avatar/${encodeURIComponent(p.uuid || p.name)}/20`} alt="" draggable={false} onError={(e) => (e.currentTarget.style.visibility = "hidden")} className="size-5 rounded-full bg-ink-3 [image-rendering:pixelated]" />
          {p.name}
          {p.dimension && p.dimension !== "overworld" && <span className="text-[10.5px] text-fg-4">{p.dimension.replace(/^the_/, "").replace(/_/g, " ")}</span>}
        </button>
      ))}
    </div>
  );
}
