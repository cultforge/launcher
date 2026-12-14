import { useMemo, type ReactNode } from "react";
import { ArrowUpRight, CalendarDays, Clock, Cpu, HardDrive, MemoryStick, RefreshCw, Users } from "lucide-react";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Bars, Ring } from "@/components/ui/Charts";
import { Avatar, AvatarStack, Card, Dot } from "@/components/ui/kit";
import { native } from "@/backend/tauri";
import { joinFriend } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { countdown, hours, plural } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { useSystemStats } from "@/stores/system";

/* ------------------------------------------------------------------- widgets */

export function Widget({ title, icon, action, children, className }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("flex flex-col p-5", className)}>
      <div className="mb-4 flex items-center gap-2">
        <span className="text-fg-3">{icon}</span>
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">{title}</span>
        <div className="flex-1" />
        {action}
      </div>
      {children}
    </Card>
  );
}

export function WeekWidget() {
  const sessions = useApp((s) => s.sessions);
  const { values, labels, total, prev } = useMemo(() => {
    const day = 86_400_000;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const vals: number[] = [];
    const labs: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const from = start.getTime() - i * day;
      vals.push(sessions.filter((x) => x.startedAt >= from && x.startedAt < from + day).reduce((a, x) => a + x.minutes, 0));
      labs.push(new Date(from).toLocaleDateString(undefined, { weekday: "narrow" }));
    }
    const lastWeekFrom = start.getTime() - 13 * day;
    const p = sessions.filter((x) => x.startedAt >= lastWeekFrom && x.startedAt < start.getTime() - 6 * day).reduce((a, x) => a + x.minutes, 0);
    return { values: vals, labels: labs, total: vals.reduce((a, b) => a + b, 0), prev: p };
  }, [sessions]);
  const delta = prev ? Math.round(((total - prev) / prev) * 100) : 0;
  return (
    <Widget title="This week" icon={<Clock className="size-3.5" />} className="col-span-12 lg:col-span-5">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-[34px] font-semibold leading-none tracking-tight tabular">{hours(total)}</div>
          <div className="mt-1.5 text-[12px] text-fg-3">
            <span className={delta >= 0 ? "text-ok" : "text-warn"}>
              {delta >= 0 ? "+" : ""}
              {delta}%
            </span>{" "}
            vs last week
          </div>
        </div>
      </div>
      <div className="mt-5">
        <Bars values={values} labels={labels} highlight={6} height={92} format={hours} />
      </div>
    </Widget>
  );
}

export function FriendsWidget() {
  const friends = useSocial((s) => s.friends);
  const openThread = useSocial((s) => s.openThread);
  const now = useNow(30_000);
  const active = friends.filter((f) => f.presence === "playing" || f.presence === "online").slice(0, 4);
  const playing = friends.filter((f) => f.presence === "playing").length;
  return (
    <Widget
      title="Friends"
      icon={<Users className="size-3.5" />}
      className="col-span-12 lg:col-span-4"
      action={
        <button type="button" className="text-[12px] text-fg-3 hover:text-fg" onClick={() => go({ to: "friends" })}>
          {playing} playing
        </button>
      }
    >
      <div className="-mx-2 space-y-0.5">
        {active.map((f) => (
          <div key={f.id} className="group flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
            <Avatar name={f.name} hue={f.hue} src={f.avatar} size={32} presence={f.presence} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium">{f.name}</div>
              <div className="truncate text-[11.5px] text-fg-3">
                {f.activity ? (
                  <>
                    <span className="text-fg-2">{f.activity.buildName}</span>
                    {f.activity.server && ` · ${f.activity.server}`} · {hours(Math.round((now - f.activity.since) / 60_000))}
                  </>
                ) : (
                  "In the launcher"
                )}
              </div>
            </div>
            {f.activity?.serverId ? (
              <Button size="xs" variant="primary" className="opacity-0 transition-opacity group-hover:opacity-100" onClick={() => joinFriend(f.id)}>
                Join
              </Button>
            ) : (
              <Button size="xs" variant="ghost" className="opacity-0 transition-opacity group-hover:opacity-100" onClick={() => openThread(f.id)}>
                Message
              </Button>
            )}
          </div>
        ))}
      </div>
    </Widget>
  );
}

export function EventWidget() {
  const posts = useGuilds((s) => s.posts);
  const guilds = useGuilds((s) => s.guilds);
  const rsvp = useGuilds((s) => s.rsvp);
  const now = useNow(1000);
  const next = posts.filter((p) => p.kind === "event" && (p.startsAt ?? 0) > now).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0];
  if (!next) return null;
  const g = guilds.find((x) => x.id === next.guildId);
  const c = countdown(next.startsAt ?? now, now);
  const units: [number, string][] = c.days ? [[c.days, "d"], [c.hours, "h"], [c.minutes, "m"]] : [[c.hours, "h"], [c.minutes, "m"], [c.seconds, "s"]];
  return (
    <Widget title="Next up" icon={<CalendarDays className="size-3.5" />} className="col-span-12 lg:col-span-3">
      <div className="text-[11.5px] font-medium text-accent">{g?.name}</div>
      <div className="mt-0.5 text-[15px] font-semibold leading-snug">{next.title}</div>
      <div className="mt-4 flex items-baseline gap-2">
        {units.map(([v, u]) => (
          <span key={u} className="flex items-baseline">
            <span className="text-[30px] font-semibold leading-none tracking-tight tabular">{String(v).padStart(2, "0")}</span>
            <span className="ml-0.5 text-[12px] text-fg-3">{u}</span>
          </span>
        ))}
      </div>
      <div className="flex-1" />
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[12px] text-fg-3">{next.going} going</span>
        <Button size="sm" variant={next.rsvp ? "secondary" : "primary"} onClick={() => rsvp(next.id)}>
          {next.rsvp ? "You're going" : "I'm in"}
        </Button>
      </div>
    </Widget>
  );
}

export function UpdatesWidget() {
  const content = useApp((s) => s.content);
  const builds = useApp((s) => s.builds);
  const updateContent = useApp((s) => s.updateContent);
  const byBuild = builds
    .map((b) => ({ b, items: content.filter((c) => c.buildId === b.id && c.update) }))
    .filter((x) => x.items.length);
  const total = byBuild.reduce((a, x) => a + x.items.length, 0);
  return (
    <Widget title="Updates" icon={<RefreshCw className="size-3.5" />} className="col-span-12 lg:col-span-4">
      {total ? (
        <>
          <div className="text-[13px] text-fg-2">
            <span className="text-[26px] font-semibold text-fg tabular">{total}</span> mod updates in {plural(byBuild.length, "build")}
          </div>
          <div className="mt-3 space-y-1.5">
            {byBuild.map(({ b, items }) => (
              <div key={b.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/50 p-2.5">
                <Cover hues={b.hues} seed={b.id} className="size-8 rounded-lg" mark={false} fade={false} />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-medium">{b.name}</div>
                  <div className="truncate text-[11px] text-fg-3">{items.map((i) => i.name).join(", ")}</div>
                </div>
                <Button size="xs" variant="ghost" onClick={() => go({ to: "build", id: b.id, tab: "content", filter: "updates" })}>
                  Review
                </Button>
                <Button size="xs" variant="secondary" onClick={() => updateContent(items.map((i) => i.id))}>
                  Update
                </Button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="py-4 text-[13px] text-fg-3">Everything is up to date.</div>
      )}
    </Widget>
  );
}

export function GuildWidget() {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === s.activeId));
  const posts = useGuilds((s) => s.posts);
  const members = useGuilds((s) => s.members);
  if (!guild) return null;
  const pinned = posts.find((p) => p.guildId === guild.id && p.pinned) ?? posts.find((p) => p.guildId === guild.id);
  const online = members.filter((m) => m.guildId === guild.id && m.presence !== "offline" && !m.me);
  return (
    <Widget
      title={guild.name}
      icon={<span className="grid size-4 place-items-center rounded bg-accent/15 text-[8px] font-bold text-accent">{guild.tag[0]}</span>}
      className="col-span-12 lg:col-span-5"
      action={
        <button type="button" className="flex items-center gap-1 text-[12px] text-fg-3 hover:text-fg" onClick={() => go({ to: "guilds" })}>
          Open <ArrowUpRight className="size-3" />
        </button>
      }
    >
      {pinned && (
        <button type="button" onClick={() => go({ to: "guilds" })} className="text-left">
          <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-accent">{pinned.tag ?? "News"}</div>
          <div className="mt-1 text-[16px] font-semibold leading-snug">{pinned.title}</div>
          <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-fg-3">{pinned.body}</p>
        </button>
      )}
      <div className="flex-1" />
      <div className="mt-4 flex items-center gap-3">
        <AvatarStack people={online} size={24} max={6} />
        <span className="text-[12px] text-fg-3">{guild.online} online now</span>
      </div>
    </Widget>
  );
}

export function SystemWidget({ className }: { className?: string }) {
  const build = useApp((s) => s.builds.find((b) => b.id === s.selectedId));
  const stats = useSystemStats();
  if (!stats) {
    return (
      <Widget title="System" icon={<MemoryStick className="size-3.5" />} className={className}>
        {native ? <div className="h-[118px] animate-pulse rounded-lg bg-white/[0.03]" /> : <p className="py-6 text-center text-[12.5px] text-fg-3">Memory and disk show in the desktop app.</p>}
      </Widget>
    );
  }
  const totalGB = stats.totalMemoryMb / 1024;
  const freeGB = stats.availableMemoryMb / 1024;
  const want = (build?.memoryMB ?? 6144) / 1024;
  const diskGB = stats.diskFreeMb / 1024;
  const gb = (n: number) => (n >= 100 ? Math.round(n).toString() : n.toFixed(1));
  return (
    <Widget title="System" icon={<MemoryStick className="size-3.5" />} className={className}>
      <div className="flex items-center gap-4">
        <Ring value={(totalGB - freeGB) / Math.max(1, totalGB)} size={64} stroke={6} tone={freeGB > want + 2 ? "ok" : "warn"}>
          <span className="text-[12px] font-semibold tabular">{Math.round(((totalGB - freeGB) / Math.max(1, totalGB)) * 100)}%</span>
        </Ring>
        <div className="min-w-0 text-[12px] leading-relaxed">
          <div className="text-fg">
            {gb(freeGB)} of {gb(totalGB)} GB free
          </div>
          <div className="text-fg-3">
            {build?.name ?? "This build"} asks for {gb(want)} GB
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2 text-[12px]">
        <div className="flex items-center gap-2 text-fg-2" title={stats.cpuBrand}>
          <Cpu className="size-3.5 shrink-0 text-fg-3" /> <span className="truncate">{stats.cpuThreads} threads · {stats.os} {stats.osVersion}</span>
        </div>
        <div className="flex items-center gap-2 text-fg-2">
          <HardDrive className="size-3.5 shrink-0 text-fg-3" /> <span className="truncate">{gb(diskGB)} GB free on {stats.diskMount || "the data drive"}</span>
          <Dot tone={diskGB > 20 ? "ok" : diskGB > 5 ? "warn" : "bad"} className="ml-auto" />
        </div>
      </div>
    </Widget>
  );
}

