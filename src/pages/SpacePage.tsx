import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Award, Check, Clock, Eye, Gamepad2, Layers, MessageSquare, Palette, Shield, Smile, Sparkles, UserPlus } from "lucide-react";
import { AchievementsPanel, MedalTally, Nameplate, PinnedMedals, TitleTag } from "@/components/achievements/Achievements";
import { HeadEditor } from "@/components/head/HeadEditor";
import { McHead } from "@/components/head/McHead";
import { WatchingEyes } from "@/components/head/Eyes";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { RankEmblem, RankLadder, tierBackdrop } from "@/components/ui/Rank";
import type { Build } from "@/data/types";
import { TITLES, type Stats } from "@/lib/achievements";
import { cn } from "@/lib/cn";
import { hours, LOADER_LABEL } from "@/lib/format";
import { nextTier, rankFor, type RankProgress } from "@/lib/ranks";
import { randomSkin, skinUrl, type SkinSpec } from "@/lib/skin";
import { useAchievementSummary, useEquippedTitle, useMyRank } from "@/stores/achievements";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go, useNav, type Route, type SpaceTab } from "@/stores/nav";
import { useProfile } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { useSpaceViewers } from "@/stores/spaceViews";
import { PlaytimeDonut, RecentUnlocks } from "@/components/home/Mx03Widgets";
import { useLobby } from "@/stores/lobby";
import { skinFromFace } from "@/lib/face";

type SpaceRoute = Extract<Route, { to: "space" }>;
type Room = "forge" | "night" | "sakura" | "deep";

/** Rooms are lighting presets now: a tinted key light from above, on black. */
const ROOMS: Record<Room, { label: string; light: string; rim: string }> = {
  forge: { label: "Forge", light: "255 120 60", rim: "#ff7a3d" },
  night: { label: "Night sky", light: "110 150 255", rim: "#6aa2ff" },
  sakura: { label: "Sakura", light: "255 130 200", rim: "#ff7ac8" },
  deep: { label: "Deep dark", light: "60 240 210", rim: "#2cffd5" },
};

function seed(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** A plausible title for someone we only know the level of: one their level unlocks. */
function visitorTitle(level: number, s: number) {
  const zero = new Proxy({}, { get: (_t, k) => (k === "level" ? level : 0) }) as Stats;
  const ok = TITLES.filter((t) => t.test(zero, {}));
  const t = ok[s % ok.length];
  return { name: t.name, rarity: t.rarity };
}

/* ---------------------------------------------------------------- stage */

/** The head on a lit plinth; the one moving thing on the page, and it moves calmly. */
function Stage({ skin, room, rank, onEdit }: { skin: string; room: (typeof ROOMS)[Room]; rank: RankProgress; onEdit?: () => void }) {
  const [phase, setPhase] = useState<"intro" | "loop">("intro");
  return (
    <div className="relative flex h-[380px] flex-col items-center justify-end">
      {/* key light */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-full" style={{ background: `radial-gradient(38% 70% at 50% 30%, rgb(${room.light} / 0.16), transparent 70%)` }} />
      <div className="relative mb-[54px]">
        <McHead skin={skin} size={180} phase={phase} follow onIntroEnd={() => setPhase("loop")} />
      </div>
      {/* plinth */}
      <div className="absolute bottom-6 left-1/2 h-[46px] w-[300px] -translate-x-1/2">
        <div className="absolute inset-0 rounded-[50%] border" style={{ borderColor: `color-mix(in oklab, ${room.rim} 55%, transparent)`, background: `radial-gradient(closest-side, rgb(${room.light} / 0.18), transparent)` }} />
        <div className="absolute inset-x-[18%] inset-y-[22%] rounded-[50%] bg-black/70" />
      </div>
      <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center gap-2">
        <RankEmblem rank={rank.rank} size={30} animated={false} />
        {onEdit && (
          <Button size="xs" variant="secondary" icon={<Smile className="size-3.5" />} onClick={onEdit}>
            Edit head
          </Button>
        )}
      </div>
    </div>
  );
}

function Plaque({ icon, label, value, sub }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-1 px-4 py-3">
      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-3">
        {icon} {label}
      </div>
      <div className="mt-1 text-[22px] font-semibold tracking-tight tabular">{value}</div>
      {sub && <div className="truncate text-[11px] text-fg-4">{sub}</div>}
    </div>
  );
}

function ShowcaseCard({ build }: { build: Build }) {
  return (
    <button type="button" onClick={() => go({ to: "build", id: build.id })} className="group overflow-hidden rounded-2xl border border-line bg-ink-1 text-left transition-colors hover:border-line-2">
      <Cover hues={build.hues} seed={build.id} className="h-24" markClassName="h-[110%] right-[4%]" />
      <div className="px-3 py-2">
        <div className="truncate text-[12.5px] font-semibold">{build.name}</div>
        <div className="truncate text-[10.5px] text-fg-3">
          {LOADER_LABEL[build.loader]} {build.mc} · {hours(build.playtimeMin)}
        </div>
      </div>
    </button>
  );
}

/** Where you are in the current tier and what the next one unlocks. */
function TierCard({ rank, onLadder }: { rank: RankProgress; onLadder: () => void }) {
  const t = rank.rank.tier;
  const nt = nextTier(rank.rank.level);
  const inTier = ((rank.rank.level - 1) % 10) + rank.progress;
  return (
    <div className="overflow-hidden rounded-2xl border p-4" style={{ background: `${tierBackdrop(t)}, var(--color-ink-1)`, borderColor: `color-mix(in oklab, ${t.accent} 25%, transparent)` }}>
      <div className="flex items-center gap-3">
        <RankEmblem rank={rank.rank} size={52} glow />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">
            Tier {t.index + 1} · {t.role}
          </div>
          <div className="text-[18px] font-semibold tracking-tight" style={{ color: t.accent }}>
            {rank.rank.title}
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-10 gap-1" aria-label={`${Math.floor(inTier)} of 10 levels in ${t.name}`}>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, inTier - i)) * 100}%`, background: t.accent }} />
          </span>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-fg-3">
        <span className="tabular">{rank.next ? `${rank.toNext.toLocaleString()} XP to level ${rank.next.level}` : "Top level"}</span>
        {nt && <span>Next tier: {nt.tier.name}</span>}
      </div>
      {nt && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {nt.tier.perks.slice(0, 3).map((p) => (
            <span key={p} className="rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10.5px] text-fg-3">
              {p}
            </span>
          ))}
        </div>
      )}
      <button type="button" onClick={onLadder} className="mt-3 flex items-center gap-1 text-[11.5px] text-fg-3 hover:text-fg">
        <Layers className="size-3" /> All 100 levels
      </button>
    </div>
  );
}

/* ----------------------------------------------------------------- editor */

function RoomEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const builds = useApp((s) => s.builds);
  const showcase = useProfile((s) => s.showcase);
  const setShowcase = useProfile((s) => s.setShowcase);
  const bio = useProfile((s) => s.bio);
  const setBio = useProfile((s) => s.setBio);
  const room = useProfile((s) => s.room);
  const setRoom = useProfile((s) => s.setRoom);
  const [draftBio, setDraftBio] = useState(bio);
  useEffect(() => setDraftBio(bio), [bio, open]);
  const toggle = (id: string) => setShowcase(showcase.includes(id) ? showcase.filter((x) => x !== id) : [...showcase, id].slice(-3));
  return (
    <Modal open={open} onClose={onClose} label="Edit your space" className="w-[min(640px,calc(100vw-48px))]">
      <ModalHeader title="Edit your space" sub="What visitors see when they drop by." onClose={onClose} />
      <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 pb-6">
        <div>
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Lighting</div>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(ROOMS) as Room[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoom(r)}
                className={cn("relative h-16 overflow-hidden rounded-xl border bg-black text-left text-[12px] font-medium", room === r ? "border-accent" : "border-line hover:border-line-2")}
                style={{ backgroundImage: `radial-gradient(70% 90% at 50% 0%, rgb(${ROOMS[r].light} / 0.35), transparent 70%)` }}
              >
                <span className="absolute bottom-1.5 left-2">{ROOMS[r].label}</span>
                {room === r && <Check className="absolute right-1.5 top-1.5 size-3.5 text-accent" />}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Bio</div>
          <textarea
            value={draftBio}
            maxLength={140}
            rows={2}
            onChange={(e) => setDraftBio(e.target.value)}
            onBlur={() => setBio(draftBio.trim())}
            placeholder="A line about you"
            className="w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60"
          />
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Showcase</span>
            <span className="text-[11.5px] text-fg-4">Pick up to 3 builds · {showcase.length}/3</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {builds.map((b) => {
              const on = showcase.includes(b.id);
              return (
                <button key={b.id} type="button" onClick={() => toggle(b.id)} className={cn("relative overflow-hidden rounded-xl border text-left", on ? "border-accent" : "border-line hover:border-line-2")}>
                  <Cover hues={b.hues} seed={b.id} className="h-14" mark={false} />
                  <div className="truncate px-2 py-1.5 text-[11.5px] font-medium">{b.name}</div>
                  {on && (
                    <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-accent text-accent-ink">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------- page */

/**
 * Your space: your Minecraft head on a lit plinth (intro once, then a calm
 * idle that glances at the cursor), your nameplate with rank and title,
 * medals, stats and showcased builds. Friends can visit; when someone is
 * looking, a pair of eyes in the corner tells you.
 */
export function SpacePage({ route }: { route: SpaceRoute }) {
  const me = useSocial((s) => s.me);
  const friends = useSocial((s) => s.friends);
  const friend = route.userId ? friends.find((f) => f.id === route.userId) : undefined;
  const visiting = !!route.userId && route.userId !== me.id;
  const lanId = route.userId?.startsWith("lan:") ? route.userId.slice(4) : null;
  const lanPeer = useLobby((st) => (lanId ? st.peers.find((x) => x.id === lanId) : undefined));
  // Tell that launcher we are looking: it shows a pair of eyes.
  useEffect(() => {
    if (!lanId) return;
    useLobby.getState().setViewing(lanId);
    return () => useLobby.getState().setViewing(null);
  }, [lanId]);
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions.length);
  const guilds = useGuilds((s) => s.guilds);
  const activeId = useGuilds((s) => s.activeId);
  const guild = guilds.find((g) => g.id === activeId);
  const myRank = useMyRank();
  const myTitle = useEquippedTitle();
  const sum = useAchievementSummary();
  const showcaseIds = useProfile((s) => s.showcase);
  const bio = useProfile((s) => s.bio);
  const roomKey = useProfile((s) => s.room);
  const mySkin = useProfile((s) => s.skin);
  const setSkin = useProfile((s) => s.setSkin);
  const [editingRoom, setEditingRoom] = useState(false);
  const [editingHead, setEditingHead] = useState(false);
  const [ladder, setLadder] = useState(false);
  const [tab, setTab] = useState<SpaceTab>(route.tab ?? "overview");
  useEffect(() => setTab(route.tab ?? "overview"), [route.tab]);
  const viewers = useSpaceViewers(!visiting);

  const s = visiting ? seed(route.userId!) : 0;
  const person = lanPeer ? { name: lanPeer.name, handle: `on your network · ${lanPeer.addr}` } : visiting && friend ? { name: friend.name, handle: friend.handle } : visiting ? { name: "Player", handle: "unknown" } : { name: me.name, handle: me.handle };
  const rank: RankProgress = visiting ? rankFor(400 + (s % 52_000)) : myRank;
  const title = visiting ? visitorTitle(rank.rank.level, s) : myTitle;
  const skin: SkinSpec = visiting ? randomSkin(route.userId!, friend?.hue) : mySkin;
  const lanFace = lanPeer?.face;
  const skinSrc = useMemo(() => (lanFace && skinFromFace(lanFace)) || skinUrl(skin), [skin, lanFace]);
  const room = ROOMS[visiting ? (["forge", "night", "sakura", "deep"] as Room[])[s % 4] : roomKey];
  const showcase = useMemo(() => {
    if (visiting) return [];
    const picked = showcaseIds.map((id) => builds.find((b) => b.id === id)).filter((b): b is Build => !!b);
    return picked.length ? picked : [...builds].sort((a, b) => b.playtimeMin - a.playtimeMin).slice(0, 3);
  }, [visiting, showcaseIds, builds]);
  const playMin = builds.reduce((a, b) => a + b.playtimeMin, 0);
  const back = () => (useNav.getState().stack.length ? useNav.getState().back() : go({ to: "home" }));

  return (
    <div className="relative min-h-full bg-black">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px]" style={{ background: `radial-gradient(60% 100% at 50% 0%, rgb(${room.light} / 0.10), transparent 70%)` }} />

      {/* top bar */}
      <div className="relative z-10 flex items-center gap-3 px-8 pt-6">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={back}>
          Back
        </Button>
        {visiting ? (
          <Chip icon={<Eye className="size-3" />}>Visiting {person.name}</Chip>
        ) : (
          <Chip icon={<Sparkles className="size-3" />}>Your space · this is what friends see</Chip>
        )}
        <div className="flex-1" />
        {visiting ? (
          <>
            {friend && (
              <Button size="sm" variant="secondary" icon={<MessageSquare className="size-3.5" />} onClick={() => useSocial.getState().openThread(friend.id)}>
                Message
              </Button>
            )}
            {!friend && !lanId && (
              <Button size="sm" variant="primary" icon={<UserPlus className="size-3.5" />}>
                Add friend
              </Button>
            )}
          </>
        ) : (
          <>
            <Button size="sm" variant="secondary" icon={<Smile className="size-3.5" />} onClick={() => setEditingHead(true)}>
              Head
            </Button>
            <Button size="sm" variant="secondary" icon={<Palette className="size-3.5" />} onClick={() => setEditingRoom(true)}>
              Room & showcase
            </Button>
          </>
        )}
      </div>

      {/* hero: identity · head · stats */}
      <div className="relative z-10 mx-auto grid max-w-[1500px] grid-cols-12 items-end gap-6 px-8 pt-2">
        <div className="col-span-12 space-y-4 lg:col-span-4">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.1 }}>
            <Nameplate name={person.name} rank={rank} title={title} size="lg" />
          </motion.div>
          <div className="text-[12.5px] text-fg-3">{lanPeer ? person.handle : `@${person.handle}`}</div>
          {!visiting && bio && <p className="max-w-[44ch] text-[13.5px] leading-relaxed text-fg-2">{bio}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {guild && !visiting && (
              <button type="button" onClick={() => go({ to: "guilds" })} className="flex items-center gap-2 rounded-full border border-line-2 px-3 py-1.5 text-[12px] hover:border-white/25">
                <Shield className="size-3.5 text-accent" /> {guild.name} · {guild.role}
              </button>
            )}
            {!visiting && <PinnedMedals size={34} />}
          </div>
        </div>

        <div className="col-span-12 lg:col-span-4">
          <Stage skin={skinSrc} room={room} rank={rank} onEdit={visiting ? undefined : () => setEditingHead(true)} />
        </div>

        <div className="col-span-12 grid grid-cols-2 gap-3 lg:col-span-4">
          <Plaque icon={<Clock className="size-3" />} label="Played" value={visiting ? "—" : `${Math.round(playMin / 60)} h`} />
          <Plaque icon={<Gamepad2 className="size-3" />} label="Sessions" value={visiting ? "—" : sessions} />
          <Plaque icon={<Award className="size-3" />} label="Achievement pts" value={visiting ? "—" : sum.points.toLocaleString()} sub={visiting ? undefined : <MedalTally counts={sum.medalCounts} className="mt-1 gap-2" />} />
          <Plaque icon={<Layers className="size-3" />} label="Level" value={rank.rank.level} sub={`${rank.rank.tier.name} · ${Math.round(rank.progress * 100)}% to next`} />
        </div>
      </div>

      {/* tabs */}
      <div className="relative z-10 mx-auto mt-6 max-w-[1500px] px-8 pb-20">
        {!visiting && (
          <div className="mb-4 flex items-center gap-1 border-b border-line">
            {(["overview", "achievements", "titles"] as SpaceTab[]).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={cn("relative px-3 pb-2.5 pt-1 text-[13px] font-medium capitalize", tab === t ? "text-fg" : "text-fg-3 hover:text-fg-2")}>
                {t}
                {tab === t && <motion.span layoutId="space-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ duration: 0.2 }} />}
              </button>
            ))}
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={visiting ? "v" : tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {visiting || tab === "overview" ? (
              <div className="grid grid-cols-12 gap-5">
                <div className="col-span-12 space-y-5 lg:col-span-4">
                  <TierCard rank={rank} onLadder={() => setLadder(true)} />
                  {!visiting && <PlaytimeDonut />}
                </div>
                <div className="col-span-12 lg:col-span-8">
                  <div className="mb-2 flex items-baseline justify-between">
                    <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Showcase</span>
                    {!visiting && (
                      <button type="button" onClick={() => setEditingRoom(true)} className="text-[11.5px] text-fg-3 hover:text-fg">
                        Choose builds
                      </button>
                    )}
                  </div>
                  {showcase.length ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {showcase.map((b) => (
                        <ShowcaseCard key={b.id} build={b} />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-line bg-ink-1 px-5 py-6 text-[13px] text-fg-3">{visiting ? `${person.name} hasn't showcased any builds yet.` : "Make a build and it shows up here."}</div>
                  )}
                  {!visiting && (
                    <div className="mt-5">
                      <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Equipped title</div>
                      <div className="flex items-center gap-3 rounded-2xl border border-line bg-ink-1 px-4 py-3">
                        <TitleTag name={myTitle.name} rarity={myTitle.rarity} />
                        <span className="text-[12px] text-fg-3">{myTitle.how}</span>
                        <div className="flex-1" />
                        <Button size="xs" variant="ghost" onClick={() => setTab("titles")}>
                          Change
                        </Button>
                      </div>
                      <RecentUnlocks className="mt-5" limit={4} />
                    </div>
                  )}
                </div>
              </div>
            ) : tab === "achievements" ? (
              <AchievementsPanel fixedTab="medals" />
            ) : (
              <TitlesOnly />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {!visiting && <WatchingEyes count={viewers.length} names={viewers.map((v) => v.name)} className="fixed bottom-5 left-[84px] z-20" />}

      <RoomEditor open={editingRoom} onClose={() => setEditingRoom(false)} />
      {!visiting && (
        <HeadEditor
          open={editingHead}
          onClose={() => setEditingHead(false)}
          value={mySkin}
          onSave={(v) => {
            setSkin(v);
            setEditingHead(false);
          }}
        />
      )}
      <Modal open={ladder} onClose={() => setLadder(false)} label="Ranks" className="w-[min(820px,calc(100vw-48px))]">
        <ModalHeader title="Ranks" sub="100 levels in ten tiers, Wood to Mythforged. Each tier has its own emblem, effects and unlocks." onClose={() => setLadder(false)} />
        <div className="max-h-[70vh] overflow-y-auto px-6 pb-6">
          <RankLadder current={rank.rank.level} />
        </div>
      </Modal>
    </div>
  );
}

/** Titles tab: the titles half of the achievements panel. */
function TitlesOnly() {
  return <AchievementsPanel fixedTab="titles" />;
}

