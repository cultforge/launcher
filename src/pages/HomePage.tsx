import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Clock, ExternalLink, Flame, Gamepad2, Megaphone, Newspaper, Play, Plus, RefreshCw, Shield, Sparkles, Users } from "lucide-react";
import { Nameplate } from "@/components/achievements/Achievements";
import { MyHeadFace } from "@/components/head/MyHead";
import { HeatmapWidget, NextMedalsWidget, RecordsWidget, useStreak } from "@/components/home/MoreWidgets";
import { ChallengeStrip, QuickActions, RecentDownloadsWidget } from "@/components/home/Mx03Widgets";
import { LobbyWidget } from "@/components/lobby/LobbyWidget";
import { GuildBadge, GuildUpdateButton, PlayButton } from "@/components/build/BuildBits";
import { DiscordWidget } from "@/components/discord/DiscordWidget";
import { openLink } from "@/components/guilds/RichText";
import { EventWidget, FriendsWidget, GuildWidget, SystemWidget, UpdatesWidget, WeekWidget } from "@/components/home/Widgets";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { SpotlightCard } from "@/components/ui/fx";
import { Card, SectionTitle } from "@/components/ui/kit";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { ago, greeting, hours, LOADER_LABEL } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { guildUpdateOf, updateReason } from "@/lib/guildBuild";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useNews, type NewsItem } from "@/stores/news";
import { useAchievementSummary, useEquippedTitle, useMyRank } from "@/stores/achievements";
import { launch } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/* --------------------------------------------------------------------- hero */

/** Things worth acting on today, as chips under the greeting. */
function useToday() {
  const builds = useApp((s) => s.builds);
  const releases = useGuilds((s) => s.releases);
  const posts = useGuilds((s) => s.posts);
  const guilds = useGuilds((s) => s.guilds);
  const friends = useSocial((s) => s.friends);
  const content = useApp((s) => s.content);
  const now = useNow(60_000);
  return useMemo(() => {
    const out: { key: string; icon: ReactNode; text: string; tone?: string; go: () => void }[] = [];
    const upd = builds.filter((b) => b.kind === "guild" && guildUpdateOf(b, releases).needed).length;
    if (upd) out.push({ key: "upd", icon: <RefreshCw className="size-3.5" />, text: `${upd} guild build${upd > 1 ? "s" : ""} to update`, tone: "hsl(205 90% 65%)", go: () => document.getElementById("attention")?.scrollIntoView({ behavior: "smooth", block: "start" }) });
    const ev = posts.filter((p) => p.kind === "event" && (p.startsAt ?? 0) > now).sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0];
    if (ev) {
      const g = guilds.find((x) => x.id === ev.guildId);
      const soon = (ev.startsAt ?? 0) - now < 86_400_000;
      out.push({
        key: "ev",
        icon: <CalendarDays className="size-3.5" />,
        text: `${ev.title} · ${soon ? new Date(ev.startsAt!).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : new Date(ev.startsAt!).toLocaleDateString(undefined, { weekday: "short" })}`,
        tone: soon ? "var(--a)" : undefined,
        go: () => go({ to: "guilds", tab: "events", guildId: g?.id }),
      });
    }
    const playing = friends.filter((f) => f.presence === "playing");
    if (playing.length) out.push({ key: "fr", icon: <Users className="size-3.5" />, text: playing.length === 1 ? `${playing[0].name} is playing ${playing[0].activity?.buildName ?? ""}`.trim() : `${playing.length} friends playing`, tone: "hsl(145 70% 60%)", go: () => go({ to: "friends" }) });
    const modUpd = content.filter((c) => c.update).length;
    if (modUpd) out.push({ key: "mods", icon: <Sparkles className="size-3.5" />, text: `${modUpd} mod update${modUpd > 1 ? "s" : ""}`, go: () => go({ to: "play" }) });
    return out;
  }, [builds, releases, posts, guilds, friends, content, now]);
}

function Hero() {
  const me = useSocial((s) => s.me);
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions);
  const rank = useMyRank();
  const title = useEquippedTitle();
  const streak = useStreak();
  const today = useToday();
  const { points } = useAchievementSummary();
  const recent = useMemo(() => [...builds].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0)), [builds]);
  const last = recent[0];
  const weekMin = useMemo(() => {
    const since = Date.now() - 7 * 86_400_000;
    return sessions.filter((s) => s.startedAt > since).reduce((a, s) => a + s.minutes, 0);
  }, [sessions]);
  const first = me.name.split(/\s+/)[0] || "there";
  const tier = rank.rank.tier;

  return (
    <section className="relative overflow-hidden rounded-[22px] border border-line bg-black">
      {/* Static backdrop: the tier's colours and the last build's hues, nothing moves. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(70% 120% at 100% 0%, ${last ? `hsl(${last.hues[0]} 80% 45% / 0.22)` : "transparent"}, transparent 60%), radial-gradient(60% 90% at 0% 0%, color-mix(in oklab, ${tier.colors[0]} 14%, transparent), transparent 65%)`,
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${tier.accent} 60%, transparent), transparent)` }} />
      <div className="relative grid gap-7 p-7 lg:grid-cols-[minmax(0,1fr)_420px] lg:p-8">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.18em] text-fg-3">
            {greeting()}
            {streak.current > 1 && (
              <span className="flex items-center gap-1 rounded-full bg-[#ff8a3d]/12 px-2 py-0.5 text-[10.5px] tracking-[0.06em] text-[#ff9d5c]">
                <Flame className="size-3" /> {streak.current}-day streak
              </span>
            )}
          </div>
          <h1 className="mt-2 text-[40px] font-semibold leading-[1.05] tracking-tight lg:text-[46px]">Welcome back, {first}.</h1>
          <button type="button" onClick={() => go({ to: "space" })} className="mt-5 w-full max-w-[520px] text-left transition-opacity hover:opacity-90">
            <Nameplate name={me.name} rank={rank} title={title} head={<MyHeadFace size={46} />} />
          </button>
          {today.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {today.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={t.go}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-line-2 bg-white/[0.03] px-3 text-[12px] text-fg-2 transition-colors hover:border-white/25 hover:text-fg"
                >
                  <span style={{ color: t.tone }}>{t.icon}</span>
                  <span className="max-w-[260px] truncate">{t.text}</span>
                  <ChevronRight className="size-3 text-fg-4" />
                </button>
              ))}
            </div>
          )}
          <ChallengeStrip className="mt-4" />
          <div className="flex-1" />
          <div className="mt-7 grid max-w-[560px] grid-cols-4 gap-px overflow-hidden rounded-2xl border border-line bg-line">
            {[
              { label: "Last 7 days", value: `${(weekMin / 60).toFixed(1)} h` },
              { label: "Level", value: `${rank.rank.level}`, sub: rank.next ? `${Math.round(rank.progress * 100)}%` : "max" },
              { label: "Achievement pts", value: points.toLocaleString() },
              { label: "Builds", value: `${builds.length}` },
            ].map((s) => (
              <div key={s.label} className="bg-black/80 px-4 py-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[22px] font-semibold tracking-tight tabular">{s.value}</span>
                  {s.sub && <span className="text-[11px] text-fg-4 tabular">{s.sub}</span>}
                </div>
                <div className="text-[11px] text-fg-3">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
        {last ? <JumpBackIn build={last} more={recent.slice(1, 4)} /> : <FirstBuild />}
      </div>
    </section>
  );
}

function JumpBackIn({ build, more }: { build: Build; more: Build[] }) {
  const content = useApp((s) => s.content.filter((c) => c.buildId === build.id && c.kind === "mod").length);
  const select = useApp((s) => s.select);
  return (
    <div className="flex flex-col gap-2 self-stretch">
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-ink-1">
        <Cover hues={build.hues} seed={build.id} className="h-40" markClassName="h-[115%] right-[2%]">
          <div className="flex h-full flex-col justify-between p-4">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-2">Jump back in</span>
              <GuildBadge build={build} />
            </div>
            <div>
              <div className="truncate text-[21px] font-semibold tracking-tight">{build.name}</div>
              <div className="truncate text-[12px] text-fg-2">
                {LOADER_LABEL[build.loader]} {build.mc} · {content} mods · {build.lastPlayed ? `played ${ago(build.lastPlayed)}` : "not played yet"}
              </div>
            </div>
          </div>
        </Cover>
        <div className="flex items-center gap-2 p-3">
          <PlayButton build={build} size="lg" className="flex-1" />
          <Button size="lg" variant="secondary" onClick={() => go({ to: "build", id: build.id })}>
            Open
          </Button>
        </div>
      </div>
      {more.length > 0 && (
        <div className="rounded-2xl border border-line bg-ink-1 p-1.5">
          {more.map((b) => (
            <div key={b.id} className="group flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.04]">
              <Cover hues={b.hues} seed={b.id} className="size-8 shrink-0 rounded-lg" mark={false} fade={false} />
              <button
                type="button"
                onClick={() => {
                  select(b.id);
                  go({ to: "play" });
                }}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate text-[12.5px] font-medium">{b.name}</span>
                <span className="block truncate text-[10.5px] text-fg-4">
                  {LOADER_LABEL[b.loader]} {b.mc} · {ago(b.lastPlayed)}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Play ${b.name}`}
                onClick={() => launch(b.id)}
                className="grid size-8 place-items-center rounded-full text-fg-3 transition-colors hover:bg-accent hover:text-accent-fg group-hover:text-fg"
              >
                <Play className="size-3.5 fill-current" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FirstBuild() {
  return (
    <div className="flex flex-col justify-end gap-3 self-end rounded-2xl border border-white/10 bg-ink-1 p-5">
      <Sparkles className="size-5 text-accent" />
      <div className="text-[18px] font-semibold">Make your first build</div>
      <p className="text-[12.5px] text-fg-3">Pick a Minecraft version and a loader, or install a modpack from the Store.</p>
      <div className="flex gap-2">
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => useUi.getState().openModal("new-build")}>
          New build
        </Button>
        <Button variant="secondary" onClick={() => go({ to: "store" })}>
          Browse modpacks
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- needs attention */

function Attention() {
  const builds = useApp((s) => s.builds);
  const releases = useGuilds((s) => s.releases);
  const guilds = useGuilds((s) => s.guilds);
  const pending = builds
    .filter((b) => b.kind === "guild")
    .map((b) => ({ b, u: guildUpdateOf(b, releases) }))
    .filter((x) => x.u.needed);
  if (!pending.length) return <QuickActions wide />;
  return (
    <section id="attention" className="scroll-mt-4">
      <SectionTitle title="Guild builds to update" hint="Your guild changed these builds, or files went missing on this PC. Update before you play so you match the server." />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-5">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(380px,1fr))] gap-3">
        {pending.map(({ b, u }) => (
          <SpotlightCard key={b.id} color="hsl(205 90% 60%)" className="flex items-center gap-3 p-3">
            <Cover hues={b.hues} seed={b.id} className="size-12 shrink-0 rounded-xl" mark={false} fade={false} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-semibold">{b.name}</div>
              <div className="truncate text-[11.5px] text-info">{updateReason(u)}</div>
              <div className="truncate text-[11px] text-fg-4">{guilds.find((g) => g.id === b.guildId)?.name}</div>
            </div>
            <GuildUpdateButton build={b} size="sm" />
          </SpotlightCard>
        ))}
      </div>
      <RecentDownloadsWidget />
      </div>
      <QuickActions />
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- carousel */

interface Slide {
  id: string;
  kicker: string;
  title: string;
  body: string;
  image?: string;
  hues: [number, number];
  icon: React.ReactNode;
  cta?: { label: string; run: () => void };
  at: number;
}

function useSlides(): Slide[] {
  const posts = useGuilds((s) => s.posts);
  const guilds = useGuilds((s) => s.guilds);
  const news = useNews((s) => s.items);
  return useMemo(() => {
    const out: Slide[] = [];
    const now = Date.now();
    for (const p of posts) {
      const g = guilds.find((x) => x.id === p.guildId);
      if (!g) continue;
      if (p.kind === "event" && (p.startsAt ?? 0) < now) continue;
      out.push({
        id: p.id,
        kicker: p.kind === "event" ? `${g.name} · ${ago(p.startsAt).replace(" ago", "") === "now" ? "now" : `starts ${new Date(p.startsAt ?? now).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}`}` : `${g.name} · ${p.tag ?? "News"}`,
        title: p.title,
        body: p.body,
        image: g.banner,
        hues: g.hues,
        icon: p.kind === "event" ? <CalendarDays className="size-3.5" /> : <Megaphone className="size-3.5" />,
        cta: { label: p.kind === "event" ? "See event" : "Open guild", run: () => (useGuilds.getState().setActive(g.id), go({ to: "guilds", tab: p.kind === "event" ? "events" : "home" })) },
        at: p.pinned ? now : p.at,
      });
    }
    for (const n of news.slice(0, 5)) {
      out.push({
        id: `mc-${n.id}`,
        kicker: `Minecraft · ${n.tag}`,
        title: n.title,
        body: n.text,
        image: n.image,
        hues: [120, 200],
        icon: <Newspaper className="size-3.5" />,
        cta: n.link ? { label: "Read on minecraft.net", run: () => openLink(n.link!) } : undefined,
        at: n.date,
      });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, 8);
  }, [posts, guilds, news]);
}

function Carousel() {
  const slides = useSlides();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  useEffect(() => {
    if (paused || n < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 7000);
    return () => window.clearInterval(t);
  }, [paused, n]);
  if (!n) return null;
  const s = slides[i % n];
  return (
    <section onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} className="relative h-[260px] overflow-hidden rounded-[20px] border border-line bg-ink-1">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div key={s.id} initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: [0.2, 0.9, 0.1, 1] }} className="absolute inset-0">
          <Cover hues={s.hues} seed={s.id} className="absolute inset-0" mark={!s.image} markClassName="h-[120%] right-[4%] opacity-70">
            {s.image && <img src={s.image} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover" />}
          </Cover>
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/5" />
          <div className="relative flex h-full max-w-[620px] flex-col justify-end p-7">
            <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }} className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-accent">
              {s.icon} {s.kicker}
            </motion.div>
            <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.22 }} className="mt-2 text-[26px] font-semibold leading-tight tracking-tight">
              {s.title}
            </motion.div>
            <motion.p initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.28 }} className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-fg-2">
              {s.body}
            </motion.p>
            {s.cta && (
              <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.34 }} className="mt-4">
                <Button size="sm" variant="secondary" iconRight={<ArrowRight className="size-3.5" />} onClick={s.cta.run}>
                  {s.cta.label}
                </Button>
              </motion.div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
      {n > 1 && (
        <div className="absolute bottom-5 right-5 flex items-center gap-2">
          <button type="button" aria-label="Previous" onClick={() => setI((x) => (x - 1 + n) % n)} className="grid size-8 place-items-center rounded-full bg-black/50 text-fg-2 hover:text-fg">
            <ChevronLeft className="size-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {slides.map((x, k) => (
              <button key={x.id} type="button" aria-label={`Slide ${k + 1}`} onClick={() => setI(k)} className="relative h-1.5 overflow-hidden rounded-full bg-white/25 transition-all" style={{ width: k === i % n ? 28 : 6 }}>
                {k === i % n && !paused && <motion.span key={`${x.id}-${i}`} className="absolute inset-y-0 left-0 bg-white" initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 7, ease: "linear" }} />}
                {k === i % n && paused && <span className="absolute inset-0 bg-white" />}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Next" onClick={() => setI((x) => (x + 1) % n)} className="grid size-8 place-items-center rounded-full bg-black/50 text-fg-2 hover:text-fg">
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </section>
  );
}

/* ----------------------------------------------------------- recent builds */

function RecentBuilds() {
  const builds = useApp((s) => s.builds);
  const recent = useMemo(() => [...builds].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0)).slice(1, 7), [builds]);
  if (!recent.length) return null;
  return (
    <section>
      <SectionTitle
        title="Your builds"
        action={
          <Button size="xs" variant="ghost" iconRight={<ArrowRight className="size-3" />} onClick={() => go({ to: "play" })}>
            All builds
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {recent.map((b) => {
          const u = guildUpdateOf(b, useGuilds.getState().releases);
          return (
            <div key={b.id}>
              <button type="button" onClick={() => go({ to: "build", id: b.id })} className="group block w-full overflow-hidden rounded-2xl border border-line bg-ink-1 text-left transition-colors hover:border-line-2">
                <Cover hues={b.hues} seed={b.id} className="aspect-[4/3]" markClassName="h-[105%] right-[2%]">
                  {u.needed && <span className="absolute right-2 top-2 rounded-full bg-info px-2 py-0.5 text-[10px] font-bold text-black">Update</span>}
                  {b.kind === "guild" && <Shield className="absolute left-2 top-2 size-4 text-white/80 drop-shadow" />}
                </Cover>
                <div className="p-3">
                  <div className="truncate text-[13px] font-semibold">{b.name}</div>
                  <div className="flex items-center gap-1 truncate text-[11px] text-fg-3">
                    <Clock className="size-3" /> {b.lastPlayed ? ago(b.lastPlayed) : "never"} · {hours(b.playtimeMin)}
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- mc news */

function NewsList() {
  const items = useNews((s) => s.items);
  const status = useNews((s) => s.status);
  const load = useNews((s) => s.load);
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center gap-2">
        <Newspaper className="size-3.5 text-fg-3" />
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Minecraft news</span>
        <div className="flex-1" />
        <button type="button" aria-label="Refresh" onClick={() => void load(true)} className="text-fg-4 hover:text-fg-2">
          <RefreshCw className={cn("size-3.5", status === "loading" && "animate-spin")} />
        </button>
      </div>
      {items.length ? (
        <div className="space-y-1">
          {items.slice(0, 5).map((n: NewsItem) => (
            <button key={n.id} type="button" onClick={() => n.link && openLink(n.link)} className="group flex w-full gap-3 rounded-xl p-2 text-left hover:bg-white/[0.04]">
              <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-ink-3">{n.image && <img src={n.image} alt="" loading="lazy" className="size-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-[12.5px] font-medium leading-snug group-hover:text-fg">{n.title}</div>
                <div className="mt-0.5 flex items-center gap-1 text-[11px] text-fg-4">
                  {ago(n.date)} {n.link && <ExternalLink className="size-2.5" />}
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="py-6 text-center text-[12.5px] text-fg-3">{status === "loading" ? "Loading news…" : "News couldn't load. Check your connection."}</div>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------------- page */

/**
 * The landing page: who you are (rank), what to play next, what needs
 * updating, what's happening in your guilds and in Minecraft, who's around,
 * and your Discord. Play keeps the full library.
 */
export function HomePage() {
  const discordSource = useUi((s) => s.prefs.discordSource);
  const setPref = useUi((s) => s.setPref);
  const load = useNews((s) => s.load);
  useEffect(() => void load(), [load]);

  return (
    <div className="mx-auto grid max-w-[2200px] gap-6 px-8 pb-28 pt-6 min-[1700px]:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        <Hero />
        <Attention />
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 xl:col-span-8">
            <Carousel />
          </div>
          <div className="col-span-12 xl:col-span-4">
            <NewsList />
          </div>
        </div>
        <RecentBuilds />
        <div className="grid grid-cols-12 gap-5">
          <WeekWidget />
          <FriendsWidget />
          <EventWidget />
          <UpdatesWidget />
          <GuildWidget />
          <SystemWidget className="col-span-12 lg:col-span-3" />
        </div>
        <div className="grid grid-cols-12 gap-5 min-[1700px]:hidden">
          <NextMedalsWidget className="col-span-12 md:col-span-6 xl:col-span-4" />
          <RecordsWidget className="col-span-12 md:col-span-6 xl:col-span-4" />
          <HeatmapWidget className="col-span-12 xl:col-span-4" />
        </div>
        <div className="grid grid-cols-12 gap-5">
          <DiscordWidget className="col-span-12 lg:col-span-7" source={discordSource} onSource={(s) => setPref("discordSource", s)} title="Your Discord" />
          <Card className="col-span-12 flex flex-col justify-between overflow-hidden p-6 lg:col-span-5">
            <div>
              <Gamepad2 className="size-5 text-accent" />
              <div className="mt-3 text-[18px] font-semibold tracking-tight">Host a world for friends</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-3">
                Open any build's Worlds tab and press Host. CultForge can open it to LAN in the game, or run it as a headless server in the background with the same mods, so friends on your network (or Tailscale) can join. Turn on the LAN lobby in Servers to see who's around.
              </p>
            </div>
            <Button className="mt-4 w-fit" variant="secondary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => go({ to: "play" })}>
              Pick a build
            </Button>
          </Card>
        </div>
      </div>
      <aside className="hidden min-[1700px]:block">
        <div className="sticky top-6 space-y-4">
          <LobbyWidget />
          <NextMedalsWidget />
          <RecordsWidget />
          <HeatmapWidget />
        </div>
      </aside>
    </div>
  );
}
