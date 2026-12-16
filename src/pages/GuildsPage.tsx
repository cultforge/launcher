import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownToLine,
  Boxes,
  CalendarDays,
  Check,
  CircleCheck,
  ChevronDown,
  Compass,
  Crown,
  Ellipsis,
  HardDriveDownload,
  Hash,
  LayoutDashboard,
  Link,
  ListRestart,
  LogOut,
  Lock,
  Megaphone,
  MessageSquare,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Server as ServerIcon,
  Settings2,
  Shield,
  Target,
  TriangleExclamationPoint,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { GuildUpdateChip, PlayButton } from "@/components/build/BuildBits";
import { DiscordMark, DiscordWidget } from "@/components/discord/DiscordWidget";
import { ChatRoom } from "@/components/guilds/ChatRoom";
import { GuildLobbyTab, JoinLobbyButton } from "@/components/guilds/GuildLobby";
import { ChannelDrawer } from "@/components/guilds/ManageContent";
import { ReleaseIcon } from "@/components/guilds/ReleaseArt";
import { ReleaseStudio } from "@/components/guilds/ReleaseStudio";
import { DiscoverHost, openDiscover, PendingInvites } from "@/components/guilds/Discover";
import { FormsCard, HotfixStrip } from "@/components/guilds/FormsHotfixes";
import { GameLog } from "@/components/guilds/GameLog";
import { GuildMissionsTab } from "@/components/guilds/GuildMissions";
import { GuildServersTab } from "@/components/guilds/GuildServers";
import { ManageConsole } from "@/components/guilds/ManageConsole";
import { MemberSheet } from "@/components/guilds/MemberSheet";
import { AccountGate } from "@/components/shell/SignIn";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { SpotlightCard } from "@/components/ui/fx";
import { Avatar, AvatarStack, Card, Chip, Empty, Input, Progress, SectionTitle, Segmented } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import { RankEmblem, tierBackdrop, XpBar } from "@/components/ui/Rank";
import { Nameplate } from "@/components/achievements/Achievements";
import { MyHeadFace } from "@/components/head/MyHead";
import { native } from "@/backend/tauri";
import type { Build, Guild, GuildMember, GuildPost, GuildRelease } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { reportLine, useGuildUpdate } from "@/lib/guildBuild";
import { ago, compact, countdown, LOADER_LABEL, size, timeOfDay } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { rankFor } from "@/lib/ranks";
import { useApp } from "@/stores/app";
import { unreadIn, useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { useNav, type GuildTab, type Route } from "@/stores/nav";
import { useEquippedTitle, useMyRank } from "@/stores/achievements";
import { useServers } from "@/stores/servers";
import { useSession } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { refreshManifest, reloadReleases } from "@/stores/guildsLive";
import { anyManage, leaveGuild, loadChannels, permsOf, rightsOf, useManage, type ChannelRec } from "@/stores/guildsManage";
import { loadLobbies, useRooms } from "@/stores/guildRooms";
import { channelBadge } from "@/lib/guildLobby";
import { toast, useUi } from "@/stores/ui";

type GuildRoute = Extract<Route, { to: "guilds" }>;

/* ------------------------------------------------------------ hall header */

function GuildCrest({ guild, size = 64, className }: { guild: Guild; size?: number; className?: string }) {
  return (
    <Cover
      hues={guild.hues}
      seed={guild.id}
      className={cn("shrink-0 rounded-[22%] ring-1 ring-white/15", className)}
      markClassName="h-[95%] right-[-5%]"
      fade={false}
      mark={!guild.icon}
    >
      <div style={{ width: size, height: size }} className="relative">
        {guild.icon ? (
          <img src={guild.icon} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="grid h-full place-items-center font-bold tracking-tight text-white drop-shadow" style={{ fontSize: size * 0.27 }}>
            {guild.tag}
          </span>
        )}
      </div>
    </Cover>
  );
}

/** Switch guild (only shown with more than one) and, tucked away, join another. */
function GuildSwitcher({ guild }: { guild: Guild }) {
  const guilds = useGuilds((s) => s.guilds);
  const chat = useGuilds((s) => s.chat);
  const lastRead = useGuilds((s) => s.lastRead);
  const setActive = useGuilds((s) => s.setActive);
  const replace = useNav((s) => s.replace);
  const others = guilds.filter((g) => g.id !== guild.id);
  return (
    <Menu
      align="start"
      width={260}
      trigger={({ toggle, open }) => (
        <button type="button" onClick={toggle} className="flex h-7 items-center gap-1 rounded-full border border-white/15 bg-black/50 pl-2.5 pr-2 text-[11.5px] text-fg-2 transition-colors hover:border-white/30 hover:text-fg" aria-label="Switch guild">
          {others.length ? `${guilds.length} guilds` : "Guild"}
          <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
        </button>
      )}
      items={[
        ...others.map((g) => ({
          label: g.name,
          icon: <span className={cn("size-2 rounded-full", g.channels.some((c) => unreadIn(chat, lastRead, g.id, c) > 0) ? "bg-accent" : "bg-white/20")} />,
          hint: `${g.tag} · ${g.members} members`,
          onSelect: () => {
            setActive(g.id);
            replace({ to: "guilds", tab: "home" });
          },
        })),
        ...(others.length ? (["sep"] as const) : []),
        { label: "Join another guild", icon: <Plus />, hint: "Paste an invite code", onSelect: () => useUi.getState().openModal("join-guild") },
        { label: "Discover guilds", icon: <Compass />, hint: "Public guilds on CultForge", onSelect: openDiscover },
      ]}
    />
  );
}

/** Main call to action: play (or install) the guild's build. */
function GuildCta({ guild }: { guild: Guild }) {
  const releases = useGuilds((s) => s.releases);
  const builds = useApp((s) => s.builds);
  const installRelease = useGuilds((s) => s.installRelease);
  const mine = releases.filter((r) => r.guildId === guild.id);
  const installed = mine.map((r) => builds.find((b) => b.id === r.buildId)).find((b): b is NonNullable<typeof b> => !!b);
  if (installed) return <PlayButton build={installed} size="lg" />;
  const r = mine[0];
  if (!r) return null;
  return (
    <Button
      size="lg"
      variant="primary"
      icon={<Play className="size-4" />}
      onClick={() => {
        const id = installRelease(r.id);
        if (id) useNav.getState().go({ to: "build", id });
      }}
    >
      Install {r.name}
    </Button>
  );
}

function HallHeader({ guild, compactBar }: { guild: Guild; compactBar: boolean }) {
  const members = useGuilds((s) => s.members);
  const perms = useManage((s) => permsOf(s, guild.id));
  const online = members.filter((m) => m.guildId === guild.id && m.presence !== "offline");
  const staff = guild.role !== "Member";
  const manage = staff || anyManage(rightsOf(perms)) || !!guild.canPublish;
  const leave = () =>
    useUi.getState().toast({
      title: `Leave ${guild.name}?`,
      body: "You'll need a new invite to come back. Guild builds you installed stay on this PC.",
      tone: "warn",
      action: { label: "Leave", run: () => void leaveGuild(guild.id) },
    });
  const invite = async () => {
    const link = await useGuilds.getState().invite(guild.id);
    if (link) copy(link, "Invite link copied");
  };
  return (
    <div className="relative shrink-0 overflow-hidden border-b border-line">
      <Cover hues={guild.hues} seed={guild.id} className={cn("transition-[height] duration-300", compactBar ? "h-[64px]" : "h-[168px]")} markClassName="h-[160%] right-[2%] opacity-60" mark={!guild.banner}>
        {guild.banner && <img src={guild.banner} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover opacity-50" />}
        <div className="absolute inset-0 bg-gradient-to-r from-black via-black/70 to-black/20" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
        <div className={cn("relative flex h-full items-end gap-4 px-6", compactBar ? "items-center py-2" : "pb-5")}>
          <GuildCrest guild={guild} size={compactBar ? 40 : 76} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={cn("truncate font-semibold tracking-tight", compactBar ? "text-[16px]" : "text-[28px] leading-tight")}>{guild.name}</span>
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10.5px] text-fg-2">{guild.tag}</span>
              {staff && (
                <span className="flex items-center gap-1 rounded-md bg-accent/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">
                  <Crown className="size-3" /> {guild.role}
                </span>
              )}
              <GuildSwitcher guild={guild} />
            </div>
            {!compactBar && (
              <>
                {guild.motto && <div className="mt-1 max-w-[70ch] truncate text-[13px] text-fg-2">{guild.motto}</div>}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-fg-3">
                  {guild.xpNext > 0 && (
                    <span className="flex items-center gap-2">
                      <Ring value={guild.xp / guild.xpNext} size={22} stroke={3}>
                        <span className="text-[8.5px] font-bold">{guild.level}</span>
                      </Ring>
                      Guild level {guild.level}
                    </span>
                  )}
                  <span>{guild.members} members</span>
                  <span className="flex items-center gap-1.5 text-ok">
                    <span className="size-1.5 rounded-full bg-ok" /> {online.length} online
                  </span>
                  <AvatarStack people={online} size={20} max={7} />
                  <span>Founded {new Date(guild.founded).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</span>
                </div>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!compactBar && <GuildCta guild={guild} />}
            <JoinLobbyButton guild={guild} size={compactBar ? "sm" : "lg"} />
            <Button size={compactBar ? "sm" : "lg"} variant="secondary" icon={<UserPlus className="size-4" />} onClick={() => void invite()}>
              Invite
            </Button>
            <Menu
              trigger={({ toggle, open }) => (
                <IconButton label="Guild options" onClick={toggle} active={open} className={cn("rounded-xl border border-line-2 bg-black/40", compactBar ? "size-8" : "size-11")}>
                  <Ellipsis className="size-4" />
                </IconButton>
              )}
              items={[
                { label: "Copy guild ID", icon: <Hash />, onSelect: () => copy(guild.id, "Guild ID copied") },
                ...(manage ? [{ label: "Manage guild", icon: <Settings2 />, onSelect: () => useNav.getState().replace({ to: "guilds", tab: "manage" }) }] : []),
                { label: "Discover guilds", icon: <Compass />, onSelect: openDiscover },
                ...(perms.owner ? [] : ["sep" as const, { label: "Leave guild", icon: <LogOut />, danger: true, onSelect: leave }]),
              ]}
            />
          </div>
        </div>
      </Cover>
    </div>
  );
}

/* ---------------------------------------------------------------- tab bar */

function HallTabs({ guild, tab, go }: { guild: Guild; tab: GuildTab; go: (tab: GuildTab, channel?: string) => void }) {
  const posts = useGuilds((s) => s.posts);
  const releases = useGuilds((s) => s.releases);
  const builds = useApp((s) => s.builds);
  const servers = useServers((s) => s.servers);
  const chat = useGuilds((s) => s.chat);
  const lastRead = useGuilds((s) => s.lastRead);
  const perms = useManage((s) => permsOf(s, guild.id));
  const staff = guild.role !== "Member" || anyManage(rightsOf(perms)) || !!guild.canPublish;
  const now = Date.now();
  const upcoming = posts.filter((p) => p.guildId === guild.id && p.kind === "event" && (p.startsAt ?? 0) > now).length;
  const updates = releases
    .filter((r) => r.guildId === guild.id)
    .map((r) => builds.find((b) => b.id === r.buildId))
    .filter((b) => b && b.kind === "guild" && ((b.releaseVersion && releases.find((r) => r.buildId === b.id)?.version !== b.releaseVersion) || b.guildSync?.missing || b.guildSync?.changed)).length;
  const online = servers.filter((s) => s.guildId === guild.id && s.status === "online").length;
  const info = useGuilds((s) => s.channelInfo);
  const unread = guild.channels.reduce((a, c) => a + channelBadge(info[`${guild.id}/${c}`], unreadIn(chat, lastRead, guild.id, c), false).count, 0);
  const lobbies = useRooms((s) => s.lobbies[guild.id]);
  const lobbyOff = useRooms((s) => !!s.unavailable[guild.id]);
  const inLobbies = lobbies?.reduce((a, l) => a + l.members.length, 0) ?? 0;
  const tabs: { id: GuildTab; label: string; icon: ReactNode; badge?: number | string; tone?: "accent" | "info" }[] = [
    { id: "home", label: "Hall", icon: <LayoutDashboard /> },
    { id: "chat", label: "Chat", icon: <MessageSquare />, badge: tab === "chat" ? undefined : unread || undefined, tone: "accent" },
    ...(lobbyOff ? [] : [{ id: "lobby" as const, label: "Lobby", icon: <Users />, badge: inLobbies || undefined }]),
    { id: "events", label: "Events", icon: <CalendarDays />, badge: upcoming || undefined },
    { id: "builds", label: "Builds", icon: <Boxes />, badge: updates ? `${updates} update${updates > 1 ? "s" : ""}` : undefined, tone: "info" },
    { id: "servers", label: "Servers", icon: <ServerIcon />, badge: online || undefined },
    { id: "missions", label: "Missions", icon: <Target /> },
    { id: "members", label: "Members", icon: <Users /> },
    { id: "rankings", label: "Rankings", icon: <Trophy /> },
    ...(guild.discordSource ? [{ id: "discord" as const, label: "Discord", icon: <DiscordMark /> }] : []),
    ...(staff ? [{ id: "manage" as const, label: "Manage", icon: <Settings2 /> }] : []),
  ];
  return (
    <nav aria-label="Guild sections" className="flex h-11 shrink-0 items-stretch gap-1 overflow-x-auto border-b border-line px-4">
      {tabs.map((t) => {
        const on = tab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => go(t.id)}
            aria-current={on ? "page" : undefined}
            className={cn("relative flex shrink-0 items-center gap-2 px-3 text-[13px] transition-colors", on ? "text-fg" : "text-fg-3 hover:text-fg-2")}
          >
            <span className="[&>svg]:size-[15px]">{t.icon}</span>
            {t.label}
            {t.badge ? (
              <span className={cn("grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[10.5px] font-bold tabular", t.tone === "accent" ? "bg-accent text-accent-ink" : t.tone === "info" ? "bg-info/20 text-info" : "bg-white/10 text-fg-2")}>
                {t.badge}
              </span>
            ) : null}
            {on && <motion.span layoutId="guild-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ duration: 0.2 }} />}
          </button>
        );
      })}
    </nav>
  );
}

/* -------------------------------------------------------------- channels */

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
      {active && <motion.span layoutId="guild-nav" className="absolute inset-0 rounded-lg bg-white/[0.08]" transition={{ duration: 0.2 }} />}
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

function ChannelList({ guild, channel, go }: { guild: Guild; channel?: string; go: (tab: GuildTab, channel?: string) => void }) {
  const chat = useGuilds((s) => s.chat);
  const lastRead = useGuilds((s) => s.lastRead);
  const info = useGuilds((s) => s.channelInfo);
  const perms = useManage((s) => permsOf(s, guild.id));
  const recs = useManage((s) => s.channels[guild.id]);
  const [edit, setEdit] = useState<ChannelRec | "new" | null>(null);
  const canCreate = rightsOf(perms).channels;
  const open = (name: string | "new") => {
    if (name === "new") return setEdit("new");
    const hit = (recs ?? []).find((r) => r.name === name);
    if (hit) return setEdit(hit);
    void loadChannels(guild.id).then(() => {
      const r = useManage.getState().channels[guild.id]?.find((x) => x.name === name);
      if (r) setEdit(r);
    });
  };
  const me = useSocial((s) => s.me);
  const rank = useMyRank();
  const title = useEquippedTitle();
  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-r border-line">
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        <div className="flex items-center px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">
          <span className="flex-1">Text channels</span>
          {canCreate && (
            <button type="button" onClick={() => open("new")} aria-label="Create channel" title="Create channel" className="grid size-5 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg">
              <Plus className="size-3.5" />
            </button>
          )}
        </div>
        <div className="space-y-0.5">
          {guild.channels.map((c) => {
            const meta = info[`${guild.id}/${c}`];
            const b = channelBadge(meta, unreadIn(chat, lastRead, guild.id, c), channel === c);
            return (
              <div key={c} className="group/ch relative">
                <NavItem icon={meta && !meta.canPost ? <Lock /> : <Hash />} label={c} active={channel === c} badge={b.count ? (b.mention ? `@${b.count}` : b.count) : undefined} tone="accent" muted={!b.count} onClick={() => go("chat", c)} />
                {(meta?.canManage || canCreate) && (
                  <button type="button" onClick={() => open(c)} aria-label={`Edit #${c}`} title="Edit channel" className="absolute right-1.5 top-1.5 hidden size-5 place-items-center rounded bg-ink-2 text-fg-3 hover:text-fg group-hover/ch:grid">
                    <Settings2 className="size-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          {!guild.channels.length && <div className="px-2.5 py-1 text-[12px] text-fg-4">No text channels yet.</div>}
        </div>
      </div>
      <button type="button" onClick={() => useNav.getState().go({ to: "space" })} className="flex items-center gap-2.5 border-t border-line px-3 py-2.5 text-left hover:bg-white/[0.03]">
        <MyHeadFace size={30} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-semibold">{me.name}</span>
          <span className="block truncate text-[10.5px]" style={{ color: rank.rank.tier.accent }}>
            {title.name} · Lv {rank.rank.level}
          </span>
        </span>
        <RankEmblem rank={rank.rank} size={22} animated={false} />
      </button>
      <ChannelDrawer guild={guild} ch={edit} onClose={() => setEdit(null)} />
    </aside>
  );
}

/* ------------------------------------------------------------------ hall */

function PageHead({ icon, title, sub, action }: { icon: ReactNode; title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-center gap-2.5">
      <span className="text-fg-3 [&>svg]:size-[18px]">{icon}</span>
      <span className="text-[16px] font-semibold tracking-tight">{title}</span>
      {sub && <span className="truncate text-[12.5px] text-fg-3">{sub}</span>}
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
    <Card className={cn("overflow-hidden", past && "opacity-60")}>
      <div className="flex items-stretch">
        <div className={cn("flex w-[92px] shrink-0 flex-col items-center justify-center border-r border-line py-4", soon ? "bg-accent/[0.08]" : "bg-ink-2/60")}>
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
    </Card>
  );
}

/** What's live right now: servers up, members online, the next event. */
function LiveStrip({ guild, go }: { guild: Guild; go: (t: GuildTab, c?: string) => void }) {
  const allServers = useServers((s) => s.servers);
  const servers = allServers.filter((x) => x.guildId === guild.id);
  const allMembers = useGuilds((s) => s.members);
  const members = allMembers.filter((m) => m.guildId === guild.id);
  const posts = useGuilds((s) => s.posts);
  const now = useNow(1000);
  const next = posts.filter((p) => p.guildId === guild.id && p.kind === "event" && (p.startsAt ?? 0) > now).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0];
  const up = servers.filter((s) => s.status === "online");
  const players = up.reduce((a, s) => a + (s.players ?? 0), 0);
  const playing = members.filter((m) => m.presence === "playing");
  const online = members.filter((m) => m.presence !== "offline");
  const c = next ? countdown(next.startsAt ?? now, now) : null;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <button type="button" onClick={() => go("servers")} className="flex items-center gap-3 rounded-2xl border border-line bg-ink-1 p-4 text-left transition-colors hover:border-line-2">
        <span className={cn("grid size-10 place-items-center rounded-xl", up.length ? "bg-ok/15 text-ok" : "bg-white/5 text-fg-4")}>
          <ServerIcon className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">Servers</span>
          <span className="block truncate text-[15px] font-semibold">{up.length ? `${up.length} up · ${players} playing` : servers.length ? "All offline" : "None yet"}</span>
        </span>
      </button>
      <button type="button" onClick={() => go("members")} className="flex items-center gap-3 rounded-2xl border border-line bg-ink-1 p-4 text-left transition-colors hover:border-line-2">
        <AvatarStack people={online} size={28} max={4} />
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">Online</span>
          <span className="block truncate text-[15px] font-semibold">
            {online.length} member{online.length === 1 ? "" : "s"}
            {playing.length ? <span className="font-normal text-fg-3"> · {playing.length} in game</span> : null}
          </span>
        </span>
      </button>
      <button type="button" onClick={() => go("events")} className={cn("flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors", next && (next.startsAt ?? 0) - now < 86_400_000 ? "border-accent/40 bg-accent/[0.05]" : "border-line bg-ink-1 hover:border-line-2")}>
        <span className="grid size-10 place-items-center rounded-xl bg-accent/15 text-accent">
          <CalendarDays className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">Next event</span>
          <span className="block truncate text-[15px] font-semibold">{next ? next.title : "Nothing planned"}</span>
          {next && c && <span className="block text-[11.5px] text-fg-3 tabular">in {c.days ? `${c.days}d ${c.hours}h` : `${c.hours}h ${String(c.minutes).padStart(2, "0")}m`} · {next.going ?? 0} going</span>}
        </span>
      </button>
    </div>
  );
}

/** News, releases and events in one timeline. */
function ActivityFeed({ guild }: { guild: Guild }) {
  const posts = useGuilds((s) => s.posts);
  const releases = useGuilds((s) => s.releases);
  const items = [
    ...posts.filter((p) => p.guildId === guild.id && !p.pinned).map((p) => ({ id: p.id, at: p.at, kind: p.kind, title: p.title, body: p.body, by: p.author })),
    ...releases.filter((r) => r.guildId === guild.id).map((r) => ({ id: r.id, at: r.publishedAt, kind: "release" as const, title: `${r.name} ${r.version} released`, body: r.changelog.slice(0, 2).join(" · "), by: "" })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
  const icon = { news: <Megaphone className="size-3.5" />, event: <CalendarDays className="size-3.5" />, release: <Boxes className="size-3.5" /> };
  const tone = { news: "text-fg-2 bg-white/[0.06]", event: "text-accent bg-accent/15", release: "text-info bg-info/15" };
  return (
    <Card className="p-2">
      <div className="px-3 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Activity</div>
      <ol className="relative">
        {items.map((it, i) => (
          <li key={it.id} className="relative flex gap-3 rounded-xl px-3 py-2.5">
            {i < items.length - 1 && <span className="absolute bottom-0 left-[26px] top-9 w-px bg-line" />}
            <span className={cn("relative grid size-7 shrink-0 place-items-center rounded-full", tone[it.kind])}>{icon[it.kind]}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="truncate text-[13.5px] font-medium">{it.title}</span>
                <span className="ml-auto shrink-0 text-[11px] text-fg-4">{ago(it.at)}</span>
              </div>
              {it.body && <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-fg-3">{it.body}</p>}
              {it.by && <div className="mt-1 text-[11px] text-fg-4">{it.by}</div>}
            </div>
          </li>
        ))}
        {!items.length && <li className="px-3 py-5 text-[13px] text-fg-3">Nothing has happened yet.</li>}
      </ol>
    </Card>
  );
}

/** Your place in the guild, as a nameplate, plus the top five. */
function Standing({ guild, go }: { guild: Guild; go: (t: GuildTab) => void }) {
  const members = useGuilds((s) => s.members);
  const me = useSocial((s) => s.me);
  const myRank = useMyRank();
  const title = useEquippedTitle();
  const ranked = members.filter((m) => m.guildId === guild.id).sort((a, b) => b.xp - a.xp);
  const mine = ranked.findIndex((m) => m.me);
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Standing</span>
        <button type="button" className="text-[12px] text-fg-3 hover:text-fg" onClick={() => go("rankings")}>
          Rankings
        </button>
      </div>
      <Nameplate name={me.name} rank={myRank} title={title} size="sm" head={<MyHeadFace size={30} />} right={mine >= 0 ? <span className="text-[18px] font-semibold tabular text-fg-2">#{mine + 1}</span> : undefined} />
      <div className="mt-3 space-y-1">
        {ranked.slice(0, 5).map((m, i) => {
          const r = rankFor(m.xp);
          return (
            <div key={m.id} className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5", m.me && "bg-accent/[0.07]")}>
              <span className={cn("w-4 text-center text-[12px] font-semibold tabular", i === 0 ? "text-[#ffd65c]" : i === 1 ? "text-[#dfe6ef]" : i === 2 ? "text-[#e7a56d]" : "text-fg-4")}>{i + 1}</span>
              <Avatar name={m.name} hue={m.hue} src={m.avatar} size={24} />
              <span className="min-w-0 flex-1 truncate text-[12.5px]">{m.name}</span>
              <RankEmblem rank={r.rank} size={20} animated={false} />
              <span className="w-12 text-right text-[11.5px] text-fg-3 tabular">{compact(m.xp)}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** Discord-style member list, online first, grouped by role. */
function MemberColumn({ guild }: { guild: Guild }) {
  const allMembers = useGuilds((s) => s.members);
  const members = allMembers.filter((m) => m.guildId === guild.id);
  const groups: [string, GuildMember[]][] = [
    ["Leader", members.filter((m) => m.role === "Leader" && m.presence !== "offline")],
    ["Officers", members.filter((m) => m.role === "Officer" && m.presence !== "offline")],
    ["Online", members.filter((m) => m.role === "Member" && m.presence !== "offline")],
    ["Offline", members.filter((m) => m.presence === "offline")],
  ];
  return (
    <div className="space-y-4">
      {groups
        .filter(([, l]) => l.length)
        .map(([label, list]) => (
          <div key={label}>
            <div className="mb-1 px-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">
              {label} · {list.length}
            </div>
            {list.map((m) => {
              const r = rankFor(m.xp);
              return (
                <div key={m.id} className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]", m.presence === "offline" && "opacity-45")}>
                  <Avatar name={m.name} hue={m.hue} src={m.avatar} size={28} presence={m.presence} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium">{m.name}</span>
                    <span className="block truncate text-[10.5px]" style={{ color: r.rank.tier.accent }}>
                      {r.rank.title}
                    </span>
                  </span>
                  <RankEmblem rank={r.rank} size={18} animated={false} />
                </div>
              );
            })}
          </div>
        ))}
    </div>
  );
}

function Hall({ guild, go }: { guild: Guild; go: (t: GuildTab, c?: string) => void }) {
  const posts = useGuilds((s) => s.posts);
  const releases = useGuilds((s) => s.releases);
  const pinned = posts.find((p) => p.guildId === guild.id && p.pinned);
  const events = posts.filter((p) => p.guildId === guild.id && p.kind === "event" && (p.startsAt ?? 0) > Date.now()).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0));
  return (
    <div className="mx-auto grid max-w-[2000px] gap-5 px-6 py-6 min-[1700px]:grid-cols-[minmax(0,1fr)_260px]">
      <div className="min-w-0 space-y-5">
        <LiveStrip guild={guild} go={go} />
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 space-y-5 xl:col-span-8">
            {pinned && (
              <Card className="relative overflow-hidden p-6">
                <div className="absolute inset-y-0 left-0 w-1 bg-accent" />
                <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-accent">
                  <Pin className="size-3.5" /> Pinned{pinned.tag ? ` · ${pinned.tag}` : ""}
                </div>
                <h2 className="mt-2 text-[22px] font-semibold tracking-tight">{pinned.title}</h2>
                <p className="selectable mt-2 max-w-[70ch] whitespace-pre-line text-[14px] leading-relaxed text-fg-2">{pinned.body}</p>
                <div className="mt-4 flex items-center gap-2 text-[12px] text-fg-3">
                  <Avatar name={pinned.author} hue={30} size={20} /> {pinned.author} · {ago(pinned.at)}
                </div>
              </Card>
            )}
            {events.length > 0 && (
              <div>
                <SectionTitle
                  title="Coming up"
                  action={
                    <Button size="xs" variant="ghost" onClick={() => go("events")}>
                      All events
                    </Button>
                  }
                />
                <div className="space-y-3">
                  {events.slice(0, 2).map((e) => (
                    <EventCard key={e.id} post={e} />
                  ))}
                </div>
              </div>
            )}
            <ActivityFeed guild={guild} />
          </div>
          <div className="col-span-12 space-y-5 xl:col-span-4">
            <Standing guild={guild} go={go} />
            <FormsCard guild={guild} />
            <GameLog guild={guild} compact title="On the servers" />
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
            <Card className="p-4">
              <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Channels</div>
              <div className="space-y-0.5">
                {guild.channels.slice(0, 6).map((c) => (
                  <button key={c} type="button" onClick={() => go("chat", c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-fg-2 hover:bg-white/[0.04] hover:text-fg">
                    <Hash className="size-3.5 text-fg-3" /> {c}
                    {guild.topics?.[c] && <span className="ml-auto truncate pl-2 text-[11px] text-fg-4">{guild.topics[c]}</span>}
                  </button>
                ))}
              </div>
            </Card>
            {guild.discordSource && <DiscordWidget source={guild.discordSource} title={`${guild.tag} Discord`} />}
          </div>
        </div>
      </div>
      <aside className="hidden min-[1700px]:block">
        <div className="sticky top-6 rounded-2xl border border-line bg-ink-1 p-2">
          <MemberColumn guild={guild} />
        </div>
      </aside>
    </div>
  );
}

function ReleaseMini({ r }: { r: GuildRelease }) {
  const build = useApp((s) => s.builds.find((b) => b.id === r.buildId));
  const job = useBuildJob(build?.id);
  const u = useGuildUpdate(build);
  return (
    <div className="flex items-center gap-3">
      <ReleaseIcon release={r} size={36} />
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
      <PageHead icon={<CalendarDays />} title="Events" sub="Plan together, RSVP, get reminded" />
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

/** Live install/repair status under a release, or what the last run did. */
function SyncStatus({ build }: { build: Build }) {
  const job = useBuildJob(build.id);
  const report = build.guildReport;
  if (job) {
    return (
      <div className="mt-3 flex items-center gap-2 text-[11.5px] text-fg-3" aria-live="polite">
        <Spinner className="size-3 text-accent" />
        <span className="truncate">{job.detail || "Working…"}</span>
      </div>
    );
  }
  if (!report) return null;
  const bad = report.failed.length > 0;
  return (
    <button
      type="button"
      onClick={() => useNav.getState().go({ to: "build", id: build.id })}
      className={cn("mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] transition-colors", bad ? "bg-warn/[0.08] text-warn hover:bg-warn/[0.12]" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2")}
      title={bad ? "See which files and why" : undefined}
    >
      {bad ? <TriangleExclamationPoint className="size-3.5 shrink-0" /> : <CircleCheck className="size-3.5 shrink-0 text-ok" />}
      <span className="min-w-0 flex-1 truncate">{reportLine(report)}</span>
      <span className="shrink-0 text-fg-4">{ago(report.at)}</span>
    </button>
  );
}

function ReleaseCard({ r, guild, onStudio }: { r: GuildRelease; guild: Guild; onStudio: (releaseId?: string) => void }) {
  const build = useApp((s) => s.builds.find((b) => b.id === r.buildId));
  const installRelease = useGuilds((s) => s.installRelease);
  const job = useBuildJob(build?.id);
  const u = useGuildUpdate(build);
  const busy = !!job || build?.status === "installing" || build?.status === "syncing";
  const notReady = !build && r.installable === false;
  const editorItems = guild.canPublish
    ? [
        { label: "Publish an update", icon: <Rocket />, hint: "Release studio", onSelect: () => onStudio(r.id) },
        ...(native ? [{ label: "Rebuild file list", icon: <ListRestart />, hint: "Ask the server to regenerate it", onSelect: () => void refreshList(r) }] : []),
      ]
    : [];
  return (
    <SpotlightCard className="flex h-full flex-col">
      <Cover hues={r.hues} seed={r.id} className="h-36 shrink-0" markClassName="h-[110%] right-[4%]">
        <div className="flex h-full flex-col justify-between p-4">
          <div className="flex items-center gap-1.5">
            <Chip className="h-5 bg-black/50" icon={<Shield className="size-3" />}>
              Guild build <Lock className="size-2.5 opacity-70" />
            </Chip>
            {r.draft && (
              <Chip className="h-5 bg-black/50" tone="warn">
                Draft
              </Chip>
            )}
            {build && <GuildUpdateChip build={build} className="h-5" />}
          </div>
          <div className="pr-14">
            <div className="truncate text-[18px] font-semibold tracking-tight">{r.name}</div>
            <div className="truncate text-[12px] text-fg-2">
              {LOADER_LABEL[r.loader]} {r.mc} · {r.mods} mods
            </div>
          </div>
        </div>
      </Cover>
      <div className="relative flex flex-1 flex-col p-4">
        <ReleaseIcon release={r} size={48} className="absolute -top-7 right-4 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.9)] ring-2 ring-black" />
        <div className="flex items-baseline justify-between gap-2 pr-14">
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
        {u.needed && !busy && (
          <div className="mt-3 rounded-lg border border-info/25 bg-info/[0.07] px-2.5 py-1.5 text-[11.5px] text-info">
            {u.behind ? `You have ${build?.releaseVersion}.` : ""} {u.missing ? `${u.missing} file${u.missing > 1 ? "s" : ""} missing on this PC.` : ""} {u.changed ? `${u.changed} changed.` : ""}
          </div>
        )}
        {build && <SyncStatus build={build} />}
        {notReady && (
          <div className="mt-3 rounded-lg border border-line bg-white/[0.03] px-2.5 py-1.5 text-[11.5px] text-fg-3">
            The guild hasn't generated a file list for this build yet{guild.canPublish ? "." : ". Ask an officer to refresh it."}
          </div>
        )}
        <div className="mt-4 flex items-center gap-2">
          {build ? (
            <>
              <PlayButton build={build} size="lg" className="min-w-0 flex-1" />
              {!busy && (
                <IconButton label="Check files & repair" side="top" onClick={() => installRelease(r.id, { reinstall: true })} className="size-11 shrink-0 rounded-xl border border-line-2">
                  <RefreshCw className="size-4" />
                </IconButton>
              )}
            </>
          ) : (
            <Button
              size="lg"
              variant="primary"
              className="w-full"
              disabled={notReady}
              icon={<ArrowDownToLine className="size-4" />}
              onClick={() => {
                const id = installRelease(r.id);
                if (id) useNav.getState().go({ to: "build", id });
              }}
            >
              Install
            </Button>
          )}
          {editorItems.length > 0 && (
            <Menu
              trigger={({ toggle, open }) => (
                <IconButton label="Release options" onClick={toggle} active={open} className="size-11 shrink-0 rounded-xl border border-line-2">
                  <Ellipsis className="size-4" />
                </IconButton>
              )}
              items={editorItems}
            />
          )}
        </div>
        <div className="mt-2.5 flex min-h-4 items-center justify-between text-[11px] text-fg-4">
          <span>{r.files ? `${r.files} files` : `${r.mods} mods`}</span>
          {!build && r.sizeKnown !== false && r.sizeMB > 0 && (
            <span className="flex items-center gap-1 tabular" title="Download size">
              <HardDriveDownload className="size-3" /> {size(r.sizeMB)}
            </span>
          )}
          {build && <span>On this PC</span>}
        </div>
      </div>
    </SpotlightCard>
  );
}

async function refreshList(r: GuildRelease) {
  try {
    await refreshManifest(r.guildId, r.id);
    await reloadReleases(r.guildId);
    toast({ title: `${r.name}: file list rebuilt`, tone: "ok", image: r.icon });
  } catch (e) {
    toast({ title: "Couldn't rebuild the file list", body: e instanceof Error ? e.message : String(e), tone: "bad" });
  }
}

function BuildsPage({ guild }: { guild: Guild }) {
  const releases = useGuilds((s) => s.releases);
  const mine = releases.filter((r) => r.guildId === guild.id);
  const [studio, setStudio] = useState<{ releaseId?: string } | null>(null);
  return (
    <div className="mx-auto max-w-[1180px] px-6 py-6">
      <PageHead
        icon={<Boxes />}
        title="Builds"
        sub="Install once. When the guild publishes a new release, or files go missing, you'll see Update here and on Play."
        action={
          guild.canPublish ? (
            <Button size="sm" variant="secondary" icon={<Rocket className="size-3.5" />} onClick={() => setStudio({})}>
              Release studio
            </Button>
          ) : undefined
        }
      />
      <HotfixStrip guild={guild} />
      {mine.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] items-stretch gap-4">
          {mine.map((r) => (
            <ReleaseCard key={r.id} r={r} guild={guild} onStudio={(releaseId) => setStudio({ releaseId })} />
          ))}
        </div>
      ) : (
        <Card>
          <Empty
            icon={<Boxes className="size-5" />}
            title="No builds published yet"
            body={guild.canPublish ? "Put a build together for the whole guild in the Release studio: start from one of your builds or pick mods from Modrinth there." : "When the guild publishes a build, it shows up here."}
            action={
              guild.canPublish ? (
                <Button size="sm" variant="primary" icon={<Rocket className="size-3.5" />} onClick={() => setStudio({})}>
                  Open Release studio
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}
      {guild.canPublish && <ReleaseStudio open={!!studio} guild={guild} releaseId={studio?.releaseId} onClose={() => setStudio(null)} />}
    </div>
  );
}

/* --------------------------------------------------------- members/rankings */

function MembersPage({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const [q, setQ] = useState("");
  const [role, setRole] = useState<"all" | "staff" | "online">("all");
  const [open, setOpen] = useState<GuildMember | null>(null);
  const list = members
    .filter((m) => m.guildId === guild.id)
    .filter((m) => (role === "staff" ? m.role !== "Member" : role === "online" ? m.presence !== "offline" : true))
    .filter((m) => m.name.toLowerCase().includes(q.toLowerCase()))
    .sort(
      (a, b) =>
        ["Leader", "Officer", "Member"].indexOf(a.role) - ["Leader", "Officer", "Member"].indexOf(b.role) ||
        Number(a.presence === "offline") - Number(b.presence === "offline") ||
        b.xp - a.xp,
    );
  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      <PageHead
        icon={<Users />}
        title="Members"
        sub={`${guild.members} in the guild`}
        action={
          <div className="flex items-center gap-3">
            <Input icon={<Search className="size-3.5" />} placeholder="Find a member" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="w-[240px] h-8" />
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
        }
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
        {list.map((m) => {
          const r = rankFor(m.xp);
          const t = r.rank.tier;
          return (
            <button
              type="button"
              key={m.id}
              onClick={() => setOpen(m)}
              className={cn("relative overflow-hidden rounded-2xl border p-3.5 text-left transition-[filter] hover:brightness-125", m.presence === "offline" && "opacity-60")}
              style={{ background: `${tierBackdrop(t)}, var(--color-ink-1)`, borderColor: `color-mix(in oklab, ${t.accent} 22%, transparent)` }}
            >
              <div className="flex items-center gap-3">
                <Avatar name={m.name} hue={m.hue} src={m.avatar} size={40} presence={m.presence} square />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold">{m.name}</span>
                    {m.me && <span className="text-[11px] text-fg-3">(you)</span>}
                    {m.role !== "Member" && (m.role === "Leader" ? <Crown className="size-3.5 text-accent" /> : <Shield className="size-3.5 text-fg-2" />)}
                  </div>
                  <div className="truncate text-[11.5px]" style={{ color: t.accent }}>
                    {r.rank.title} · {t.role}
                  </div>
                </div>
                <RankEmblem rank={r.rank} size={38} animated={false} />
              </div>
              <div className="mt-3 flex items-center gap-2">
                <XpBar p={r} className="h-1 flex-1" />
                <span className="text-[10.5px] text-fg-4 tabular">Lv {r.rank.level}</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-fg-4">
                <span>{m.role}</span>
                <span>Joined {ago(m.joinedAt)}</span>
              </div>
            </button>
          );
        })}
      </div>
      {!list.length && <Empty icon={<Users className="size-5" />} title="Nobody matches" />}
      <MemberSheet guild={guild} member={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function RankingsPage({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const ranked = members
    .filter((m) => m.guildId === guild.id)
    .map((m) => ({ ...m, score: m.xp }))
    .sort((a, b) => b.score - a.score);
  const podium = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
  return (
    <div className="mx-auto max-w-[1100px] px-6 py-6">
      <PageHead
        icon={<Trophy />}
        title="Rankings"
        sub="XP from playtime, events and contributions · 100 levels across ten tiers, Wood to Mythforged"
      />
      {podium.length > 0 && (
        <div className="mb-5 grid grid-cols-3 items-end gap-4">
          {podium.map((m) => {
            const place = ranked.indexOf(m) + 1;
            const r = rankFor(m.score);
            const medal = ["#ffd65c", "#dfe6ef", "#e7a56d"][place - 1];
            return (
              <div
                key={m.id}
                className={cn("relative flex flex-col items-center overflow-hidden rounded-2xl border p-5 text-center", place === 1 && "pb-8")}
                style={{ background: `${tierBackdrop(r.rank.tier)}, var(--color-ink-1)`, borderColor: `color-mix(in oklab, ${medal} 35%, transparent)` }}
              >
                <div className="relative">
                  <Avatar name={m.name} hue={m.hue} src={m.avatar} size={place === 1 ? 64 : 52} square />
                  <span className="absolute -bottom-1.5 -right-1.5 grid size-6 place-items-center rounded-full text-[11px] font-bold text-black ring-4 ring-ink-1" style={{ background: medal }}>
                    {place}
                  </span>
                </div>
                <div className="mt-3 text-[14px] font-semibold">{m.name}</div>
                <div className="mt-2">
                  <RankEmblem rank={r.rank} size={place === 1 ? 52 : 40} glow={place === 1} />
                </div>
                <div className="mt-1 text-[12px]" style={{ color: r.rank.tier.accent }}>
                  {r.rank.title}
                </div>
                <div className="text-[12px] text-fg-3 tabular">{compact(m.score)} XP</div>
              </div>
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
              <span className="flex w-36 items-center gap-1.5 text-[12px]" style={{ color: r.rank.tier.accent }}>
                <RankEmblem rank={r.rank} size={20} animated={false} /> <span className="truncate">{r.rank.title}</span>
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

/* -------------------------------------------------------------------- page */

export function GuildsPage({ route }: { route: GuildRoute }) {
  return (
    <AccountGate icon={<Shield className="size-5" />} what="your guilds">
      <Guilds route={route} />
    </AccountGate>
  );
}

/** Shown only when you're in no guild: join with a code or browse. */
function NoGuild() {
  return (
    <div className="grid h-full place-items-center p-8">
      <div className="w-full max-w-[560px] text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-line-2 bg-ink-2 text-accent">
          <Shield className="size-6" />
        </div>
        <h2 className="mt-5 text-[26px] font-semibold tracking-tight">You're not in a guild yet</h2>
        <p className="mx-auto mt-2 max-w-[48ch] text-[13.5px] leading-relaxed text-fg-3">
          Guilds share builds that stay in sync, run servers, plan events and chat together. Ask a guild for an invite code, or find one to join.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button size="lg" variant="primary" icon={<Link className="size-4" />} onClick={() => useUi.getState().openModal("join-guild")}>
            Join with a code
          </Button>
          <Button size="lg" variant="secondary" icon={<Compass className="size-4" />} onClick={openDiscover}>
            Discover guilds
          </Button>
        </div>
        <div className="mx-auto mt-8 max-w-[420px]">
          <PendingInvites />
        </div>
      </div>
      <DiscoverHost />
    </div>
  );
}

function Guilds({ route }: { route: GuildRoute }) {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === s.activeId));
  const perms = useManage((s) => permsOf(s, guild?.id ?? ""));
  const replace = useNav((s) => s.replace);
  const connection = useUi((s) => s.connection);
  const loading = useGuilds((s) => s.loading);
  const dock = useSession((s) => s.phase !== "idle");
  const staff = !!guild && (guild.role !== "Member" || anyManage(rightsOf(perms)) || !!guild.canPublish);
  let tab: GuildTab = route.tab ?? "home";
  if (tab === "manage" && !staff) tab = "home";
  if (tab === "discord" && !guild?.discordSource) tab = "home";
  const channel = tab === "chat" ? (route.channel && guild?.channels.includes(route.channel) ? route.channel : guild?.channels[0]) : undefined;
  const go = (t: GuildTab, c?: string) => replace({ to: "guilds", tab: t, channel: c });

  // Keep the URL's channel in step with what's shown (first channel by default).
  useEffect(() => {
    if (tab === "chat" && channel && route.channel !== channel) replace({ to: "guilds", tab: "chat", channel });
  }, [tab, channel, route.channel, replace]);

  // Lobby counts for the tab and whether this API has lobbies at all.
  const gid = guild?.id;
  useEffect(() => {
    if (gid) void loadLobbies(gid);
  }, [gid]);

  if (connection === "offline") {
    return <Empty className="h-full" icon={<Shield className="size-5" />} title="Guilds are offline" body="Guild builds you've installed still launch. Chat and events come back when you reconnect." />;
  }
  if (!guild) return loading ? <Empty className="h-full" icon={<Spinner />} title="Loading your guilds…" /> : <NoGuild />;

  return (
    <div className={cn("flex h-full min-h-0 flex-col", dock && "pb-[92px]")}>
      <HallHeader guild={guild} compactBar={tab === "chat" || tab === "lobby" || tab === "manage"} />
      <DiscoverHost />
      <HallTabs guild={guild} tab={tab} go={go} />
      {tab === "chat" ? (
        <div className="flex min-h-0 flex-1">
          <ChannelList guild={guild} channel={channel} go={go} />
          <section className="flex min-w-0 flex-1 flex-col">
            {channel ? (
              <ChatRoom key={`${guild.id}/${channel}`} guild={guild} channel={channel} />
            ) : (
              <Empty className="h-full" icon={<Hash className="size-5" />} title="No text channels" body="This guild hasn't made any text channels yet." />
            )}
          </section>
        </div>
      ) : tab === "lobby" ? (
        <div className="min-h-0 flex-1">
          <GuildLobbyTab key={guild.id} guild={guild} />
        </div>
      ) : tab === "manage" && staff ? (
        <div className="min-h-0 flex-1">
          <ManageConsole key={guild.id} guild={guild} />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={`${guild.id}-${tab}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
              {tab === "home" && <Hall guild={guild} go={go} />}
              {tab === "events" && <EventsPage guild={guild} />}
              {tab === "builds" && <BuildsPage guild={guild} />}
              {tab === "servers" && <GuildServersTab guild={guild} onManage={rightsOf(perms).editor ? () => go("manage") : undefined} />}
              {tab === "missions" && <GuildMissionsTab guild={guild} />}
              {tab === "members" && <MembersPage guild={guild} />}
              {tab === "rankings" && <RankingsPage guild={guild} />}
              {tab === "discord" && guild.discordSource && (
                <div className="mx-auto max-w-[720px] px-6 py-6">
                  <DiscordWidget source={guild.discordSource} title={`${guild.name} on Discord`} variant="page" />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
