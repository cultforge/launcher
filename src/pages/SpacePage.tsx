import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Award, Check, Clock, Eye, Gamepad2, Globe, Layers, MessageSquare, Palette, RefreshCw, Shield, Smile, Sparkles, Trophy, UserCheck, UserPlus } from "lucide-react";
import { AchievementsPanel, MedalTally, Nameplate, PinnedMedals, TitleTag } from "@/components/achievements/Achievements";
import { HeadEditor } from "@/components/head/HeadEditor";
import { SkinFigure } from "@/components/head/SkinFigure";
import { McHead } from "@/components/head/McHead";
import { WatchingEyes } from "@/components/head/Eyes";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Avatar, Chip } from "@/components/ui/kit";
import { GameStatsCard } from "@/components/standing/GameStats";
import { GuildmatesNow, MateStatus } from "@/components/guilds/GuildmatesNow";
import { FeaturedStrip, ServerAchievements, ServerTitles, StandingCard, TierChip } from "@/components/standing/Standing";
import { JournalEditor, PageEditor } from "@/components/space/PageEditor";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { RankEmblem, RankLadder, tierBackdrop } from "@/components/ui/Rank";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { hours, LOADER_LABEL } from "@/lib/format";
import { nextTier, type RankProgress } from "@/lib/ranks";
import { skinUrl } from "@/lib/skin";
import { avatarUrl, hueFor } from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { useAchievementSummary, useEquippedTitle, useMyRank } from "@/stores/achievements";
import { useApp } from "@/stores/app";
import { takeOffSkin, userSkin, type EquippedSkin } from "@/stores/cultstore";
import { useGuilds } from "@/stores/guilds";
import { Family } from "@/components/space/Family";
import { go, useNav, type Route, type SpaceTab } from "@/stores/nav";
import { PAGE, useProfile, type Pose, type ProfileCard } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { useSpaceViewers } from "@/stores/spaceViews";
import { PlaytimeDonut, RecentUnlocks } from "@/components/home/Mx03Widgets";
import { useLobby } from "@/stores/lobby";
import { skinFromFace } from "@/lib/face";
import { loadCard, requestFriend, titleRarity, useStanding } from "@/stores/standing";

type SpaceRoute = Extract<Route, { to: "space" }>;
type Room = "forge" | "night" | "sakura" | "deep";

/** Rooms are lighting presets now: a tinted key light from above, on black. */
const ROOMS: Record<Room, { label: string; light: string; rim: string }> = {
  forge: { label: "Forge", light: "255 120 60", rim: "#ff7a3d" },
  night: { label: "Night sky", light: "110 150 255", rim: "#6aa2ff" },
  sakura: { label: "Sakura", light: "255 130 200", rim: "#ff7ac8" },
  deep: { label: "Deep dark", light: "60 240 210", rim: "#2cffd5" },
};

/* ---------------------------------------------------------------- stage */

/** The head on a lit plinth; the one moving thing on the page, and it moves calmly. */
function Stage({ pose, skin, figure, portrait, room, rank, onEdit }: { pose: Pose; skin?: string; figure?: EquippedSkin | null; portrait?: { name: string; hue: number; src?: string }; room: (typeof ROOMS)[Room]; rank?: RankProgress; onEdit?: () => void }) {
  const [phase, setPhase] = useState<"intro" | "loop">("intro");
  return (
    <div className="relative flex h-[380px] flex-col items-center justify-end">
      {/* key light */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-full" style={{ background: `radial-gradient(38% 70% at 50% 30%, rgb(${room.light} / 0.16), transparent 70%)` }} />
      <div className="relative mb-[54px]">
        {figure ? (
          <SkinFigure src={figure.src} slim={figure.slim} pose={pose} height={290} drag label={`${portrait?.name ?? "Your"} skin`} />
        ) : skin ? (
          <McHead skin={skin} size={180} phase={phase} follow onIntroEnd={() => setPhase("loop")} />
        ) : portrait ? (
          // We don't know other players' Minecraft skins: show their CultForge picture instead of inventing a head.
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <Avatar name={portrait.name} hue={portrait.hue} src={portrait.src} size={150} square className="shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)]" />
          </motion.div>
        ) : null}
      </div>
      {/* plinth */}
      <div className="absolute bottom-6 left-1/2 h-[46px] w-[300px] -translate-x-1/2">
        <div className="absolute inset-0 rounded-[50%] border" style={{ borderColor: `color-mix(in oklab, ${room.rim} 55%, transparent)`, background: `radial-gradient(closest-side, rgb(${room.light} / 0.18), transparent)` }} />
        <div className="absolute inset-x-[18%] inset-y-[22%] rounded-[50%] bg-black/70" />
      </div>
      <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center gap-2">
        {rank && <RankEmblem rank={rank.rank} size={30} animated={false} />}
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
      <ModalHeader title="Edit your space" sub="The room and bio also show on your public page." onClose={onClose} />
      <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 pb-6">
        <div>
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Room</div>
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
 * medals, stats and showcased builds, plus your CultForge standing.
 * Visiting someone shows their real CultForge card (score, worldwide rank,
 * tier, title, featured achievements); launcher-only things (level, medals,
 * showcase, head) stay on their PC and aren't invented here. When someone
 * is looking at your space, a pair of eyes in the corner tells you.
 */
export function SpacePage({ route }: { route: SpaceRoute }) {
  const me = useSocial((s) => s.me);
  const friends = useSocial((s) => s.friends);
  const requests = useSocial((s) => s.requests);
  const visiting = !!route.userId && route.userId !== me.id;
  const friend = visiting ? friends.find((f) => f.id === route.userId) : undefined;
  const lanId = route.userId?.startsWith("lan:") ? route.userId.slice(4) : null;
  const lanPeer = useLobby((st) => (lanId ? st.peers.find((x) => x.id === lanId) : undefined));
  /** A CultForge player (not a LAN launcher): their card comes from the server. */
  const remoteId = visiting && !lanId ? route.userId! : null;
  const cardState = useStanding((s) => (remoteId ? s.cards[remoteId] : undefined));
  useEffect(() => {
    if (remoteId) void loadCard(remoteId);
  }, [remoteId]);
  // Tell that launcher we are looking: it shows a pair of eyes.
  useEffect(() => {
    if (!lanId) return;
    useLobby.getState().setViewing(lanId);
    return () => useLobby.getState().setViewing(null);
  }, [lanId]);
  // The CultStore skin this player wears; your own only matters once you wear one.
  const skinOf = lanId ? "" : (remoteId ?? me.id);
  const [worn, setWorn] = useState<{ of: string; skin: EquippedSkin | null } | null>(null);
  useEffect(() => {
    if (!native || !skinOf) return;
    let live = true;
    void userSkin(skinOf).then((skin) => live && setWorn({ of: skinOf, skin }));
    return () => {
      live = false;
    };
  }, [skinOf]);
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions.length);
  const guilds = useGuilds((s) => s.guilds);
  const activeId = useGuilds((s) => s.activeId);
  const guild = guilds.find((g) => g.id === activeId);
  const myRank = useMyRank();
  const myTitle = useEquippedTitle();
  const sum = useAchievementSummary();
  const myCard = useProfile((s) => s.card);
  const showcaseIds = useProfile((s) => s.showcase);
  const bio = useProfile((s) => s.bio);
  const roomKey = useProfile((s) => s.room);
  const mySkin = useProfile((s) => s.skin);
  const setSkin = useProfile((s) => s.setSkin);
  const pose = useProfile((s) => s.page.pose ?? PAGE.pose);
  const [editingPage, setEditingPage] = useState(false);
  const serverTitles = useStanding((s) => s.titles);
  const [editingRoom, setEditingRoom] = useState(false);
  const [editingHead, setEditingHead] = useState(false);
  const [ladder, setLadder] = useState(false);
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState<SpaceTab>(route.tab ?? "overview");
  useEffect(() => setTab(route.tab ?? "overview"), [route.tab]);
  const viewers = useSpaceViewers(!visiting);

  const card: ProfileCard | null = cardState?.status === "ready" ? cardState.data : null;
  const cardTitle = card?.activeTitle ? serverTitles.find((t) => t.id === card.activeTitle) : undefined;
  const person = lanPeer
    ? { name: lanPeer.name, handle: `on your network · ${lanPeer.addr}` }
    : visiting
      ? { name: card?.name ?? friend?.name ?? "Player", handle: card?.handle ?? friend?.handle ?? "" }
      : { name: me.name, handle: me.handle };
  const lanFace = lanPeer?.face;
  const skinSrc = useMemo(() => (lanFace ? skinFromFace(lanFace) || undefined : visiting ? undefined : skinUrl(mySkin)), [mySkin, lanFace, visiting]);
  // Your own head design wins over an older store skin.
  const figure = worn?.of === skinOf && (visiting || mySkin.kind === "file") ? worn.skin : null;
  const portrait = remoteId ? { name: person.name, hue: friend?.hue ?? hueFor(remoteId), src: friend?.avatar ?? (native ? avatarUrl(remoteId) : undefined) } : undefined;
  const room = ROOMS[visiting ? "night" : roomKey];
  const showcase = useMemo(() => {
    if (visiting) return [];
    const picked = showcaseIds.map((id) => builds.find((b) => b.id === id)).filter((b): b is Build => !!b);
    return picked.length ? picked : [...builds].sort((a, b) => b.playtimeMin - a.playtimeMin).slice(0, 3);
  }, [visiting, showcaseIds, builds]);
  const playMin = builds.reduce((a, b) => a + b.playtimeMin, 0);
  const back = () => (useNav.getState().stack.length ? useNav.getState().back() : go({ to: "home" }));
  const outgoing = remoteId ? requests.find((r) => r.direction === "out" && r.peerId === remoteId) : undefined;
  const incoming = remoteId ? requests.find((r) => r.direction === "in" && r.peerId === remoteId) : undefined;
  const addFriend = async () => {
    if (!remoteId) return;
    setSending(true);
    await requestFriend(remoteId, person.handle ? `@${person.handle}` : person.name);
    setSending(false);
  };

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
            {remoteId && !friend && incoming && (
              <Button size="sm" variant="primary" icon={<UserCheck className="size-3.5" />} onClick={() => useSocial.getState().accept(incoming.id)}>
                Accept request
              </Button>
            )}
            {remoteId && !friend && !incoming && (
              <Button size="sm" variant={outgoing ? "secondary" : "primary"} icon={outgoing ? <Check className="size-3.5" /> : <UserPlus className="size-3.5" />} disabled={!!outgoing || sending || cardState?.status === "error"} loading={sending} onClick={() => void addFriend()}>
                {outgoing ? "Request sent" : "Add friend"}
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
            <Button size="sm" variant="primary" icon={<Globe className="size-3.5" />} onClick={() => setEditingPage(true)}>
              Public page
            </Button>
          </>
        )}
      </div>

      {/* hero: identity · head · stats */}
      <div className="relative z-10 mx-auto grid max-w-[1500px] grid-cols-12 items-end gap-6 px-8 pt-2">
        <div className="col-span-12 space-y-4 lg:col-span-4">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.1 }}>
            {visiting ? (
              <div className="rounded-2xl border border-line bg-ink-1 p-4">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[22px] font-semibold tracking-tight">{person.name}</span>
                  {cardTitle && <TitleTag name={cardTitle.name} rarity={titleRarity(cardTitle)} />}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[12px] text-fg-3">
                  {card ? (
                    <>
                      <TierChip tier={card.tier} className="h-5 px-1.5 text-[10.5px]" />
                      <span>{card.rank ? `#${card.rank.toLocaleString()} worldwide` : "Not ranked yet"}</span>
                    </>
                  ) : lanPeer ? (
                    <span>A launcher on your network</span>
                  ) : cardState?.status === "error" ? (
                    <span>Profile unavailable</span>
                  ) : (
                    <span>Loading profile…</span>
                  )}
                </div>
              </div>
            ) : (
              <Nameplate name={person.name} rank={myRank} title={myTitle} size="lg" />
            )}
          </motion.div>
          {person.handle && <div className="text-[12.5px] text-fg-3">{lanPeer ? person.handle : `@${person.handle}`}</div>}
          {remoteId && <MateStatus userId={remoteId} />}
          {!visiting && bio && <p className="max-w-[44ch] text-[13.5px] leading-relaxed text-fg-2">{bio}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {guild && !visiting && (
              <button type="button" onClick={() => go({ to: "guilds" })} className="flex items-center gap-2 rounded-full border border-line-2 px-3 py-1.5 text-[12px] hover:border-white/25">
                <Shield className="size-3.5 text-accent" /> {guild.name} · {guild.role}
              </button>
            )}
            {!visiting && <PinnedMedals size={34} />}
          </div>
          {visiting ? card && <FeaturedStrip card={card} /> : myCard && <FeaturedStrip card={myCard} />}
        </div>

        <div className="col-span-12 lg:col-span-4">
          <Stage pose={visiting ? "stand" : pose} skin={skinSrc} figure={figure} portrait={portrait} room={room} rank={visiting ? undefined : myRank} onEdit={visiting ? undefined : () => setEditingHead(true)} />
        </div>

        <div className="col-span-12 grid grid-cols-2 gap-3 lg:col-span-4">
          {visiting ? (
            <>
              <Plaque icon={<Trophy className="size-3" />} label="Score" value={card ? Math.round(card.score).toLocaleString() : "—"} />
              <Plaque icon={<Globe className="size-3" />} label="Worldwide" value={card?.rank ? `#${card.rank.toLocaleString()}` : "—"} />
              <Plaque icon={<Award className="size-3" />} label="Achievements" value={card ? card.achievements.length : "—"} sub="verified on CultForge" />
              <Plaque icon={<Layers className="size-3" />} label="Titles" value={card ? card.titles.length : "—"} />
            </>
          ) : (
            <>
              <Plaque icon={<Clock className="size-3" />} label="Played" value={`${Math.round(playMin / 60)} h`} />
              <Plaque icon={<Gamepad2 className="size-3" />} label="Sessions" value={sessions} />
              <Plaque icon={<Award className="size-3" />} label="Achievement pts" value={sum.points.toLocaleString()} sub={<MedalTally counts={sum.medalCounts} className="mt-1 gap-2" />} />
              <Plaque icon={<Layers className="size-3" />} label="Level" value={myRank.rank.level} sub={`${myRank.rank.tier.name} · ${Math.round(myRank.progress * 100)}% to next`} />
            </>
          )}
        </div>
      </div>

      {/* tabs */}
      <div className="relative z-10 mx-auto mt-6 max-w-[1500px] px-8 pb-20">
        {!visiting && (
          <div className="mb-4 flex items-center gap-1 border-b border-line">
            {(["overview", "family", "journal", "achievements", "titles"] as SpaceTab[]).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={cn("relative px-3 pb-2.5 pt-1 text-[13px] font-medium capitalize", tab === t ? "text-fg" : "text-fg-3 hover:text-fg-2")}>
                {t}
                {tab === t && <motion.span layoutId="space-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ duration: 0.2 }} />}
              </button>
            ))}
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={visiting ? "v" : tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {visiting ? (
              <VisitorBody remoteId={remoteId} name={person.name} state={cardState} lan={!!lanPeer} />
            ) : tab === "overview" ? (
              <div className="grid grid-cols-12 gap-5">
                <div className="col-span-12 space-y-5 lg:col-span-4">
                  <TierCard rank={myRank} onLadder={() => setLadder(true)} />
                  {myCard && <StandingCard card={myCard} mine />}
                  <GameStatsCard userId="me" />
                  <GuildmatesNow />
                  <PlaytimeDonut />
                </div>
                <div className="col-span-12 lg:col-span-8">
                  <div className="mb-2 flex items-baseline justify-between">
                    <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Showcase</span>
                    <button type="button" onClick={() => setEditingRoom(true)} className="text-[11.5px] text-fg-3 hover:text-fg">
                      Choose builds
                    </button>
                  </div>
                  {showcase.length ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {showcase.map((b) => (
                        <ShowcaseCard key={b.id} build={b} />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-line bg-ink-1 px-5 py-6 text-[13px] text-fg-3">Make a build and it shows up here.</div>
                  )}
                  <div className="mt-5">
                    <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Equipped title</div>
                    <div className="flex items-center gap-3 rounded-2xl border border-line bg-ink-1 px-4 py-3">
                      <TitleTag name={myTitle.name} rarity={myTitle.rarity} />
                      <span className="truncate text-[12px] text-fg-3">{myTitle.source === "cultforge" ? `CultForge title · ${myTitle.how}` : `Launcher title · ${myTitle.how}`}</span>
                      <div className="flex-1" />
                      <Button size="xs" variant="ghost" onClick={() => setTab("titles")}>
                        Change
                      </Button>
                    </div>
                    <RecentUnlocks className="mt-5" limit={4} />
                  </div>
                </div>
              </div>
            ) : tab === "family" ? (
              <Family />
            ) : tab === "journal" ? (
              <div className="max-w-[760px]">
                <JournalEditor />
              </div>
            ) : tab === "achievements" ? (
              <div className="space-y-8">
                <ServerAchievements />
                <LocalHeading title="Launcher medals" hint="Measured by this launcher on this PC from your builds, sessions and friends. They add XP to your level." />
                <AchievementsPanel fixedTab="medals" />
              </div>
            ) : (
              <div className="space-y-8">
                <ServerTitles />
                <LocalHeading title="Launcher titles" hint="Unlocked by your launcher level and medals. A launcher title shows on your nameplate on this PC only." />
                <TitlesOnly />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {!visiting && <WatchingEyes count={viewers.length} names={viewers.map((v) => v.name)} className="fixed bottom-5 left-[200px] z-20" />}

      {!visiting && <PageEditor open={editingPage} onClose={() => setEditingPage(false)} />}
      <RoomEditor open={editingRoom} onClose={() => setEditingRoom(false)} />
      {!visiting && (
        <HeadEditor
          open={editingHead}
          onClose={() => setEditingHead(false)}
          value={mySkin}
          onSave={(v) => {
            setSkin(v);
            if (worn?.skin) takeOffSkin();
            setWorn(null);
            setEditingHead(false);
          }}
        />
      )}
      <Modal open={ladder} onClose={() => setLadder(false)} label="Ranks" className="w-[min(820px,calc(100vw-48px))]">
        <ModalHeader title="Ranks" sub="100 levels in ten tiers, Wood to Mythforged. Each tier has its own emblem, effects and unlocks." onClose={() => setLadder(false)} />
        <div className="max-h-[70vh] overflow-y-auto px-6 pb-6">
          <RankLadder current={myRank.rank.level} />
        </div>
      </Modal>
    </div>
  );
}

function LocalHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="border-t border-line pt-6">
      <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">{title}</div>
      <div className="mt-0.5 text-[12px] text-fg-4">{hint}</div>
    </div>
  );
}

/** What a visitor sees below the hero: the player's CultForge card, nothing invented. */
function VisitorBody({ remoteId, name, state, lan }: { remoteId: string | null; name: string; state: ReturnType<typeof useStanding.getState>["cards"][string] | undefined; lan: boolean }) {
  const catalog = useStanding((s) => s.achievements);
  if (lan || !remoteId)
    return (
      <div className="rounded-2xl border border-line bg-ink-1 px-5 py-6 text-[13px] text-fg-3">
        {name} is a launcher on your network. Their CultForge profile shows here once you're friends on CultForge.
      </div>
    );
  if (!state || state.status === "loading") return <div className="rounded-2xl border border-line bg-ink-1 px-5 py-6 text-[13px] text-fg-3">Loading {name}'s profile…</div>;
  if (state.status === "error")
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-ink-1 px-5 py-5 text-[13px] text-fg-3">
        <span className="flex-1">{state.notFound ? "This player doesn't exist, or deleted their account." : `Their profile couldn't load: ${state.error}`}</span>
        {!state.notFound && (
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => void loadCard(remoteId, true)}>
            Retry
          </Button>
        )}
      </div>
    );
  const card = state.data;
  const got = card.achievements.map((a) => ({ a, def: catalog.find((x) => x.id === a.id) }));
  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 space-y-5 lg:col-span-4">
        <StandingCard card={card} />
        <GameStatsCard userId={remoteId} name={name} />
      </div>
      <div className="col-span-12 lg:col-span-8">
        <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">CultForge achievements</div>
        {got.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {got.map(({ a, def }) => (
              <div key={a.id} className="flex items-center gap-3 rounded-xl border border-line-2 bg-ink-2 px-3 py-2.5">
                <Award className="size-4 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{def?.name ?? a.id.replace(/_/g, " ")}</div>
                  {def?.description && <div className="truncate text-[11.5px] text-fg-3">{def.description}</div>}
                </div>
                {card.featured.includes(a.id) && <Chip className="h-5">Featured</Chip>}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-ink-1 px-5 py-6 text-[13px] text-fg-3">{name} hasn't unlocked any CultForge achievements yet.</div>
        )}
        <p className="mt-3 text-[11.5px] text-fg-4">Launcher level, medals and showcase builds live on {name}'s PC and aren't shared.</p>
      </div>
    </div>
  );
}

/** Titles tab: the titles half of the achievements panel. */
function TitlesOnly() {
  return <AchievementsPanel fixedTab="titles" />;
}

