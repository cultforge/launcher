/**
 * Friends page widgets: what you're playing (and who's with you), a feed of
 * what friends are up to, people you may know from your guilds, and guild
 * channels with unread messages. A right-hand rail on wide windows.
 */
import { useEffect, useMemo, useReducer } from "react";
import { Activity, Gamepad2, Hash, MessagesSquare, Plus, Sparkles, UserPlus } from "lucide-react";
import { PlayButton } from "@/components/build/BuildBits";
import { Widget } from "@/components/home/Widgets";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Avatar, Chip } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Friend, Presence } from "@/data/types";
import { joinFriend } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, clock } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { unreadIn, useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useSession } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/* ------------------------------------------------------------ now playing */

/** Your session (or your last build) and the friends in the same build. */
export function NowPlayingWidget({ className }: { className?: string }) {
  const phase = useSession((s) => s.phase);
  const buildId = useSession((s) => s.buildId);
  const server = useSession((s) => s.server);
  const startedAt = useSession((s) => s.startedAt);
  const builds = useApp((s) => s.builds);
  const friends = useSocial((s) => s.friends);
  const openThread = useSocial((s) => s.openThread);
  const now = useNow(1000);

  const running = phase !== "idle" ? builds.find((b) => b.id === buildId) : undefined;
  const last = useMemo(() => [...builds].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))[0], [builds]);
  const build = running ?? last;
  const party = build ? friends.filter((f) => f.presence === "playing" && f.activity?.buildName === build.name) : [];

  if (!build) {
    return (
      <Widget title="Now playing" icon={<Gamepad2 className="size-3.5" />} className={className}>
        <p className="text-[12.5px] text-fg-3">Make a build to start playing with friends.</p>
        <Button size="sm" variant="primary" className="mt-4 w-fit" icon={<Plus className="size-3.5" />} onClick={() => useUi.getState().openModal("new-build")}>
          New build
        </Button>
      </Widget>
    );
  }

  const status = running
    ? phase === "running"
      ? `${server ?? "Singleplayer"} · ${clock(now - startedAt)}`
      : phase === "launching"
        ? "Launching…"
        : "Stopping…"
    : `Last played · ${ago(build.lastPlayed, now)}`;

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-ink-1", className)}>
      <Cover hues={build.hues} seed={build.id} className="h-[88px]" markClassName="h-[115%] right-[4%]">
        <div className="flex h-full flex-col justify-between p-4">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-2">{running ? "You're playing" : "Not playing"}</span>
          <button type="button" onClick={() => go({ to: "build", id: build.id })} className="w-fit max-w-[70%] truncate text-left text-[17px] font-semibold tracking-tight hover:underline">
            {build.name}
          </button>
        </div>
      </Cover>
      <div className="p-4">
        <div className="flex items-center gap-2 text-[12px] text-fg-3 tabular">
          {running && <span className="size-1.5 shrink-0 rounded-full bg-ok" />}
          <span className="truncate">{status}</span>
        </div>
        <div className="mt-3 flex min-h-[28px] items-center gap-2.5">
          {party.length ? (
            <>
              <div className="flex items-center">
                {party.slice(0, 5).map((f, i) => (
                  <Tooltip key={f.id} label={`Message ${f.name}`} side="top">
                    <button type="button" onClick={() => openThread(f.id)} className="rounded-full ring-2 ring-ink-1" style={{ marginLeft: i ? -8 : 0 }}>
                      <Avatar name={f.name} hue={f.hue} src={f.avatar} size={28} />
                    </button>
                  </Tooltip>
                ))}
              </div>
              <span className="min-w-0 truncate text-[12px] text-fg-2">
                {party.length === 1 ? `${party[0].name} is` : `${party[0].name} and ${party.length - 1} more are`} on {build.name}
              </span>
            </>
          ) : (
            <span className="text-[12px] text-fg-4">No friends on {build.name} right now</span>
          )}
        </div>
        <PlayButton build={build} size="lg" className="mt-4 w-full min-w-0" />
      </div>
    </div>
  );
}

/* --------------------------------------------------------- friend activity */

// When a friend's status changes while the launcher is open we know when it happened.
const seen = new Map<string, string>();
const changedAt = new Map<string, number>();
/** Every mounted feed re-renders when a change is recorded (the page can hold two). */
const listeners = new Set<() => void>();
const statusKey = (f: Friend) => `${f.presence}|${f.activity?.buildName ?? ""}|${f.activity?.server ?? ""}`;

interface FeedItem {
  f: Friend;
  verb: string;
  what?: string;
  sub?: string;
  at?: number;
}

function feedItem(f: Friend): FeedItem | null {
  const at = changedAt.get(f.id);
  switch (f.presence) {
    case "playing":
      return { f, verb: "started playing", what: f.activity?.buildName, sub: f.activity?.server ? `on ${f.activity.server}` : "Singleplayer", at: f.activity?.since ?? at };
    case "online":
      return { f, verb: at ? "came online" : "is online", at };
    case "away":
      return { f, verb: at ? "went away" : "is away", at };
    default:
      return f.lastSeen || at ? { f, verb: "went offline", at: at ?? f.lastSeen } : null;
  }
}

const VERB_TONE: Record<Presence, string> = { playing: "text-accent", online: "text-ok", away: "text-warn", offline: "text-fg-4" };

/** Who started playing what, came online or left, newest first. */
export function FriendActivityWidget({ className, limit = 6 }: { className?: string; limit?: number }) {
  const friends = useSocial((s) => s.friends);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const now = useNow(30_000);

  useEffect(() => {
    listeners.add(bump);
    return () => void listeners.delete(bump);
  }, []);

  useEffect(() => {
    let changed = false;
    for (const f of friends) {
      const key = statusKey(f);
      const prev = seen.get(f.id);
      if (prev !== undefined && prev !== key) {
        changedAt.set(f.id, Date.now());
        changed = true;
      }
      seen.set(f.id, key);
    }
    if (changed) for (const l of listeners) l();
  }, [friends]);

  const items = friends
    .map(feedItem)
    .filter((x): x is FeedItem => !!x)
    .sort((a, b) => (b.at ?? now) - (a.at ?? now))
    .slice(0, limit);

  return (
    <Widget
      title="Friend activity"
      icon={<Activity className="size-3.5" />}
      className={className}
      action={<span className="text-[11.5px] text-fg-4 tabular">{friends.filter((f) => f.presence !== "offline").length} around</span>}
    >
      {items.length ? (
        <div className="relative -mx-1 space-y-0.5">
          {items.map((it) => (
            <div key={it.f.id} className="group flex items-center gap-3 rounded-xl px-1 py-1.5">
              <Avatar name={it.f.name} hue={it.f.hue} src={it.f.avatar} size={30} presence={it.f.presence} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] text-fg-2">
                  <span className="font-medium text-fg">{it.f.name}</span> <span className={cn(!it.what && VERB_TONE[it.f.presence])}>{it.verb}</span>
                  {it.what && <span className="font-medium text-fg"> {it.what}</span>}
                </div>
                <div className="truncate text-[11px] text-fg-4">
                  {it.sub ? `${it.sub} · ` : ""}
                  {it.at ? ago(it.at, now) : "Now"}
                </div>
              </div>
              {it.f.activity?.serverId && it.f.presence === "playing" && (
                <Button size="xs" variant="secondary" className="opacity-70 group-hover:opacity-100" onClick={() => joinFriend(it.f.id)}>
                  Join
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12.5px] text-fg-3">When friends start playing or come online, it shows up here.</p>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------- people you may know */

/** Guild members you aren't friends with yet, with an Add button. `tiles` lays them out in a row of cards. */
export function PeopleWidget({ className, limit = 4, tiles }: { className?: string; limit?: number; tiles?: boolean }) {
  const members = useGuilds((s) => s.members);
  const guilds = useGuilds((s) => s.guilds);
  const friends = useSocial((s) => s.friends);
  const requests = useSocial((s) => s.requests);
  const me = useSocial((s) => s.me);
  const addFriend = useSocial((s) => s.addFriend);

  const people = useMemo(() => {
    const friendIds = new Set(friends.map((f) => f.id));
    const friendNames = new Set(friends.flatMap((f) => [f.name.toLowerCase(), f.handle.toLowerCase()]));
    const out = new Map<string, { key: string; target: string; name: string; hue: number; avatar?: string; presence: Presence; tags: string[]; role: string; xp: number }>();
    for (const m of members) {
      if (m.me || (m.userId && m.userId === me.id) || m.name === me.name) continue;
      if ((m.userId && friendIds.has(m.userId)) || friendNames.has(m.name.toLowerCase())) continue;
      const key = m.userId ?? m.name.toLowerCase();
      const tag = guilds.find((g) => g.id === m.guildId)?.tag;
      const hit = out.get(key);
      if (hit) {
        if (tag && !hit.tags.includes(tag)) hit.tags.push(tag);
        continue;
      }
      out.set(key, { key, target: m.userId ?? m.name, name: m.name, hue: m.hue, avatar: m.avatar, presence: m.presence, tags: tag ? [tag] : [], role: m.role, xp: m.xp });
    }
    const rank = (p: Presence) => (p === "offline" ? 1 : 0);
    return [...out.values()].sort((a, b) => rank(a.presence) - rank(b.presence) || b.tags.length - a.tags.length || b.xp - a.xp);
  }, [members, guilds, friends, me]);

  const pending = useMemo(() => new Set(requests.filter((r) => r.direction === "out").flatMap((r) => [r.handle.toLowerCase(), r.name.toLowerCase(), r.peerId ?? ""])), [requests]);
  const shown = people.slice(0, limit);

  return (
    <Widget title="People you may know" icon={<Sparkles className="size-3.5" />} className={className} action={people.length > limit ? <span className="text-[11.5px] text-fg-4 tabular">{people.length} in your guilds</span> : undefined}>
      {shown.length && tiles ? (
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${limit}, minmax(0, 1fr))` }}>
          {shown.map((p) => {
            const sent = pending.has(p.name.toLowerCase()) || pending.has(p.key);
            return (
              <div key={p.key} className="flex min-w-0 flex-col items-center rounded-xl border border-line bg-white/[0.02] px-3 pb-3 pt-4 text-center">
                <Avatar name={p.name} hue={p.hue} src={p.avatar} size={44} presence={p.presence === "offline" ? undefined : p.presence} />
                <div className="mt-2.5 w-full truncate text-[13px] font-medium">{p.name}</div>
                <div className="w-full truncate text-[11px] text-fg-4">
                  {p.role} in {p.tags.join(", ")}
                </div>
                {sent ? (
                  <Chip className="mt-3 h-7">Request sent</Chip>
                ) : (
                  <Button size="sm" variant="outline" className="mt-3 w-full" icon={<UserPlus className="size-3.5" />} onClick={() => addFriend(p.target)}>
                    Add friend
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      ) : shown.length ? (
        <div className="space-y-2.5">
          {shown.map((p) => {
            const sent = pending.has(p.name.toLowerCase()) || pending.has(p.key);
            return (
              <div key={p.key} className="flex items-center gap-3">
                <Avatar name={p.name} hue={p.hue} src={p.avatar} size={32} presence={p.presence === "offline" ? undefined : p.presence} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-medium">{p.name}</div>
                  <div className="truncate text-[11px] text-fg-4">
                    {p.role} in {p.tags.join(", ")}
                  </div>
                </div>
                {sent ? (
                  <Chip className="h-6">Sent</Chip>
                ) : (
                  <Button size="xs" variant="outline" icon={<UserPlus className="size-3" />} onClick={() => addFriend(p.target)}>
                    Add
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[12.5px] text-fg-3">{guilds.length ? "You're already friends with everyone in your guilds." : "Join a guild to meet people who play what you play."}</p>
      )}
    </Widget>
  );
}

/* -------------------------------------------------------------- channels */

/** Guild text channels, unread first; opens the channel. */
export function ChannelsWidget({ className, limit = 5 }: { className?: string; limit?: number }) {
  const guilds = useGuilds((s) => s.guilds);
  const chat = useGuilds((s) => s.chat);
  const lastRead = useGuilds((s) => s.lastRead);
  const now = useNow(60_000);

  const rows = useMemo(() => {
    const last = new Map<string, (typeof chat)[number]>();
    for (const m of chat) {
      const k = `${m.guildId}/${m.channel}`;
      const prev = last.get(k);
      if (!prev || m.at > prev.at) last.set(k, m);
    }
    return guilds
      .flatMap((g) => g.channels.map((c) => ({ g, c, unread: unreadIn(chat, lastRead, g.id, c), last: last.get(`${g.id}/${c}`) })))
      .sort((a, b) => b.unread - a.unread || (b.last?.at ?? 0) - (a.last?.at ?? 0));
  }, [guilds, chat, lastRead]);
  const total = rows.reduce((n, r) => n + r.unread, 0);

  const open = (guildId: string, channel: string) => {
    useGuilds.getState().setActive(guildId);
    go({ to: "guilds", tab: "chat", guildId, channel });
  };

  return (
    <Widget title="Guild chat" icon={<MessagesSquare className="size-3.5" />} className={className} action={total ? <span className="text-[11.5px] text-accent tabular">{total} unread</span> : undefined}>
      {rows.length ? (
        <div className="-mx-2 space-y-0.5">
          {rows.slice(0, limit).map(({ g, c, unread, last }) => (
            <button key={`${g.id}/${c}`} type="button" onClick={() => open(g.id, c)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-white/[0.04]">
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] text-white/90" style={{ background: `linear-gradient(140deg, hsl(${g.hues[0]} 70% 45%), hsl(${g.hues[1]} 60% 28%))` }}>
                <Hash className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className={cn("truncate text-[12.5px]", unread ? "font-semibold text-fg" : "text-fg-2")}>{c}</span>
                  <span className="text-[10.5px] text-fg-4">{g.tag}</span>
                </span>
                <span className="block truncate text-[11px] text-fg-4">{last ? `${last.author}: ${last.text}` : (g.topics?.[c] ?? "No messages yet")}</span>
              </span>
              {unread ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[10.5px] font-semibold text-accent-ink tabular">{unread}</span>
              ) : (
                last && <span className="shrink-0 text-[10.5px] text-fg-4">{ago(last.at, now).replace(" ago", "")}</span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <>
          <p className="text-[12.5px] text-fg-3">Guild channels show up here once you join a guild.</p>
          <Button size="sm" variant="secondary" className="mt-4 w-fit" onClick={() => go({ to: "guilds" })}>
            Find a guild
          </Button>
        </>
      )}
    </Widget>
  );
}
