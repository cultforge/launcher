import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Clock, ExternalLink, Gamepad2, Megaphone, Newspaper, Plus, RefreshCw, Shield, Sparkles } from "lucide-react";
import { GuildBadge, GuildUpdateButton, PlayButton } from "@/components/build/BuildBits";
import { DiscordWidget } from "@/components/discord/DiscordWidget";
import { openLink } from "@/components/guilds/RichText";
import { EventWidget, FriendsWidget, GuildWidget, SystemWidget, UpdatesWidget, WeekWidget } from "@/components/home/Widgets";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Aurora, BlurIn, CountUp, Embers, SpotlightCard, TiltCard } from "@/components/ui/fx";
import { Card, SectionTitle } from "@/components/ui/kit";
import { RankBadge } from "@/components/ui/Rank";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { ago, greeting, hours, LOADER_LABEL } from "@/lib/format";
import { guildUpdateOf, updateReason } from "@/lib/guildBuild";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go } from "@/stores/nav";
import { useNews, type NewsItem } from "@/stores/news";
import { useMyRank } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/* --------------------------------------------------------------------- hero */

function Hero() {
  const me = useSocial((s) => s.me);
  const friendsOnline = useSocial((s) => s.friends.filter((f) => f.presence !== "offline").length);
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions);
  const rank = useMyRank();
  const last = useMemo(() => [...builds].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))[0], [builds]);
  const weekMin = useMemo(() => {
    const since = Date.now() - 7 * 86_400_000;
    return sessions.filter((s) => s.startedAt > since).reduce((a, s) => a + s.minutes, 0);
  }, [sessions]);
  const first = me.name.split(/\s+/)[0] || "there";

  return (
    <section className="relative overflow-hidden rounded-[22px] border border-line bg-ink-1">
      <Aurora hues={last?.hues ? [last.hues[0], last.hues[1], 270] : [18, 270, 190]} intensity={0.55} />
      <Embers className="opacity-60" count={34} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_100%,rgb(0_0_0/0.65),transparent_60%)]" />
      <div className="relative grid gap-6 p-7 lg:grid-cols-[1fr_400px] lg:p-9">
        <div className="flex min-w-0 flex-col">
          <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-fg-3">{greeting()}</div>
          <h1 className="mt-2 text-[40px] font-semibold leading-[1.05] tracking-tight lg:text-[48px]">
            <BlurIn text={`Welcome back, ${first}.`} />
          </h1>
          <button type="button" onClick={() => go({ to: "space" })} className="mt-5 w-fit rounded-2xl border border-white/10 bg-black/30 px-3.5 py-2.5 backdrop-blur transition-colors hover:border-white/20 hover:bg-black/40">
            <RankBadge p={rank} />
          </button>
          <div className="flex-1" />
          <div className="mt-7 flex flex-wrap gap-x-8 gap-y-3">
            {[
              { label: "Played this week", value: weekMin / 60, fmt: (n: number) => `${n.toFixed(1)} h` },
              { label: "Builds", value: builds.length },
              { label: "Friends online", value: friendsOnline },
            ].map((s) => (
              <div key={s.label}>
                <CountUp value={s.value} format={s.fmt} className="block text-[26px] font-semibold tracking-tight tabular" />
                <div className="text-[11.5px] text-fg-3">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
        {last ? <JumpBackIn build={last} /> : <FirstBuild />}
      </div>
    </section>
  );
}

function JumpBackIn({ build }: { build: Build }) {
  const content = useApp((s) => s.content.filter((c) => c.buildId === build.id).length);
  return (
    <TiltCard max={5} className="self-end">
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/40 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)] backdrop-blur-md">
        <Cover hues={build.hues} seed={build.id} className="h-36" markClassName="h-[115%] right-[2%]">
          <div className="flex h-full flex-col justify-between p-4">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-black/50 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-2 backdrop-blur">Jump back in</span>
              <GuildBadge build={build} />
            </div>
            <div>
              <div className="truncate text-[20px] font-semibold tracking-tight">{build.name}</div>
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
    </TiltCard>
  );
}

function FirstBuild() {
  return (
    <div className="flex flex-col justify-end gap-3 self-end rounded-2xl border border-white/10 bg-black/40 p-5 backdrop-blur-md">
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
  if (!pending.length) return null;
  return (
    <section>
      <SectionTitle title="Guild builds to update" hint="Your guild changed these builds, or files went missing on this PC. Update before you play so you match the server." />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-3">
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
          <button type="button" aria-label="Previous" onClick={() => setI((x) => (x - 1 + n) % n)} className="grid size-8 place-items-center rounded-full bg-black/50 text-fg-2 backdrop-blur hover:text-fg">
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
          <button type="button" aria-label="Next" onClick={() => setI((x) => (x + 1) % n)} className="grid size-8 place-items-center rounded-full bg-black/50 text-fg-2 backdrop-blur hover:text-fg">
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
            <TiltCard key={b.id} max={8}>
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
            </TiltCard>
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
    <div className="mx-auto max-w-[1480px] space-y-6 px-8 pb-28 pt-6">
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
      <div className="grid grid-cols-12 gap-5">
        <DiscordWidget className="col-span-12 lg:col-span-7" source={discordSource} onSource={(s) => setPref("discordSource", s)} title="Your Discord" />
        <Card className="col-span-12 flex flex-col justify-between overflow-hidden p-6 lg:col-span-5">
          <div>
            <Gamepad2 className="size-5 text-accent" />
            <div className="mt-3 text-[18px] font-semibold tracking-tight">Host a world for friends</div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-3">
              Open any build's Worlds tab and press Host. CultForge can open it to LAN in the game, or run it as a headless server in the background with the same mods, so friends on your network (or Tailscale) can join.
            </p>
          </div>
          <Button className="mt-4 w-fit" variant="secondary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => go({ to: "play" })}>
            Pick a build
          </Button>
        </Card>
      </div>
    </div>
  );
}
