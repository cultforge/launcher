import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Boxes,
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  Crown,
  Hash,
  LayoutDashboard,
  Link,
  Lock,
  Megaphone,
  Pin,
  Play,
  Plus,
  Search,
  Server as ServerIcon,
  Settings2,
  Shield,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { GuildUpdateChip, PlayButton } from "@/components/build/BuildBits";
import { DiscordMark, DiscordWidget } from "@/components/discord/DiscordWidget";
import { ChatRoom } from "@/components/guilds/ChatRoom";
import { ServerRow } from "@/components/servers/ServerRow";
import { AccountGate } from "@/components/shell/SignIn";
import { Cover } from "@/components/ui/Art";
import { Button, Spinner } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { CountUp, SpotlightCard } from "@/components/ui/fx";
import { Avatar, AvatarStack, Card, Chip, Empty, Input, Progress, SectionTitle, Segmented } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import { RankEmblem } from "@/components/ui/Rank";
import { Tooltip } from "@/components/ui/Tooltip";
import { native } from "@/backend/tauri";
import type { Guild, GuildPost, GuildRelease } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { useGuildUpdate } from "@/lib/guildBuild";
import { ago, compact, countdown, dayTime, LOADER_LABEL, size, timeOfDay } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { rankFor } from "@/lib/ranks";
import { useApp } from "@/stores/app";
import { unreadIn, useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { useNav, type GuildTab, type Route } from "@/stores/nav";
import { useMyRank } from "@/stores/profile";
import { useServers } from "@/stores/servers";
import { useSession } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

type GuildRoute = Extract<Route, { to: "guilds" }>;

/* -------------------------------------------------------------- guild rail */

function GuildRail() {
  const guilds = useGuilds((s) => s.guilds);
  const activeId = useGuilds((s) => s.activeId);
  const setActive = useGuilds((s) => s.setActive);
  const chat = useGuilds((s) => s.chat);
  const lastRead = useGuilds((s) => s.lastRead);
  const openModal = useUi((s) => s.openModal);
  const replace = useNav((s) => s.replace);
  return (
    <nav aria-label="Guilds" className="flex w-[72px] shrink-0 flex-col items-center gap-2 border-r border-line bg-void py-3">
      {guilds.map((g) => {
        const on = g.id === activeId;
        const unread = g.channels.some((c) => unreadIn(chat, lastRead, g.id, c) > 0);
        return (
          <Tooltip key={g.id} label={g.name} side="right">
            <button
              type="button"
              aria-label={g.name}
              aria-current={on ? "true" : undefined}
              onClick={() => {
                setActive(g.id);
                replace({ to: "guilds", tab: "home" });
              }}
              className="group relative grid w-[72px] place-items-center"
            >
              <span
                className={cn(
                  "absolute left-0 w-1 rounded-r-full bg-fg transition-all duration-200",
                  on ? "h-10" : unread ? "h-2 group-hover:h-5" : "h-0 group-hover:h-5",
                )}
              />
              <Cover
                hues={g.hues}
                seed={g.id}
                className={cn("relative size-12 transition-[border-radius] duration-200", on ? "rounded-[16px]" : "rounded-[24px] group-hover:rounded-[16px]")}
                markClassName="h-[95%] right-[-5%]"
                fade={false}
                mark={!g.icon}
              >
                {g.icon ? (
                  <img src={g.icon} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover" />
                ) : (
                  <span className="grid h-full place-items-center text-[13px] font-bold tracking-tight text-white drop-shadow">{g.tag}</span>
                )}
              </Cover>
            </button>
          </Tooltip>
        );
      })}
      <span className="my-1 h-px w-8 bg-line-2" />
      <Tooltip label="Join with a code" side="right">
        <button type="button" aria-label="Join with a code" onClick={() => openModal("join-guild")} className="grid size-12 place-items-center rounded-[24px] bg-ink-2 text-ok transition-all hover:rounded-[16px] hover:bg-ok hover:text-black">
          <Plus className="size-5" />
        </button>
      </Tooltip>
      <Tooltip label="Discover guilds" side="right">
        <button
          type="button"
          aria-label="Discover guilds"
          onClick={() => useUi.getState().toast({ title: "Guild discovery", body: "Public guilds you can join will be listed here once the guild service lists them." })}
          className="grid size-12 place-items-center rounded-[24px] bg-ink-2 text-fg-2 transition-all hover:rounded-[16px] hover:bg-accent hover:text-accent-ink"
        >
          <Compass className="size-5" />
        </button>
      </Tooltip>
    </nav>
  );
}

/* --------------------------------------------------------------- sidebar */

function NavItem({ icon, label, active, badge, tone = "neutral", onClick, muted }: { icon: ReactNode; label: string; active: boolean; badge?: number | string; tone?: "neutral" | "accent" | "info"; onClick: () => void; muted?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors",
        active ? "text-fg" : muted ? "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2" : "text-fg-2 hover:bg-white/[0.04] hover:text-fg",
      )}
    >
      {active && <motion.span layoutId="guild-nav" className="absolute inset-0 rounded-lg bg-white/[0.08]" transition={{ type: "spring", bounce: 0.15, duration: 0.35 }} />}
      <span className="relative shrink-0 text-fg-3 [&>svg]:size-4">{icon}</span>
      <span className={cn("relative min-w-0 flex-1 truncate", !muted && badge ? "font-semibold text-fg" : "")}>{label}</span>
      {badge ? (
        <span
          className={cn(
            "relative grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[10.5px] font-bold tabular",
            tone === "accent" ? "bg-accent text-accent-ink" : tone === "info" ? "bg-info/20 text-info" : "bg-white/10 text-fg-2",
          )}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function MeCard() {
  const me = useSocial((s) => s.me);
  const rank = useMyRank();
  const connection = useUi((s) => s.connection);
  return (
    <button type="button" onClick={() => useNav.getState().go({ to: "space" })} className="flex w-full items-center gap-2.5 border-t border-line bg-ink-1/60 px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04]">
      <Avatar name={me.name} hue={me.hue} src={me.avatar} size={32} presence={connection === "online" ? "online" : "offline"} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold">{me.name}</span>
        <span className="block truncate text-[11px]" style={{ color: rank.rank.tier.colors[0] }}>
          {rank.rank.title} · Lv {rank.rank.level}
        </span>
      </span>
      <RankEmblem rank={rank.rank} size={22} />
    </button>
  );
}

function GuildSidebar({ guild, tab, channel, go }: { guild: Guild; tab: GuildTab; channel?: string; go: (tab: GuildTab, channel?: string) => void }) {
  const posts = useGuilds((s) => s.posts);
  const releases = useGuilds((s) => s.releases);
  const builds = useApp((s) => s.builds);
  const servers = useServers((s) => s.servers);
  const members = useGuilds((s) => s.members);
  const chat = useGuilds((s) => s.chat);
  const lastRead = useGuilds((s) => s.lastRead);
  const [channelsOpen, setChannelsOpen] = useState(true);
  const staff = guild.role !== "Member";
  const now = Date.now();
  const upcoming = posts.filter((p) => p.guildId === guild.id && p.kind === "event" && (p.startsAt ?? 0) > now).length;
  const updates = releases
    .filter((r) => r.guildId === guild.id)
    .map((r) => builds.find((b) => b.id === r.buildId))
    .filter((b) => b && b.kind === "guild" && ((b.releaseVersion && releases.find((r) => r.buildId === b.id)?.version !== b.releaseVersion) || b.guildSync?.missing || b.guildSync?.changed)).length;
  const online = servers.filter((s) => s.guildId === guild.id && s.status === "online").length;
  const onlineMembers = members.filter((m) => m.guildId === guild.id && m.presence !== "offline").length;

  return (
    <aside className="flex w-[248px] shrink-0 flex-col border-r border-line bg-ink-1/30">
      <Menu
        align="start"
        width={232}
        className="block w-full"
        trigger={({ toggle, open }) => (
          <button type="button" onClick={toggle} className="group relative block w-full text-left">
            <Cover hues={guild.hues} seed={guild.id} className="h-[112px]" markClassName="h-[90%] right-[-4%] opacity-80" mark={!guild.banner}>
              {guild.banner && <img src={guild.banner} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover opacity-60" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
              <div className="relative flex h-full items-end gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {guild.role !== "Member" && <Crown className="size-3 text-accent" />}
                    <span className="truncate text-[15px] font-bold tracking-tight">{guild.name}</span>
                  </div>
                  <div className="text-[11px] text-fg-3">
                    {guild.members} members · <span className="text-ok">{onlineMembers} online</span>
                  </div>
                </div>
                <ChevronDown className={cn("mb-1 size-4 shrink-0 text-fg-2 transition-transform", open && "rotate-180")} />
              </div>
            </Cover>
          </button>
        )}
        items={[
          {
            label: "Invite people",
            icon: <UserPlus />,
            onSelect: async () => {
              const link = await useGuilds.getState().invite(guild.id);
              if (link) copy(link, "Invite link copied");
            },
          },
          ...(staff ? [{ label: "Guild settings", icon: <Settings2 />, onSelect: () => go("manage") }] : []),
          { label: "Copy guild ID", icon: <Hash />, onSelect: () => copy(guild.id, "Guild ID copied") },
        ]}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        <div className="space-y-0.5">
          <NavItem icon={<LayoutDashboard />} label="Overview" active={tab === "home"} onClick={() => go("home")} />
          <NavItem icon={<CalendarDays />} label="Events" active={tab === "events"} badge={upcoming || undefined} onClick={() => go("events")} />
          <NavItem icon={<Boxes />} label="Builds" active={tab === "builds"} badge={updates ? `${updates} update${updates > 1 ? "s" : ""}` : undefined} tone="info" onClick={() => go("builds")} />
          <NavItem icon={<ServerIcon />} label="Servers" active={tab === "servers"} badge={online || undefined} onClick={() => go("servers")} />
          <NavItem icon={<Users />} label="Members" active={tab === "members"} onClick={() => go("members")} />
          <NavItem icon={<Trophy />} label="Rankings" active={tab === "rankings"} onClick={() => go("rankings")} />
          {guild.discordSource && <NavItem icon={<DiscordMark />} label="Discord" active={tab === "discord"} onClick={() => go("discord")} />}
          {staff && <NavItem icon={<Settings2 />} label="Manage" active={tab === "manage"} onClick={() => go("manage")} />}
        </div>
        <button type="button" onClick={() => setChannelsOpen((o) => !o)} className="mt-5 flex w-full items-center gap-1 px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4 hover:text-fg-2">
          <ChevronDown className={cn("size-3 transition-transform", !channelsOpen && "-rotate-90")} /> Text channels
        </button>
        <AnimatePresence initial={false}>
          {channelsOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mt-1 space-y-0.5 overflow-hidden">
              {guild.channels.map((c) => {
                const n = tab === "chat" && channel === c ? 0 : unreadIn(chat, lastRead, guild.id, c);
                return <NavItem key={c} icon={<Hash />} label={c} active={tab === "chat" && channel === c} badge={n || undefined} tone="accent" muted={!n} onClick={() => go("chat", c)} />;
              })}
              {!guild.channels.length && <div className="px-2.5 py-1 text-[12px] text-fg-4">No text channels yet.</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <MeCard />
    </aside>
  );
}

/* ---------------------------------------------------------------- overview */

function PageHead({ icon, title, sub, action }: { icon: ReactNode; title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-6">
      <span className="text-fg-3 [&>svg]:size-[18px]">{icon}</span>
      <span className="text-[14.5px] font-semibold">{title}</span>
      {sub && (
        <>
          <span className="h-4 w-px bg-line-2" />
          <span className="truncate text-[12.5px] text-fg-3">{sub}</span>
        </>
      )}
      <div className="flex-1" />
      {action}
    </header>
  );
}

function EventCard({ post }: { post: GuildPost }) {
  const rsvp = useGuilds((s) => s.rsvp);
  const now = useNow(1000);
  const c = countdown(post.startsAt ?? now, now);
  const past = (post.startsAt ?? 0) < now;
  const soon = !past && (post.startsAt ?? 0) - now < 86_400_000;
  return (
    <SpotlightCard className={cn(past && "opacity-60")}>
      <div className="flex items-stretch">
        <div className="flex w-[92px] shrink-0 flex-col items-center justify-center border-r border-line bg-ink-2/60 py-4">
          <span className="text-[11px] font-semibold uppercase text-accent">{new Date(post.startsAt ?? now).toLocaleDateString(undefined, { month: "short" })}</span>
          <span className="text-[30px] font-semibold leading-none tabular">{new Date(post.startsAt ?? now).getDate()}</span>
          <span className="mt-1 text-[11px] text-fg-3">{timeOfDay(post.startsAt ?? now)}</span>
        </div>
        <div className="min-w-0 flex-1 p-4">
          <div className="flex items-center gap-2">
            <Chip tone="accent" className="h-5">
              {post.tag ?? "Event"}
            </Chip>
            <span className={cn("text-[12px] tabular", soon ? "font-medium text-accent" : "text-fg-3")}>
              {past ? `Ended ${ago(post.startsAt)}` : `in ${c.days ? `${c.days}d ${c.hours}h` : `${c.hours}h ${String(c.minutes).padStart(2, "0")}m ${soon ? `${String(c.seconds).padStart(2, "0")}s` : ""}`}`}
            </span>
          </div>
          <div className="mt-1.5 text-[15px] font-semibold">{post.title}</div>
          <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-fg-3">{post.body}</p>
          {!past && (
            <div className="mt-3 flex items-center gap-3">
              <Button size="sm" variant={post.rsvp ? "secondary" : "primary"} icon={post.rsvp ? <Check className="size-3.5" /> : undefined} onClick={() => rsvp(post.id)}>
                {post.rsvp ? "Going" : "I'm in"}
              </Button>
              <span className="text-[12px] text-fg-3">{post.going ?? 0} going</span>
            </div>
          )}
        </div>
      </div>
    </SpotlightCard>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: ReactNode }) {
  return (
    <SpotlightCard className="p-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">{label}</div>
      <CountUp value={value} className="mt-1 block text-[26px] font-semibold tracking-tight tabular" />
      {sub && <div className="text-[11.5px] text-fg-3">{sub}</div>}
    </SpotlightCard>
  );
}

function Overview({ guild, go }: { guild: Guild; go: (t: GuildTab, c?: string) => void }) {
  const posts = useGuilds((s) => s.posts);
  const members = useGuilds((s) => s.members);
  const releases = useGuilds((s) => s.releases);
  const servers = useServers((s) => s.servers);
  const mine = posts.filter((p) => p.guildId === guild.id);
  const pinned = mine.find((p) => p.pinned);
  const events = mine.filter((p) => p.kind === "event" && (p.startsAt ?? 0) > Date.now()).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0));
  const news = mine.filter((p) => p.kind === "news" && p !== pinned);
  const online = members.filter((m) => m.guildId === guild.id && m.presence !== "offline");
  return (
    <div className="mx-auto max-w-[1180px] space-y-5 px-6 py-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {guild.xpNext > 0 ? (
          <SpotlightCard className="flex items-center gap-3 p-4">
            <Ring value={guild.xp / guild.xpNext} size={54} stroke={5}>
              <span className="text-[13px] font-bold">{guild.level}</span>
            </Ring>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">Guild level</div>
              <div className="text-[12px] text-fg-2 tabular">
                {compact(guild.xp)} / {compact(guild.xpNext)} XP
              </div>
            </div>
          </SpotlightCard>
        ) : (
          <Stat label="Members" value={guild.members} />
        )}
        <Stat label="Online now" value={online.length} sub={<AvatarStack people={online} size={18} max={6} />} />
        <Stat label="Builds" value={releases.filter((r) => r.guildId === guild.id).length} sub="kept in sync" />
        <Stat label="Servers" value={servers.filter((s) => s.guildId === guild.id).length} sub={`${servers.filter((s) => s.guildId === guild.id && s.status === "online").length} online`} />
      </div>
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-5 xl:col-span-8">
          {pinned && (
            <SpotlightCard className="p-6">
              <div className="absolute inset-y-0 left-0 w-1 bg-accent" />
              <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-accent">
                <Pin className="size-3.5" /> Pinned{pinned.tag ? ` · ${pinned.tag}` : ""}
              </div>
              <h2 className="mt-2 text-[22px] font-semibold tracking-tight">{pinned.title}</h2>
              <p className="selectable mt-2 max-w-[70ch] whitespace-pre-line text-[14px] leading-relaxed text-fg-2">{pinned.body}</p>
              <div className="mt-4 flex items-center gap-2 text-[12px] text-fg-3">
                <Avatar name={pinned.author} hue={30} size={20} /> {pinned.author} · {ago(pinned.at)}
              </div>
            </SpotlightCard>
          )}
          <div>
            <SectionTitle
              title="Coming up"
              action={
                <Button size="xs" variant="ghost" onClick={() => go("events")}>
                  All events
                </Button>
              }
            />
            <div className="space-y-3">{events.length ? events.slice(0, 2).map((e) => <EventCard key={e.id} post={e} />) : <Card className="p-5 text-[13px] text-fg-3">No events scheduled.</Card>}</div>
          </div>
          <div>
            <SectionTitle title="News" />
            <Card className="divide-y divide-line">
              {news.map((n) => (
                <div key={n.id} className="flex gap-4 p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink-3 text-fg-3">
                    <Megaphone className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium">{n.title}</div>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-3">{n.body}</p>
                    <div className="mt-1.5 text-[11.5px] text-fg-4">
                      {n.author} · {ago(n.at)}
                    </div>
                  </div>
                </div>
              ))}
              {!news.length && <div className="p-5 text-[13px] text-fg-3">Nothing new.</div>}
            </Card>
          </div>
        </div>
        <div className="col-span-12 space-y-5 xl:col-span-4">
          <Card className="p-4">
            <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Jump into chat</div>
            <div className="space-y-0.5">
              {guild.channels.slice(0, 6).map((c) => (
                <button key={c} type="button" onClick={() => go("chat", c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-fg-2 hover:bg-white/[0.04] hover:text-fg">
                  <Hash className="size-3.5 text-fg-3" /> {c}
                  {guild.topics?.[c] && <span className="ml-auto truncate pl-2 text-[11px] text-fg-4">{guild.topics[c]}</span>}
                </button>
              ))}
            </div>
          </Card>
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Guild builds</span>
              <button type="button" className="text-[12px] text-fg-3 hover:text-fg" onClick={() => go("builds")}>
                Open
              </button>
            </div>
            <div className="space-y-2.5">
              {releases
                .filter((r) => r.guildId === guild.id)
                .map((r) => (
                  <ReleaseMini key={r.id} r={r} />
                ))}
            </div>
          </Card>
          {guild.discordSource && <DiscordWidget source={guild.discordSource} title={`${guild.tag} Discord`} />}
        </div>
      </div>
    </div>
  );
}

function ReleaseMini({ r }: { r: GuildRelease }) {
  const build = useApp((s) => s.builds.find((b) => b.id === r.buildId));
  const job = useBuildJob(build?.id);
  const u = useGuildUpdate(build);
  return (
    <div className="flex items-center gap-3">
      <Cover hues={r.hues} seed={r.id} className="size-9 rounded-lg" mark={false} fade={false} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{r.name}</div>
        <div className="text-[11.5px] text-fg-3">
          {r.version} · {build ? (job ? `Syncing ${Math.round(job.progress * 100)}%` : u.needed ? "Update ready" : "Installed") : "Not installed"}
        </div>
      </div>
      {build && !job && <span className={cn("size-2 rounded-full", u.needed ? "bg-info" : "bg-ok")} />}
    </div>
  );
}

/* ------------------------------------------------------------------ events */

function EventsPage({ guild }: { guild: Guild }) {
  const posts = useGuilds((s) => s.posts);
  const [when, setWhen] = useState<"upcoming" | "past">("upcoming");
  const now = Date.now();
  const events = posts
    .filter((p) => p.guildId === guild.id && p.kind === "event")
    .filter((p) => (when === "upcoming" ? (p.startsAt ?? 0) > now : (p.startsAt ?? 0) <= now))
    .sort((a, b) => (when === "upcoming" ? (a.startsAt ?? 0) - (b.startsAt ?? 0) : (b.startsAt ?? 0) - (a.startsAt ?? 0)));
  return (
    <div className="mx-auto max-w-[900px] px-6 py-6">
      <div className="mb-4 flex items-center justify-between">
        <Segmented
          size="sm"
          value={when}
          onChange={setWhen}
          options={[
            { value: "upcoming", label: "Upcoming" },
            { value: "past", label: "Past" },
          ]}
        />
        <span className="text-[12px] text-fg-3">RSVPs show up for everyone in the guild.</span>
      </div>
      <div className="space-y-3">
        {events.map((e) => (
          <EventCard key={e.id} post={e} />
        ))}
        {!events.length && <Empty icon={<CalendarDays className="size-5" />} title={when === "upcoming" ? "No events scheduled" : "No past events"} body={guild.role !== "Member" ? "Schedule one from Manage." : undefined} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ builds */

function ReleaseCard({ r }: { r: GuildRelease }) {
  const build = useApp((s) => s.builds.find((b) => b.id === r.buildId));
  const installRelease = useGuilds((s) => s.installRelease);
  const job = useBuildJob(build?.id);
  const u = useGuildUpdate(build);
  return (
    <SpotlightCard className="flex h-full flex-col">
      <Cover hues={r.hues} seed={r.id} className="h-36 shrink-0" markClassName="h-[110%] right-[4%]">
        <div className="flex h-full flex-col justify-between p-4">
          <div className="flex items-center gap-1.5">
            <Chip className="h-5 bg-black/50 backdrop-blur" icon={<Shield className="size-3" />}>
              Guild build <Lock className="size-2.5 opacity-70" />
            </Chip>
            {build && <GuildUpdateChip build={build} className="h-5" />}
          </div>
          <div>
            <div className="truncate text-[18px] font-semibold tracking-tight">{r.name}</div>
            <div className="truncate text-[12px] text-fg-2">
              {LOADER_LABEL[r.loader]} {r.mc} · {r.mods} mods · {size(r.sizeMB)}
            </div>
          </div>
        </div>
      </Cover>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">What's new</span>
          <span className="font-mono text-[11.5px] text-fg-3">
            {build?.releaseVersion && build.releaseVersion !== r.version ? (
              <>
                {build.releaseVersion} <span className="text-fg-4">→</span> <span className="text-info">{r.version}</span>
              </>
            ) : (
              r.version
            )}
            <span className="font-sans text-fg-4"> · {ago(r.publishedAt)}</span>
          </span>
        </div>
        <ul className="mt-2 min-h-[60px] flex-1 space-y-1 text-[12.5px] text-fg-2">
          {r.changelog.slice(0, 3).map((c) => (
            <li key={c} className="flex gap-2">
              <span className="mt-[7px] size-1 shrink-0 rounded-full bg-fg-3" /> <span className="line-clamp-2">{c}</span>
            </li>
          ))}
          {!r.changelog.length && <li className="text-fg-4">No notes for this release.</li>}
        </ul>
        {u.needed && !job && (
          <div className="mt-3 rounded-lg border border-info/25 bg-info/[0.07] px-2.5 py-1.5 text-[11.5px] text-info">
            {u.behind ? `You have ${build?.releaseVersion}.` : ""} {u.missing ? `${u.missing} file${u.missing > 1 ? "s" : ""} missing on this PC.` : ""} {u.changed ? `${u.changed} changed.` : ""}
          </div>
        )}
        <div className="mt-4">
          {build ? (
            <PlayButton build={build} size="lg" className="w-full" />
          ) : (
            <Button
              size="lg"
              variant="primary"
              className="w-full"
              icon={<Play className="size-4" />}
              onClick={() => {
                const id = installRelease(r.id);
                if (id) useNav.getState().go({ to: "build", id });
              }}
            >
              Install · {size(r.sizeMB)}
            </Button>
          )}
          {job && !build && <Progress value={job.progress} className="mt-3" />}
        </div>
      </div>
    </SpotlightCard>
  );
}

function BuildsPage({ guild }: { guild: Guild }) {
  const releases = useGuilds((s) => s.releases);
  const mine = releases.filter((r) => r.guildId === guild.id);
  return (
    <div className="mx-auto max-w-[1180px] px-6 py-6">
      <SectionTitle title="Guild builds" hint="Install once. When the guild publishes a new release, or files go missing, you'll see Update here and on Play." />
      {mine.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] items-stretch gap-4">
          {mine.map((r) => (
            <ReleaseCard key={r.id} r={r} />
          ))}
        </div>
      ) : (
        <Card>
          <Empty icon={<Boxes className="size-5" />} title="No builds published yet" body="When the guild publishes a build, it shows up here." />
        </Card>
      )}
    </div>
  );
}

/* --------------------------------------------------------- members/rankings */

function MembersPage({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const [q, setQ] = useState("");
  const [role, setRole] = useState<"all" | "staff" | "online">("all");
  const list = members
    .filter((m) => m.guildId === guild.id)
    .filter((m) => (role === "staff" ? m.role !== "Member" : role === "online" ? m.presence !== "offline" : true))
    .filter((m) => m.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ["Leader", "Officer", "Member"].indexOf(a.role) - ["Leader", "Officer", "Member"].indexOf(b.role) || b.xp - a.xp);
  return (
    <div className="mx-auto max-w-[980px] px-6 py-6">
      <div className="mb-4 flex items-center gap-3">
        <Input icon={<Search className="size-3.5" />} placeholder="Find a member" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="w-[260px]" />
        <Segmented
          size="sm"
          value={role}
          onChange={setRole}
          options={[
            { value: "all", label: "Everyone" },
            { value: "online", label: "Online" },
            { value: "staff", label: "Staff" },
          ]}
        />
      </div>
      <Card className="divide-y divide-line">
        {list.map((m) => {
          const r = rankFor(m.xp);
          return (
            <div key={m.id} className="flex items-center gap-4 px-4 py-2.5">
              <Avatar name={m.name} hue={m.hue} src={m.avatar} size={34} presence={m.presence} />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium">
                  {m.name}
                  {m.me && <span className="text-fg-3"> (you)</span>}
                </div>
                <div className="text-[11.5px] text-fg-3">Joined {ago(m.joinedAt)}</div>
              </div>
              {m.role !== "Member" && <Chip icon={m.role === "Leader" ? <Crown className="size-3" /> : <Shield className="size-3" />}>{m.role}</Chip>}
              <span className="flex w-36 items-center justify-end gap-2 text-[12px]" title={`${r.rank.tier.name} · Level ${r.rank.level}`}>
                <span className="truncate" style={{ color: r.rank.tier.colors[0] }}>
                  {r.rank.title}
                </span>
                <RankEmblem rank={r.rank} size={22} />
              </span>
            </div>
          );
        })}
        {!list.length && <Empty icon={<Users className="size-5" />} title="Nobody matches" />}
      </Card>
    </div>
  );
}

function RankingsPage({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const [season, setSeason] = useState<"season" | "all">("season");
  const ranked = members
    .filter((m) => m.guildId === guild.id)
    .map((m) => ({ ...m, score: season === "season" && !native ? Math.round(m.xp * 0.42) : m.xp }))
    .sort((a, b) => b.score - a.score);
  const podium = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
  return (
    <div className="mx-auto max-w-[980px] px-6 py-6">
      <SectionTitle
        title="Rankings"
        hint="XP from playtime, events and contributions. Ranks run from Spark (level 1) to Cultforged (level 30)."
        action={
          native ? undefined : (
            <Segmented
              size="sm"
              value={season}
              onChange={setSeason}
              options={[
                { value: "season", label: "This season" },
                { value: "all", label: "All time" },
              ]}
            />
          )
        }
      />
      {podium.length > 0 && (
        <div className="mb-5 grid grid-cols-3 items-end gap-4">
          {podium.map((m) => {
            const place = ranked.indexOf(m) + 1;
            const r = rankFor(m.score);
            return (
              <SpotlightCard key={m.id} className={cn("flex flex-col items-center p-5 text-center", place === 1 && "border-accent/40 bg-accent/[0.05] pb-8")}>
                <div className="relative">
                  <Avatar name={m.name} hue={m.hue} src={m.avatar} size={place === 1 ? 64 : 52} />
                  <span className={cn("absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full text-[11px] font-bold ring-4 ring-ink-1", place === 1 ? "bg-accent text-accent-ink" : "bg-ink-4 text-fg")}>{place}</span>
                </div>
                <div className="mt-3 text-[14px] font-semibold">{m.name}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[12px]" style={{ color: r.rank.tier.colors[0] }}>
                  <RankEmblem rank={r.rank} size={18} /> {r.rank.title}
                </div>
                <div className="text-[12px] text-fg-3 tabular">{compact(m.score)} XP</div>
                {place === 1 && <Trophy className="mt-2 size-4 text-accent" />}
              </SpotlightCard>
            );
          })}
        </div>
      )}
      <Card className="divide-y divide-line">
        {ranked.slice(3).map((m, i) => {
          const r = rankFor(m.score);
          return (
            <div key={m.id} className={cn("flex items-center gap-4 px-4 py-2.5", m.me && "bg-accent/[0.06]")}>
              <span className="w-6 text-right text-[12.5px] text-fg-3 tabular">{i + 4}</span>
              <Avatar name={m.name} hue={m.hue} src={m.avatar} size={28} />
              <span className="flex-1 text-[13px]">
                {m.name}
                {m.me && <span className="text-fg-3"> (you)</span>}
              </span>
              <span className="flex w-32 items-center gap-1.5 text-[12px]" style={{ color: r.rank.tier.colors[0] }}>
                <RankEmblem rank={r.rank} size={18} /> <span className="truncate">{r.rank.title}</span>
              </span>
              <div className="w-32">
                <Progress value={m.score / (ranked[0]?.score || 1)} tone={m.me ? "accent" : "neutral"} className="h-1" />
              </div>
              <span className="w-16 text-right text-[12.5px] tabular">{compact(m.score)}</span>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ manage */

function ManagePage({ guild }: { guild: Guild }) {
  const publish = useGuilds((s) => s.publish);
  const [kind, setKind] = useState<"news" | "event">("news");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState(24);
  return (
    <div className="mx-auto grid max-w-[1180px] grid-cols-12 gap-5 px-6 py-6">
      <Card className="col-span-12 p-5 xl:col-span-7">
        <SectionTitle title="Post to the guild" hint="Shows on everyone's guild overview and as a notification." />
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: "news", label: "Update" },
            { value: "event", label: "Event" },
          ]}
        />
        <div className="mt-4 space-y-3">
          <Input placeholder={kind === "event" ? "Event name" : "Headline"} value={title} onChange={(e) => setTitle(e.target.value)} wrapClassName="h-10" />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            placeholder="Details"
            className="w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60"
          />
          {kind === "event" && (
            <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-fg-2">
              <CalendarDays className="size-4 text-fg-3" /> Starts in
              <Segmented
                size="sm"
                value={String(when)}
                onChange={(v) => setWhen(Number(v))}
                options={[
                  { value: "2", label: "2 hours" },
                  { value: "24", label: "Tomorrow" },
                  { value: "72", label: "3 days" },
                  { value: "168", label: "Next week" },
                ]}
              />
              <span className="text-fg-3">{dayTime(Date.now() + when * 3600_000)}</span>
            </div>
          )}
          <div className="flex justify-end">
            <Button
              variant="primary"
              disabled={!title.trim()}
              icon={<Megaphone className="size-4" />}
              onClick={() => {
                publish(guild.id, { kind, title: title.trim(), body: body.trim(), tag: kind === "event" ? "Event" : "Update", startsAt: kind === "event" ? Date.now() + when * 3600_000 : undefined });
                setTitle("");
                setBody("");
              }}
            >
              {kind === "event" ? "Schedule event" : "Post update"}
            </Button>
          </div>
        </div>
      </Card>
      <Card className="col-span-12 p-5 xl:col-span-5">
        <SectionTitle title="Invite people" hint="Creates a link anyone can use to join." />
        <Button
          variant="primary"
          icon={<Link className="size-4" />}
          onClick={async () => {
            const link = await useGuilds.getState().invite(guild.id);
            if (link) copy(link, "Invite link copied");
          }}
        >
          Create & copy invite link
        </Button>
        <p className="mt-3 text-[12px] text-fg-3">Roles, kicks and guild settings stay in the CultForge web dashboard for now.</p>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- page */

export function GuildsPage({ route }: { route: GuildRoute }) {
  return (
    <AccountGate icon={<Shield className="size-5" />} what="your guilds">
      <Guilds route={route} />
    </AccountGate>
  );
}

function Guilds({ route }: { route: GuildRoute }) {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === s.activeId));
  const servers = useServers((s) => s.servers);
  const replace = useNav((s) => s.replace);
  const connection = useUi((s) => s.connection);
  const loading = useGuilds((s) => s.loading);
  const dock = useSession((s) => s.phase !== "idle");
  const staff = guild && guild.role !== "Member";
  let tab: GuildTab = route.tab ?? "home";
  if (tab === "manage" && !staff) tab = "home";
  if (tab === "discord" && !guild?.discordSource) tab = "home";
  const channel = tab === "chat" ? (route.channel && guild?.channels.includes(route.channel) ? route.channel : guild?.channels[0]) : undefined;
  const go = (t: GuildTab, c?: string) => replace({ to: "guilds", tab: t, channel: c });

  // Keep the URL's channel in step with what's shown (first channel by default).
  useEffect(() => {
    if (tab === "chat" && channel && route.channel !== channel) replace({ to: "guilds", tab: "chat", channel });
  }, [tab, channel, route.channel, replace]);

  const title = useMemo(() => {
    switch (tab) {
      case "events":
        return { icon: <CalendarDays />, title: "Events", sub: "Plan together, RSVP, get reminded" };
      case "builds":
        return { icon: <Boxes />, title: "Builds", sub: "Modpacks the guild keeps in sync for you" };
      case "servers":
        return { icon: <ServerIcon />, title: "Servers", sub: "Join with the right build in one click" };
      case "members":
        return { icon: <Users />, title: "Members", sub: `${guild?.members ?? 0} members` };
      case "rankings":
        return { icon: <Trophy />, title: "Rankings", sub: "Who's carrying the guild" };
      case "discord":
        return { icon: <DiscordMark />, title: "Discord", sub: "The guild's Discord server, live" };
      case "manage":
        return { icon: <Settings2 />, title: "Manage", sub: "Posts, events and invites" };
      default:
        return { icon: <LayoutDashboard />, title: "Overview", sub: guild?.motto || undefined };
    }
  }, [tab, guild]);

  if (connection === "offline") {
    return <Empty className="h-full" icon={<Shield className="size-5" />} title="Guilds are offline" body="Guild builds you've installed still launch. Chat and events come back when you reconnect." />;
  }

  return (
    <div className={cn("flex h-full min-h-0", dock && "pb-[92px]")}>
      <GuildRail />
      {guild ? (
        <>
          <GuildSidebar guild={guild} tab={tab} channel={channel} go={go} />
          <section className="flex min-w-0 flex-1 flex-col">
            {tab === "chat" && channel ? (
              <ChatRoom key={`${guild.id}/${channel}`} guild={guild} channel={channel} />
            ) : tab === "chat" ? (
              <Empty className="h-full" icon={<Hash className="size-5" />} title="No text channels" body="This guild hasn't made any text channels yet." />
            ) : (
              <>
                <PageHead icon={title.icon} title={title.title} sub={title.sub} />
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={`${guild.id}-${tab}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                      {tab === "home" && <Overview guild={guild} go={go} />}
                      {tab === "events" && <EventsPage guild={guild} />}
                      {tab === "builds" && <BuildsPage guild={guild} />}
                      {tab === "servers" && (
                        <div className="mx-auto max-w-[1180px] space-y-2 px-6 py-6">
                          {servers
                            .filter((s) => s.guildId === guild.id)
                            .map((s) => (
                              <ServerRow key={s.id} server={s} />
                            ))}
                          {!servers.some((s) => s.guildId === guild.id) && <Empty icon={<ServerIcon className="size-5" />} title="No guild servers yet" />}
                        </div>
                      )}
                      {tab === "members" && <MembersPage guild={guild} />}
                      {tab === "rankings" && <RankingsPage guild={guild} />}
                      {tab === "discord" && guild.discordSource && (
                        <div className="mx-auto max-w-[720px] px-6 py-6">
                          <DiscordWidget source={guild.discordSource} title={`${guild.name} on Discord`} variant="page" />
                        </div>
                      )}
                      {tab === "manage" && staff && <ManagePage guild={guild} />}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </>
            )}
          </section>
        </>
      ) : loading ? (
        <Empty className="h-full flex-1" icon={<Spinner />} title="Loading your guilds…" />
      ) : (
        <Empty
          className="h-full flex-1"
          icon={<Shield className="size-5" />}
          title="You're not in a guild yet"
          body="Guilds share builds that stay in sync, run servers and plan events together."
          action={
            <Button variant="primary" onClick={() => useUi.getState().openModal("join-guild")}>
              Join with a code
            </Button>
          }
        />
      )}
    </div>
  );
}
