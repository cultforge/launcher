import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarDays,
  Check,
  Crown,
  Hash,
  Link,
  Megaphone,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Trophy,
  UserPlus,
} from "lucide-react";
import { PlayButton } from "@/components/build/BuildBits";
import { ServerRow } from "@/components/servers/ServerRow";
import { Cover } from "@/components/ui/Art";
import { Button, Spinner } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { Avatar, AvatarStack, Card, Chip, Empty, Input, Progress, SectionTitle, Segmented, Tabs } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import type { Guild, GuildPost, GuildRelease } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, compact, countdown, dayTime, LOADER_LABEL, size, timeOfDay } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { go, useNav, type GuildTab, type Route } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { useUi } from "@/stores/ui";
import { AccountGate } from "@/components/shell/SignIn";
import { native } from "@/backend/tauri";

type GuildRoute = Extract<Route, { to: "guilds" }>;

/* ------------------------------------------------------------------ switcher */

function GuildSwitcher() {
  const guilds = useGuilds((s) => s.guilds);
  const activeId = useGuilds((s) => s.activeId);
  const setActive = useGuilds((s) => s.setActive);
  const openModal = useUi((s) => s.openModal);
  return (
    <aside className="w-[232px] shrink-0 border-r border-line px-3 py-5">
      <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-fg-4">Your guilds</div>
      <div className="space-y-1">
        {guilds.map((g) => {
          const on = g.id === activeId;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setActive(g.id)}
              className={cn("relative flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors", on ? "text-fg" : "text-fg-2 hover:bg-white/[0.03]")}
            >
              {on && <motion.span layoutId="guild-active" className="absolute inset-0 rounded-xl border border-line-2 bg-ink-2" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
              <Cover hues={g.hues} seed={g.id} className="relative size-10 shrink-0 rounded-xl" markClassName="h-[95%] right-[-5%]" fade={false} mark={!g.icon}>
                {g.icon && <img src={g.icon} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover" />}
              </Cover>
              <span className="relative min-w-0">
                <span className="block truncate text-[13px] font-semibold">{g.name}</span>
                <span className="flex items-center gap-1.5 text-[11.5px] text-fg-3">
                  <span className="size-1.5 rounded-full bg-ok" /> {g.online} online
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 space-y-1 border-t border-line pt-4">
        <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Link className="size-3.5" />} onClick={() => openModal("join-guild")}>
          Join with a code
        </Button>
        <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Search className="size-3.5" />} onClick={() => useUi.getState().toast({ title: "Guild discovery", body: "Public guilds you can join will be listed here." })}>
          Discover guilds
        </Button>
        <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Plus className="size-3.5" />} onClick={() => useUi.getState().toast({ title: "Create a guild", body: "Needs a linked GitHub account and no guild you already lead." })}>
          Create a guild
        </Button>
      </div>
    </aside>
  );
}

/* -------------------------------------------------------------------- header */

function GuildHeader({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const online = members.filter((m) => m.guildId === guild.id && m.presence !== "offline");
  return (
    <Cover hues={guild.hues} seed={guild.id} className="h-[210px] border-b border-line" markClassName="h-[82%] right-[33%] opacity-90" mark={!guild.banner}>
      {guild.banner && (
        <>
          <img src={guild.banner} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover opacity-55" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
        </>
      )}
      <div className="relative flex h-full items-end gap-5 px-8 pb-6">
        <Ring value={guild.xp / guild.xpNext} size={84} stroke={5}>
          <span className="relative grid size-[66px] place-items-center overflow-hidden rounded-full bg-black/60 text-[20px] font-bold tracking-tight backdrop-blur">
            {guild.tag}
            {guild.icon && <img src={guild.icon} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover" />}
          </span>
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {guild.xpNext > 0 && <Chip tone="accent">Level {guild.level}</Chip>}
            <Chip icon={guild.role === "Member" ? undefined : <Crown className="size-3" />}>{guild.role}</Chip>
          </div>
          <h1 className="mt-2 text-[34px] font-semibold leading-none tracking-[-0.03em]">{guild.name}</h1>
          <div className="mt-2 flex items-center gap-3 text-[13px] text-fg-2">
            {guild.motto && (
              <>
                <span className="italic text-fg-3">“{guild.motto}”</span>
                <span className="text-fg-4">·</span>
              </>
            )}
            <span>{guild.members} members</span>
            {guild.xpNext > 0 && (
              <>
                <span className="text-fg-4">·</span>
                <span>
                  {compact(guild.xp)} / {compact(guild.xpNext)} XP
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <AvatarStack people={online} size={28} max={5} />
          <Button variant="outline" className="border-line-2 bg-black/40 backdrop-blur" icon={<UserPlus className="size-4" />} onClick={async () => {
              const link = await useGuilds.getState().invite(guild.id);
              if (link) copy(link, "Invite link copied");
            }}>
            Invite
          </Button>
        </div>
      </div>
    </Cover>
  );
}

/* ---------------------------------------------------------------------- home */

function EventCard({ post }: { post: GuildPost }) {
  const rsvp = useGuilds((s) => s.rsvp);
  const now = useNow(1000);
  const c = countdown(post.startsAt ?? now, now);
  const soon = (post.startsAt ?? 0) - now < 86_400_000;
  return (
    <Card className="overflow-hidden">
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
            <span className="text-[12px] text-fg-3 tabular">
              in {c.days ? `${c.days}d ${c.hours}h` : `${c.hours}h ${String(c.minutes).padStart(2, "0")}m ${soon ? `${String(c.seconds).padStart(2, "0")}s` : ""}`}
            </span>
          </div>
          <div className="mt-1.5 text-[15px] font-semibold">{post.title}</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-fg-3">{post.body}</p>
          <div className="mt-3 flex items-center gap-3">
            <Button size="sm" variant={post.rsvp ? "secondary" : "primary"} icon={post.rsvp ? <Check className="size-3.5" /> : undefined} onClick={() => rsvp(post.id)}>
              {post.rsvp ? "Going" : "I'm in"}
            </Button>
            <span className="text-[12px] text-fg-3">{post.going} going</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

function HomeTab({ guild }: { guild: Guild }) {
  const posts = useGuilds((s) => s.posts);
  const members = useGuilds((s) => s.members);
  const releases = useGuilds((s) => s.releases);
  const mine = posts.filter((p) => p.guildId === guild.id);
  const pinned = mine.find((p) => p.pinned);
  const events = mine.filter((p) => p.kind === "event" && (p.startsAt ?? 0) > Date.now()).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0));
  const news = mine.filter((p) => p.kind === "news" && p !== pinned);
  const online = members.filter((m) => m.guildId === guild.id && m.presence !== "offline");
  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 space-y-5 xl:col-span-8">
        {pinned && (
          <Card className="relative overflow-hidden p-6">
            <div className="absolute inset-y-0 left-0 w-1 bg-accent" />
            <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-accent">
              <Pin className="size-3.5" /> Pinned · {pinned.tag}
            </div>
            <h2 className="mt-2 text-[22px] font-semibold tracking-tight">{pinned.title}</h2>
            <p className="selectable mt-2 max-w-[70ch] text-[14px] leading-relaxed text-fg-2">{pinned.body}</p>
            <div className="mt-4 flex items-center gap-2 text-[12px] text-fg-3">
              <Avatar name={pinned.author} hue={30} size={20} /> {pinned.author} · {ago(pinned.at)}
            </div>
          </Card>
        )}
        <div>
          <SectionTitle title="Upcoming" />
          <div className="space-y-3">
            {events.length ? events.map((e) => <EventCard key={e.id} post={e} />) : <Card className="p-5 text-[13px] text-fg-3">No events scheduled.</Card>}
          </div>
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
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Online now</span>
            <span className="text-[12px] text-fg-3">{online.length}</span>
          </div>
          <div className="space-y-2">
            {online.slice(0, 8).map((m) => (
              <div key={m.id} className="flex items-center gap-2.5">
                <Avatar name={m.name} hue={m.hue} src={m.avatar} size={28} presence={m.presence} />
                <span className="flex-1 text-[13px]">
                  {m.name}
                  {m.me && <span className="text-fg-3"> (you)</span>}
                </span>
                {m.role !== "Member" && <Chip className="h-5">{m.role}</Chip>}
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Guild builds</div>
          <div className="space-y-2">
            {releases
              .filter((r) => r.guildId === guild.id)
              .map((r) => (
                <ReleaseMini key={r.id} r={r} />
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function ReleaseMini({ r }: { r: GuildRelease }) {
  const build = useApp((s) => s.builds.find((b) => b.id === r.buildId));
  const job = useBuildJob(build?.id);
  return (
    <div className="flex items-center gap-3">
      <Cover hues={r.hues} seed={r.id} className="size-9 rounded-lg" mark={false} fade={false} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{r.name}</div>
        <div className="text-[11.5px] text-fg-3">
          {r.version} · {build ? (job ? `Syncing ${Math.round(job.progress * 100)}%` : "Installed") : "Not installed"}
        </div>
      </div>
      {build && !job && <span className="size-2 rounded-full bg-ok" />}
    </div>
  );
}

/* ---------------------------------------------------------------------- chat */

function ChatTab({ guild }: { guild: Guild }) {
  const chat = useGuilds((s) => s.chat);
  const send = useGuilds((s) => s.sendChat);
  const members = useGuilds((s) => s.members);
  const [channel, setChannel] = useState(guild.channels[0]);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const msgs = chat.filter((m) => m.guildId === guild.id && m.channel === channel);
  useEffect(() => endRef.current?.scrollIntoView({ block: "end" }), [msgs.length, channel]);
  useEffect(() => setChannel(guild.channels[0]), [guild.id, guild.channels]);
  const openChannel = useGuilds((s) => s.openChannel);
  useEffect(() => {
    if (channel) openChannel(guild.id, channel);
  }, [guild.id, channel, openChannel]);
  const online = members.filter((m) => m.guildId === guild.id && m.presence !== "offline");

  return (
    <Card className="flex h-[calc(100vh-420px)] min-h-[440px] overflow-hidden">
      <div className="w-[190px] shrink-0 border-r border-line p-2">
        {guild.channels.map((c) => {
          const count = chat.filter((m) => m.guildId === guild.id && m.channel === c).length;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setChannel(c)}
              className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px]", c === channel ? "bg-white/[0.07] text-fg" : "text-fg-3 hover:bg-white/[0.03] hover:text-fg-2")}
            >
              <Hash className="size-3.5" />
              <span className="flex-1 text-left">{c}</span>
              <span className="text-[10.5px] text-fg-4 tabular">{count || ""}</span>
            </button>
          );
        })}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 items-center gap-2 border-b border-line px-4 text-[13px] font-medium">
          <Hash className="size-4 text-fg-3" /> {channel}
        </div>
        <div className="selectable flex-1 space-y-0.5 overflow-y-auto px-4 py-3">
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const grouped = prev && prev.author === m.author && m.at - prev.at < 5 * 60_000;
            const mention = /@nova\b/i.test(m.text);
            return (
              <motion.div key={m.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={cn("flex gap-3 rounded-lg px-2", grouped ? "py-0.5" : "pt-3", mention && "bg-accent/[0.07]")}>
                <div className="w-8 shrink-0">{!grouped && <Avatar name={m.author} hue={m.hue} size={32} />}</div>
                <div className="min-w-0">
                  {!grouped && (
                    <div className="flex items-baseline gap-2">
                      <span className="text-[13px] font-semibold" style={{ color: `hsl(${m.hue} 80% 72%)` }}>
                        {m.author}
                      </span>
                      <span className="text-[11px] text-fg-4">{ago(m.at)}</span>
                    </div>
                  )}
                  <div className="text-[13.5px] leading-relaxed text-fg-2">
                    {m.text.split(/(@\w+)/g).map((part, j) => (part.startsWith("@") ? <span key={j} className="rounded bg-accent/15 px-1 font-medium text-accent">{part}</span> : part))}
                  </div>
                </div>
              </motion.div>
            );
          })}
          {!msgs.length && <Empty icon={<Hash className="size-5" />} title={`#${channel} is quiet`} body="Say something to get it going." />}
          <div ref={endRef} />
        </div>
        <form
          className="p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(guild.id, channel, text);
            setText("");
          }}
        >
          <div className="flex items-center gap-2 rounded-xl border border-line bg-ink-2 px-3 focus-within:border-accent/60">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message #${channel}`} className="h-11 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg-4" />
            <Kbd>↵</Kbd>
            <button type="submit" aria-label="Send" disabled={!text.trim()} className="grid size-8 place-items-center rounded-lg bg-accent text-accent-ink disabled:opacity-30">
              <Send className="size-3.5" />
            </button>
          </div>
        </form>
      </div>
      <div className="hidden w-[200px] shrink-0 border-l border-line p-3 xl:block">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-fg-4">Online · {online.length}</div>
        <div className="space-y-1.5">
          {online.map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-[12.5px] text-fg-2">
              <Avatar name={m.name} hue={m.hue} src={m.avatar} size={24} presence={m.presence} />
              <span className="truncate">{m.name}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------------- builds */

function ReleaseCard({ r }: { r: GuildRelease }) {
  const build = useApp((s) => s.builds.find((b) => b.id === r.buildId));
  const installRelease = useGuilds((s) => s.installRelease);
  const sync = useApp((s) => s.syncBuild);
  const job = useBuildJob(build?.id);
  return (
    <Card className="overflow-hidden">
      <Cover hues={r.hues} seed={r.id} className="h-32" markClassName="h-[110%] right-[4%]">
        <div className="flex h-full flex-col justify-end p-4">
          <div className="text-[18px] font-semibold tracking-tight">{r.name}</div>
          <div className="text-[12px] text-fg-2">
            {r.version} · {LOADER_LABEL[r.loader]} {r.mc} · {r.mods} mods · {size(r.sizeMB)}
          </div>
        </div>
      </Cover>
      <div className="p-4">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">What's new · {ago(r.publishedAt)}</div>
        <ul className="mt-2 space-y-1 text-[12.5px] text-fg-2">
          {r.changelog.map((c) => (
            <li key={c} className="flex gap-2">
              <span className="mt-[7px] size-1 shrink-0 rounded-full bg-fg-3" /> {c}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center gap-2">
          {build ? (
            <>
              <PlayButton build={build} size="lg" className="flex-1" />
              {!job && (
                <Button size="lg" variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => sync(build.id)}>
                  Repair
                </Button>
              )}
            </>
          ) : (
            <Button
              size="lg"
              variant="primary"
              className="flex-1"
              icon={<Play className="size-4" />}
              onClick={() => {
                const id = installRelease(r.id);
                if (id) go({ to: "build", id });
              }}
            >
              Install · {size(r.sizeMB)}
            </Button>
          )}
        </div>
        {job && <Progress value={job.progress} className="mt-3" />}
      </div>
    </Card>
  );
}

function BuildsTab({ guild }: { guild: Guild }) {
  const releases = useGuilds((s) => s.releases);
  const mine = releases.filter((r) => r.guildId === guild.id);
  return (
    <div>
      <SectionTitle title="Guild builds" hint="Install once. They update themselves when the guild publishes a new release." />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {mine.map((r) => (
          <ReleaseCard key={r.id} r={r} />
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- members/rankings */

function MembersTab({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const [q, setQ] = useState("");
  const [role, setRole] = useState<"all" | "staff" | "online">("all");
  const list = members
    .filter((m) => m.guildId === guild.id)
    .filter((m) => (role === "staff" ? m.role !== "Member" : role === "online" ? m.presence !== "offline" : true))
    .filter((m) => m.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ["Leader", "Officer", "Member"].indexOf(a.role) - ["Leader", "Officer", "Member"].indexOf(b.role) || b.xp - a.xp);
  return (
    <div>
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
        {list.map((m) => (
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
            <span className="w-24 text-right text-[12.5px] text-fg-2 tabular">{compact(m.xp)} XP</span>
          </div>
        ))}
      </Card>
    </div>
  );
}

function RankingsTab({ guild }: { guild: Guild }) {
  const members = useGuilds((s) => s.members);
  const [season, setSeason] = useState<"season" | "all">("season");
  const ranked = members
    .filter((m) => m.guildId === guild.id)
    .map((m) => ({ ...m, score: season === "season" && !native ? Math.round(m.xp * 0.42) : m.xp }))
    .sort((a, b) => b.score - a.score);
  const podium = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
  return (
    <div>
      <SectionTitle
        title="Rankings"
        hint="XP from playtime, events and contributions."
        action={
          <Segmented
            size="sm"
            value={season}
            onChange={setSeason}
            options={[
              { value: "season", label: "Season 3" },
              { value: "all", label: "All time" },
            ]}
          />
        }
      />
      <div className="mb-5 grid grid-cols-3 items-end gap-4">
        {podium.map((m) => {
          const place = ranked.indexOf(m) + 1;
          return (
            <Card key={m.id} className={cn("flex flex-col items-center p-5 text-center", place === 1 && "border-accent/40 bg-accent/[0.05] pb-8")}>
              <div className="relative">
                <Avatar name={m.name} hue={m.hue} src={m.avatar} size={place === 1 ? 64 : 52} />
                <span className={cn("absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full text-[11px] font-bold ring-4 ring-ink-1", place === 1 ? "bg-accent text-accent-ink" : "bg-ink-4 text-fg")}>{place}</span>
              </div>
              <div className="mt-3 text-[14px] font-semibold">{m.name}</div>
              <div className="text-[12px] text-fg-3 tabular">{compact(m.score)} XP</div>
              {place === 1 && <Trophy className="mt-2 size-4 text-accent" />}
            </Card>
          );
        })}
      </div>
      <Card className="divide-y divide-line">
        {ranked.slice(3).map((m, i) => (
          <div key={m.id} className={cn("flex items-center gap-4 px-4 py-2.5", m.me && "bg-accent/[0.06]")}>
            <span className="w-6 text-right text-[12.5px] text-fg-3 tabular">{i + 4}</span>
            <Avatar name={m.name} hue={m.hue} src={m.avatar} size={28} />
            <span className="flex-1 text-[13px]">
              {m.name}
              {m.me && <span className="text-fg-3"> (you)</span>}
            </span>
            <div className="w-40">
              <Progress value={m.score / (ranked[0]?.score || 1)} tone={m.me ? "accent" : "neutral"} className="h-1" />
            </div>
            <span className="w-20 text-right text-[12.5px] tabular">{compact(m.score)}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- manage */

function ManageTab({ guild }: { guild: Guild }) {
  const publish = useGuilds((s) => s.publish);
  const [kind, setKind] = useState<"news" | "event">("news");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState(24);
  const [expiry, setExpiry] = useState<"24h" | "7d" | "never">("7d");
  const code = useMemo(() => `${guild.tag}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, [guild.tag, expiry]);
  return (
    <div className="grid grid-cols-12 gap-5">
      <Card className="col-span-12 p-5 xl:col-span-7">
        <SectionTitle title="Post to the guild" hint="Shows on everyone's guild home and as a notification." />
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
            <div className="flex items-center gap-3 text-[12.5px] text-fg-2">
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
        <SectionTitle title="Invite link" hint="Anyone with the link can join until it expires." />
        <div className="flex items-center gap-2 rounded-xl border border-line bg-ink-2 p-2 pl-3">
          <span className="flex-1 truncate font-mono text-[13px]">invite.cultforge.com/{code}</span>
          <Button size="sm" variant="primary" onClick={() => copy(`invite.cultforge.com/${code}`, "Invite link copied")}>
            Copy
          </Button>
        </div>
        <div className="mt-3 flex items-center justify-between text-[12.5px] text-fg-3">
          Expires
          <Segmented
            size="sm"
            value={expiry}
            onChange={setExpiry}
            options={[
              { value: "24h", label: "24 hours" },
              { value: "7d", label: "7 days" },
              { value: "never", label: "Never" },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- page */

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
  const tab: GuildTab = route.tab ?? "home";
  const setTab = (t: GuildTab) => replace({ to: "guilds", tab: t });
  const staff = guild && guild.role !== "Member";
  const loading = useGuilds((s) => s.loading);

  if (connection === "offline") {
    return <Empty className="h-full" icon={<Shield className="size-5" />} title="Guilds are offline" body="Guild builds you've installed still launch. Chat and events come back when you reconnect." />;
  }

  return (
    <div className="flex min-h-full">
      <GuildSwitcher />
      <div className="min-w-0 flex-1 pb-36">
        {guild ? (
          <>
            <GuildHeader guild={guild} />
            <div className="sticky top-0 z-20 border-b border-line bg-void/85 px-6 backdrop-blur-xl">
              <Tabs
                value={tab === "manage" && !staff ? "home" : tab}
                onChange={setTab}
                tabs={[
                  { value: "home", label: "Home" },
                  { value: "chat", label: "Chat" },
                  { value: "builds", label: "Builds" },
                  { value: "servers", label: "Servers" },
                  { value: "members", label: "Members" },
                  { value: "rankings", label: "Rankings" },
                  ...(staff ? [{ value: "manage" as const, label: "Manage" }] : []),
                ]}
              />
            </div>
            <div className="px-8 pt-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={`${guild.id}-${tab}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                  {tab === "home" && <HomeTab guild={guild} />}
                  {tab === "chat" && <ChatTab guild={guild} />}
                  {tab === "builds" && <BuildsTab guild={guild} />}
                  {tab === "servers" && (
                    <div className="space-y-2">
                      {servers
                        .filter((s) => s.guildId === guild.id)
                        .map((s) => (
                          <ServerRow key={s.id} server={s} />
                        ))}
                    </div>
                  )}
                  {tab === "members" && <MembersTab guild={guild} />}
                  {tab === "rankings" && <RankingsTab guild={guild} />}
                  {tab === "manage" && staff && <ManageTab guild={guild} />}
                </motion.div>
              </AnimatePresence>
            </div>
          </>
        ) : loading ? (
          <Empty className="h-full" icon={<Spinner />} title="Loading your guilds…" />
        ) : (
          <Empty
            className="h-full"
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
    </div>
  );
}
