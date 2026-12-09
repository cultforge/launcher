/**
 * Servers page widgets: a featured server with its guild's next event
 * (countdown), the busiest servers, and the ones you played on lately.
 * A right-hand rail on wide windows, a row under the list otherwise.
 */
import { useMemo } from "react";
import { CalendarClock, Check, History, Play, Star, TrendingUp } from "lucide-react";
import { Widget } from "@/components/home/Widgets";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton } from "@/components/ui/Button";
import { PingBars } from "@/components/ui/Charts";
import { Chip, Glyph } from "@/components/ui/kit";
import type { GuildPost, Server } from "@/data/types";
import { playServer } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, countdown } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { useSession } from "@/stores/session";

const H = 3_600_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** Best server of a guild to feature: online first, then favourites, then busiest. */
function pickServer(servers: Server[], guildId: string): Server | undefined {
  return servers
    .filter((s) => s.guildId === guildId)
    .sort((a, b) => Number(b.status !== "offline") - Number(a.status !== "offline") || Number(b.favorite) - Number(a.favorite) || b.players - a.players)[0];
}

function CountBox({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex-1 rounded-xl border border-line bg-ink-2 px-2 py-2 text-center">
      <div className="text-[20px] font-semibold leading-none tracking-tight tabular">{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-[0.08em] text-fg-4">{label}</div>
    </div>
  );
}

/** A guild server with an upcoming event: countdown in boxes, Play and RSVP. */
export function FeaturedServerWidget({ className }: { className?: string }) {
  const servers = useServers((s) => s.servers);
  const posts = useGuilds((s) => s.posts);
  const guilds = useGuilds((s) => s.guilds);
  const rsvp = useGuilds((s) => s.rsvp);
  const now = useNow(1000);

  let pick: { server: Server; event?: GuildPost } | undefined;
  const events = posts.filter((p) => p.kind === "event" && p.startsAt && p.startsAt > now - 2 * H).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0));
  for (const e of events) {
    const server = pickServer(servers, e.guildId);
    if (server) {
      pick = { server, event: e };
      break;
    }
  }
  if (!pick) {
    const server = [...servers].filter((s) => s.status !== "offline").sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.players - a.players)[0];
    if (server) pick = { server };
  }
  if (!pick) return null;

  const { server, event } = pick;
  const guild = guilds.find((g) => g.id === server.guildId);
  const left = event?.startsAt ? event.startsAt - now : 0;
  const c = countdown(event?.startsAt ?? now, now);
  const totalHours = c.days * 24 + c.hours;

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-ink-1", className)}>
      <Cover hues={[server.hue, guild?.hues[1] ?? (server.hue + 60) % 360]} seed={server.id} className="h-[92px]" markClassName="h-[110%] right-[4%]">
        <div className="flex h-full items-end gap-3 p-4">
          <Glyph name={server.name} hue={server.hue} size={40} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold">{server.name}</span>
              {guild && <Chip className="h-5">{guild.tag}</Chip>}
            </div>
            <div className="truncate text-[11.5px] text-fg-2">
              {server.status === "offline" ? "Offline" : `${server.players.toLocaleString()} / ${server.max} playing`} · {server.region}
            </div>
          </div>
        </div>
      </Cover>
      <div className="p-4">
        {event ? (
          <>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">{left > 0 ? "Next event" : "Happening now"}</span>
              {event.tag && <Chip tone="accent" className="h-5">{event.tag}</Chip>}
            </div>
            <button
              type="button"
              onClick={() => {
                useGuilds.getState().setActive(event.guildId);
                go({ to: "guilds", tab: "events", guildId: event.guildId });
              }}
              className="mt-1 block max-w-full truncate text-left text-[14px] font-semibold hover:underline"
            >
              {event.title}
            </button>
            {left > 0 ? (
              <div className="mt-3 flex gap-2" role="timer" aria-label={`Starts in ${totalHours} hours ${c.minutes} minutes`}>
                <CountBox value={pad(totalHours)} label="Hrs" />
                <CountBox value={pad(c.minutes)} label="Mins" />
                <CountBox value={pad(c.seconds)} label="Secs" />
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2.5 text-[12.5px] text-accent">Started {ago(event.startsAt, now).toLowerCase()}. Jump in.</div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" variant="primary" className="flex-1" icon={<Play className="size-3.5 fill-current" />} disabled={server.status === "offline"} onClick={() => playServer(server)}>
                Play
              </Button>
              <Button size="sm" variant={event.rsvp ? "secondary" : "outline"} className="flex-1" icon={event.rsvp ? <Check className="size-3.5 text-ok" /> : <CalendarClock className="size-3.5" />} onClick={() => rsvp(event.id)}>
                {event.rsvp ? "Going" : "I'm going"}
              </Button>
            </div>
            {event.going ? <div className="mt-2.5 text-[11px] text-fg-4 tabular">{event.going} going{event.rsvp ? ", you included" : ""}</div> : null}
          </>
        ) : (
          <>
            <div className="text-[12.5px] text-fg-3">{server.motd}</div>
            <div className="mt-1 text-[11px] text-fg-4">No guild events coming up.</div>
            <Button size="sm" variant="primary" className="mt-3 w-full" icon={<Play className="size-3.5 fill-current" />} onClick={() => playServer(server)}>
              Play
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Busiest servers right now, ranked by players, with ping and a star to keep them. */
export function TopServersWidget({ className, limit = 5 }: { className?: string; limit?: number }) {
  const servers = useServers((s) => s.servers);
  const toggleFavorite = useServers((s) => s.toggleFavorite);
  const top = useMemo(() => servers.filter((s) => s.status !== "offline").sort((a, b) => b.players - a.players).slice(0, limit), [servers, limit]);
  const total = servers.reduce((n, s) => n + (s.status === "offline" ? 0 : s.players), 0);

  return (
    <Widget title="Top servers" icon={<TrendingUp className="size-3.5" />} className={className} action={<span className="text-[11.5px] text-fg-4 tabular">{total.toLocaleString()} playing</span>}>
      {top.length ? (
        <div className="-mx-2 space-y-0.5">
          {top.map((s, i) => (
            <div key={s.id} className="group flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
              <span className={cn("w-3 text-center text-[12px] font-semibold tabular", i === 0 ? "text-accent" : "text-fg-4")}>{i + 1}</span>
              <Glyph name={s.name} hue={s.hue} size={30} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">{s.name}</div>
                <div className="truncate text-[11px] text-fg-4 tabular">
                  {s.players.toLocaleString()} / {s.max} · {s.region}
                </div>
              </div>
              <span className="flex w-[52px] items-center justify-end gap-1.5 text-[11px] text-fg-3 tabular">
                <PingBars ping={s.ping} />
                {s.ping}
              </span>
              <IconButton label={s.favorite ? "Unstar" : "Star"} size="sm" onClick={() => toggleFavorite(s.id)}>
                <Star className={cn("size-3.5", s.favorite && "fill-accent text-accent")} />
              </IconButton>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12.5px] text-fg-3">No servers are online right now.</p>
      )}
    </Widget>
  );
}

/**
 * Servers you played on lately: from your sessions (they record the server),
 * then servers whose build you played recently, then your favourites.
 */
export function RecentServersWidget({ className, limit = 4 }: { className?: string; limit?: number }) {
  const servers = useServers((s) => s.servers);
  const sessions = useApp((s) => s.sessions);
  const builds = useApp((s) => s.builds);
  const here = useSession((s) => (s.phase !== "idle" ? s.server : null));
  const now = useNow(60_000);

  const recent = useMemo(() => {
    const joined = new Map<string, number>();
    for (const s of sessions) if (s.server) joined.set(s.server, Math.max(joined.get(s.server) ?? 0, s.startedAt));
    const out: { server: Server; at?: number; how: string }[] = [];
    const used = new Set<string>();
    for (const sv of servers) {
      const at = joined.get(sv.name);
      if (at) {
        out.push({ server: sv, at, how: "Joined" });
        used.add(sv.id);
      }
    }
    for (const sv of servers) {
      if (used.has(sv.id) || !sv.buildId) continue;
      const b = builds.find((x) => x.id === sv.buildId);
      if (b?.lastPlayed) {
        out.push({ server: sv, at: b.lastPlayed, how: `Played ${b.name}` });
        used.add(sv.id);
      }
    }
    out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    for (const sv of servers) if (out.length < limit && sv.favorite && !used.has(sv.id)) out.push({ server: sv, how: "Starred" });
    return out.slice(0, limit);
  }, [servers, sessions, builds, limit]);

  return (
    <Widget title="Recently played" icon={<History className="size-3.5" />} className={className}>
      {recent.length ? (
        <div className="-mx-2 space-y-0.5">
          {recent.map(({ server: s, at, how }) => {
            const isHere = here === s.name;
            return (
              <div key={s.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
                <Glyph name={s.name} hue={s.hue} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-medium">{s.name}</div>
                  <div className="truncate text-[11px] text-fg-4">
                    {how}
                    {at ? ` · ${ago(at, now)}` : ""}
                  </div>
                </div>
                {isHere ? (
                  <Chip tone="ok" className="h-6">
                    You're here
                  </Chip>
                ) : (
                  <Button size="xs" variant={s.status === "offline" ? "ghost" : "secondary"} disabled={s.status === "offline"} icon={<Play className="size-3 fill-current" />} onClick={() => playServer(s)}>
                    {s.status === "offline" ? "Offline" : "Play"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[12.5px] text-fg-3">Servers you join show up here.</p>
      )}
    </Widget>
  );
}
