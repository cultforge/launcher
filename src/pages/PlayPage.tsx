import { useMemo, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Clock,
  Coffee,
  Copy,
  Ellipsis,
  FolderOpen,
  HardDrive,
  MemoryStick,
  Plus,
  RefreshCw,
  Settings,
  Star,
  Trash,
  Archive,
  Users,
} from "lucide-react";
import { GuildBadge, PlayButton, StatusChip } from "@/components/build/BuildBits";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton } from "@/components/ui/Button";
import { Bars, Ring } from "@/components/ui/Charts";
import { Avatar, AvatarStack, Card, Chip, Dot } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import type { Build } from "@/data/types";
import { joinFriend } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, countdown, greeting, hours, LOADER_LABEL, plural } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { sortBuilds, useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { go } from "@/stores/nav";
import { launch } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/* ---------------------------------------------------------------------- hero */

function BuildMenu({ build }: { build: Build }) {
  const app = useApp.getState();
  return (
    <Menu
      trigger={({ toggle, open }) => (
        <IconButton label="More" onClick={toggle} active={open} className="size-11 rounded-xl border border-line-2 bg-black/40 backdrop-blur">
          <Ellipsis className="size-5" />
        </IconButton>
      )}
      items={[
        { label: "Open build", icon: <ArrowUpRight />, onSelect: () => go({ to: "build", id: build.id }) },
        { label: "Open folder", icon: <FolderOpen />, onSelect: () => useUi.getState().toast({ title: "Opened instance folder", body: `instances/${build.id}` }) },
        { label: "Back up now", icon: <Archive />, onSelect: () => app.createBackup(build.id, "full") },
        { label: "Duplicate", icon: <Copy />, hint: build.kind === "guild" ? "Makes a personal copy" : undefined, onSelect: () => app.duplicateBuild(build.id) },
        ...(build.kind === "guild" ? [{ label: "Sync with guild", icon: <RefreshCw />, onSelect: () => app.syncBuild(build.id) }] : []),
        "sep",
        { label: "Delete build", icon: <Trash />, danger: true, onSelect: () => app.deleteBuild(build.id) },
      ]}
    />
  );
}

function Hero({ build }: { build: Build }) {
  const mods = useApp((s) => s.content.reduce((a, c) => a + (c.buildId === build.id && c.kind === "mod" ? 1 : 0), 0));
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.section
        key={build.id}
        initial={{ opacity: 0, scale: 0.99 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="relative overflow-hidden rounded-[28px] border border-line"
      >
        <Cover hues={build.hues} seed={build.id} className="h-[340px]" markClassName="h-[92%] right-[5%]">
          <div className="flex h-full flex-col justify-end p-8">
            <div className="mb-3 flex items-center gap-2">
              <StatusChip build={build} />
              <GuildBadge build={build} />
              {build.tags
                .filter((t) => t !== "Guild")
                .map((t) => (
                  <Chip key={t}>{t}</Chip>
                ))}
            </div>
            <div className="flex items-center gap-3">
              <h1 className="text-[52px] font-semibold leading-none tracking-[-0.035em]">{build.name}</h1>
              <button
                type="button"
                aria-label={build.favorite ? "Unfavorite" : "Favorite"}
                onClick={() => toggleFavorite(build.id)}
                className={cn("mt-2 grid size-9 place-items-center rounded-full transition-colors hover:bg-white/10", build.favorite ? "text-accent" : "text-fg-3")}
              >
                <Star className={cn("size-5", build.favorite && "fill-current")} />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-2">
              <span>
                {LOADER_LABEL[build.loader]} {build.loader !== "vanilla" && <span className="font-mono text-fg-3">{build.loaderVersion}</span>}
              </span>
              <span className="text-fg-4">·</span>
              <span>
                Minecraft <span className="font-mono">{build.mc}</span>
              </span>
              <span className="text-fg-4">·</span>
              <span>{plural(mods, "mod")}</span>
              <span className="text-fg-4">·</span>
              <span>{hours(build.playtimeMin)} played</span>
              <span className="text-fg-4">·</span>
              <span>Last played {ago(build.lastPlayed).toLowerCase()}</span>
            </div>
            <div className="mt-6 flex items-center gap-2.5">
              <PlayButton build={build} />
              <Button size="xl" variant="outline" className="border-line-2 bg-black/40 px-5 backdrop-blur" icon={<Settings className="size-4" />} onClick={() => go({ to: "build", id: build.id })}>
                Manage
              </Button>
              <BuildMenu build={build} />
            </div>
          </div>
        </Cover>
      </motion.section>
    </AnimatePresence>
  );
}

/* --------------------------------------------------------------- build strip */

function BuildCard({ build, selected, onSelect }: { build: Build; selected: boolean; onSelect: () => void }) {
  const job = useBuildJob(build.id);
  return (
    <motion.button
      layout
      type="button"
      onClick={onSelect}
      onDoubleClick={() => launch(build.id)}
      title="Double-click to play"
      className={cn(
        "group relative w-[236px] shrink-0 overflow-hidden rounded-2xl border text-left transition-[border-color,transform] duration-200 hover:-translate-y-0.5",
        selected ? "border-accent/70 shadow-[0_0_0_1px_var(--a),0_20px_50px_-20px_var(--a)]" : "border-line hover:border-line-2",
      )}
    >
      <Cover hues={build.hues} seed={build.id} className="h-[104px]" markClassName="h-[110%] right-[2%]" />
      <div className="bg-ink-1 p-3.5">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-semibold">{build.name}</span>
          {build.favorite && <Star className="size-3 shrink-0 fill-accent text-accent" />}
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-fg-3">
          <Dot tone={build.status === "ready" ? "ok" : build.status === "update" ? "info" : build.status === "drift" ? "warn" : "accent"} pulse={!!job} />
          <span className="truncate">
            {LOADER_LABEL[build.loader]} {build.mc} · {job ? `${Math.round(job.progress * 100)}%` : ago(build.lastPlayed)}
          </span>
        </div>
      </div>
      {job && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${job.progress * 100}%` }} />
        </div>
      )}
    </motion.button>
  );
}

function BuildStrip({ builds, selectedId }: { builds: Build[]; selectedId: string }) {
  const select = useApp((s) => s.select);
  const openModal = useUi((s) => s.openModal);
  return (
    <section>
      <div className="mb-3 flex items-end justify-between">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">Your builds</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-3">Click to select, double-click to play.</p>
        </div>
        <Button size="sm" variant="ghost" iconRight={<ArrowRight className="size-3.5" />} onClick={() => openModal("new-build")}>
          New build <Kbd className="ml-1">Ctrl N</Kbd>
        </Button>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-2 pt-1">
        {builds.map((b) => (
          <BuildCard key={b.id} build={b} selected={b.id === selectedId} onSelect={() => select(b.id)} />
        ))}
        <button
          type="button"
          onClick={() => openModal("new-build")}
          className="flex w-[180px] shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 text-fg-3 transition-colors hover:border-accent/50 hover:bg-accent/[0.04] hover:text-fg"
        >
          <span className="grid size-10 place-items-center rounded-xl border border-line-2 bg-ink-2">
            <Plus className="size-5" />
          </span>
          <span className="text-[12.5px] font-medium">New build</span>
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- widgets */

function Widget({ title, icon, action, children, className }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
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

function WeekWidget() {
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

function FriendsWidget() {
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

function EventWidget() {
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

function UpdatesWidget() {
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

function GuildWidget() {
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

function SystemWidget() {
  const build = useApp((s) => s.builds.find((b) => b.id === s.selectedId));
  const totalGB = 32;
  const freeGB = 18.4;
  const want = (build?.memoryMB ?? 6144) / 1024;
  return (
    <Widget title="System" icon={<MemoryStick className="size-3.5" />} className="col-span-12 lg:col-span-3">
      <div className="flex items-center gap-4">
        <Ring value={(totalGB - freeGB) / totalGB} size={64} stroke={6} tone={freeGB > want + 2 ? "ok" : "warn"}>
          <span className="text-[12px] font-semibold tabular">{Math.round(((totalGB - freeGB) / totalGB) * 100)}%</span>
        </Ring>
        <div className="text-[12px] leading-relaxed">
          <div className="text-fg">{freeGB} GB free</div>
          <div className="text-fg-3">
            {build?.name ?? "This build"} asks for {want} GB
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2 text-[12px]">
        <div className="flex items-center gap-2 text-fg-2">
          <Coffee className="size-3.5 text-fg-3" /> Java 17, 21 managed <Dot tone="ok" className="ml-auto" />
        </div>
        <div className="flex items-center gap-2 text-fg-2">
          <HardDrive className="size-3.5 text-fg-3" /> 412 GB free on G: <Dot tone="ok" className="ml-auto" />
        </div>
      </div>
    </Widget>
  );
}

/* ---------------------------------------------------------------------- page */

export function PlayPage() {
  const builds = useApp((s) => s.builds);
  const selectedId = useApp((s) => s.selectedId);
  const me = useSocial((s) => s.me);
  const friends = useSocial((s) => s.friends);
  const sorted = useMemo(() => sortBuilds(builds), [builds]);
  const build = builds.find((b) => b.id === selectedId) ?? sorted[0];
  const playing = friends.filter((f) => f.presence === "playing");

  return (
    <div className="mx-auto max-w-[1480px] space-y-7 px-8 pb-36 pt-7">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">
            {greeting()}, {me.name}
          </h1>
          <p className="mt-1 text-[13px] text-fg-3">
            {playing.length ? (
              <>
                {playing.length === 1
                  ? `${playing[0].name} is`
                  : playing.length === 2
                    ? `${playing[0].name} and ${playing[1].name} are`
                    : `${playing[0].name}, ${playing[1].name} and ${playing.length - 2} more are`}{" "}
                playing right now.
              </>
            ) : (
              "Pick up where you left off."
            )}
          </p>
        </div>
      </div>

      {build ? (
        <Hero build={build} />
      ) : (
        <Card className="grid h-[300px] place-items-center">
          <Button variant="primary" size="lg" icon={<Plus className="size-4" />} onClick={() => useUi.getState().openModal("new-build")}>
            Create your first build
          </Button>
        </Card>
      )}

      <BuildStrip builds={sorted} selectedId={build?.id ?? ""} />

      <div className="grid grid-cols-12 gap-4">
        <WeekWidget />
        <FriendsWidget />
        <EventWidget />
        <UpdatesWidget />
        <GuildWidget />
        <SystemWidget />
      </div>
    </div>
  );
}
