import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { ArrowLeft, Award, Check, Clock, Eye, Gamepad2, Layers, MessageSquare, Palette, Pencil, Shield, Sparkles, Trophy, UserPlus } from "lucide-react";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { CountUp, Embers, GradientText } from "@/components/ui/fx";
import { Avatar, Chip } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { RankBadge, RankEmblem, RankLadder } from "@/components/ui/Rank";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { hours, LOADER_LABEL } from "@/lib/format";
import { rankFor, type RankProgress } from "@/lib/ranks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go, useNav, type Route } from "@/stores/nav";
import { useMyRank, useProfile } from "@/stores/profile";
import { useSocial } from "@/stores/social";

type SpaceRoute = Extract<Route, { to: "space" }>;
type Room = "forge" | "night" | "sakura" | "deep";

const ROOMS: Record<Room, { label: string; sky: string; floor: string; glow: string; ember: string; wall: string }> = {
  forge: { label: "Forge", sky: "radial-gradient(120% 90% at 50% 0%, #3a1406 0%, #12070a 55%, #050305 100%)", floor: "#ff6b2c", glow: "255,107,44", ember: "255,140,60", wall: "linear-gradient(180deg,#2a0f08,#0c0507)" },
  night: { label: "Night sky", sky: "radial-gradient(120% 90% at 50% 0%, #10204a 0%, #070b1c 55%, #03040a 100%)", floor: "#6aa2ff", glow: "106,162,255", ember: "200,220,255", wall: "linear-gradient(180deg,#0e1838,#05070f)" },
  sakura: { label: "Sakura", sky: "radial-gradient(120% 90% at 50% 0%, #4a1036 0%, #1a0716 55%, #070308 100%)", floor: "#ff7ac8", glow: "255,122,200", ember: "255,180,220", wall: "linear-gradient(180deg,#3a0d2c,#0f040c)" },
  deep: { label: "Deep dark", sky: "radial-gradient(120% 90% at 50% 0%, #062c2c 0%, #041414 55%, #020606 100%)", floor: "#2cffd5", glow: "44,255,213", ember: "120,255,230", wall: "linear-gradient(180deg,#05302c,#020a0a)" },
};

/* -------------------------------------------------------------- voxel body */

/** A CSS 3D box, in voxel units (1 unit = `u` px). */
function Box({ w, h, d, x, y, z, color, u, face }: { w: number; h: number; d: number; x: number; y: number; z: number; color: string; u: number; face?: ReactNode }) {
  const W = w * u, H = h * u, D = d * u;
  const base: CSSProperties = { position: "absolute", left: "50%", top: "50%", backfaceVisibility: "hidden" };
  const shade = (k: number) => `color-mix(in oklab, ${color} ${k}%, black)`;
  return (
    <div style={{ position: "absolute", transformStyle: "preserve-3d", transform: `translate3d(${x * u}px, ${y * u}px, ${z * u}px)` }}>
      <div style={{ ...base, width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2, background: color, transform: `translateZ(${D / 2}px)` }}>{face}</div>
      <div style={{ ...base, width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2, background: shade(70), transform: `rotateY(180deg) translateZ(${D / 2}px)` }} />
      <div style={{ ...base, width: D, height: H, marginLeft: -D / 2, marginTop: -H / 2, background: shade(80), transform: `rotateY(90deg) translateZ(${W / 2}px)` }} />
      <div style={{ ...base, width: D, height: H, marginLeft: -D / 2, marginTop: -H / 2, background: shade(80), transform: `rotateY(-90deg) translateZ(${W / 2}px)` }} />
      <div style={{ ...base, width: W, height: D, marginLeft: -W / 2, marginTop: -D / 2, background: shade(112), transform: `rotateX(90deg) translateZ(${H / 2}px)` }} />
      <div style={{ ...base, width: W, height: D, marginLeft: -W / 2, marginTop: -D / 2, background: shade(55), transform: `rotateX(-90deg) translateZ(${H / 2}px)` }} />
    </div>
  );
}

/** Blocky player figure tinted from the user's hue; idles, waves, and turns to face the cursor. */
function VoxelAvatar({ hue, turn, u = 7 }: { hue: number; turn: number; u?: number }) {
  const shirt = `hsl(${hue} 62% 48%)`;
  const pants = `hsl(${(hue + 200) % 360} 35% 28%)`;
  const skin = "hsl(28 45% 68%)";
  const hair = `hsl(${(hue + 25) % 360} 35% 22%)`;
  const face = (
    <div className="relative size-full">
      <div className="absolute inset-x-0 top-0 h-[25%]" style={{ background: hair }} />
      <div className="absolute left-[18%] top-[45%] h-[14%] w-[14%] bg-white" />
      <div className="absolute left-[25%] top-[45%] h-[14%] w-[7%] bg-[#2a2a55]" />
      <div className="absolute right-[18%] top-[45%] h-[14%] w-[14%] bg-white" />
      <div className="absolute right-[18%] top-[45%] h-[14%] w-[7%] bg-[#2a2a55]" />
      <div className="absolute left-[37%] top-[72%] h-[8%] w-[26%] bg-[#8a4a3a]" />
    </div>
  );
  return (
    <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }} style={{ transformStyle: "preserve-3d" }}>
      <motion.div style={{ transformStyle: "preserve-3d", rotateY: turn }} className="relative">
        <Box u={u} w={8} h={8} d={8} x={0} y={-22} z={0} color={skin} face={face} />
        <Box u={u} w={8.6} h={2.2} d={8.6} x={0} y={-25.3} z={0} color={hair} />
        <Box u={u} w={8} h={12} d={4} x={0} y={-12} z={0} color={shirt} face={<div className="mx-auto mt-[30%] h-[18%] w-[40%] rounded-sm bg-white/25" />} />
        <motion.div style={{ transformStyle: "preserve-3d", transformOrigin: "50% 0" }} animate={{ rotateZ: [0, -150, -120, -150, 0, 0] }} transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 5, ease: "easeInOut" }}>
          <div style={{ transformStyle: "preserve-3d", transform: `translate3d(${-6 * u}px, ${-12 * u}px, 0)` }}>
            <Box u={u} w={4} h={12} d={4} x={0} y={0} z={0} color={shirt} />
          </div>
        </motion.div>
        <Box u={u} w={4} h={12} d={4} x={6} y={-12} z={0} color={shirt} />
        <Box u={u} w={4} h={12} d={4} x={-2} y={0} z={0} color={pants} />
        <Box u={u} w={4} h={12} d={4} x={2} y={0} z={0} color={pants} />
      </motion.div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------- room */

function Pedestal({ build, i, glow }: { build: Build; i: number; glow: string }) {
  return (
    <motion.button
      type="button"
      onClick={() => go({ to: "build", id: build.id })}
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 + i * 0.12, type: "spring", bounce: 0.3 }}
      whileHover={{ y: -10, scale: 1.04 }}
      className="group flex w-[170px] flex-col items-center"
    >
      <motion.div animate={{ y: [0, -8, 0], rotateY: [-6, 6, -6] }} transition={{ duration: 5 + i, repeat: Infinity, ease: "easeInOut" }} className="w-full" style={{ transformStyle: "preserve-3d" }}>
        <div className="overflow-hidden rounded-xl border border-white/15 bg-black/50 shadow-[0_20px_50px_-10px_rgb(0_0_0/0.9)] backdrop-blur" style={{ boxShadow: `0 0 40px -10px rgba(${glow},0.6), 0 20px 50px -10px rgb(0 0 0 / 0.9)` }}>
          <Cover hues={build.hues} seed={build.id} className="h-24" markClassName="h-[110%] right-[4%]" />
          <div className="px-3 py-2 text-left">
            <div className="truncate text-[12.5px] font-semibold">{build.name}</div>
            <div className="truncate text-[10.5px] text-white/55">
              {LOADER_LABEL[build.loader]} {build.mc} · {hours(build.playtimeMin)}
            </div>
          </div>
        </div>
      </motion.div>
      <div className="mt-4 h-3 w-[120px] rounded-[50%] bg-black/60 blur-[3px]" />
      <div className="-mt-2 h-8 w-[130px] rounded-b-lg border-x border-b border-white/10" style={{ background: `linear-gradient(180deg, rgba(${glow},0.35), rgba(0,0,0,0.6))` }} />
    </motion.button>
  );
}

function Plaque({ icon, label, value, sub }: { icon: ReactNode; label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-3 backdrop-blur-md">
      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/50">
        {icon} {label}
      </div>
      <div className="mt-1 text-[22px] font-semibold tracking-tight tabular">{value}</div>
      {sub && <div className="text-[11px] text-white/45">{sub}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ editor */

function ShowcaseEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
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
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Room</div>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(ROOMS) as Room[]).map((r) => (
              <button key={r} type="button" onClick={() => setRoom(r)} className={cn("relative h-16 overflow-hidden rounded-xl border text-left text-[12px] font-medium", room === r ? "border-accent" : "border-line hover:border-line-2")} style={{ background: ROOMS[r].sky }}>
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

/* -------------------------------------------------------------------- page */

function seedXp(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 400 + (h % 52_000);
}

/**
 * Your space: a small 3D room you (and friends visiting) can walk into,
 * with your figure, rank, stats, trophies and up to three showcased builds.
 * The camera follows the pointer; reduced motion keeps it still.
 */
export function SpacePage({ route }: { route: SpaceRoute }) {
  const me = useSocial((s) => s.me);
  const friend = useSocial((s) => (route.userId ? s.friends.find((f) => f.id === route.userId) : undefined));
  const visiting = !!route.userId && route.userId !== me.id;
  const builds = useApp((s) => s.builds);
  const sessions = useApp((s) => s.sessions.length);
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === s.activeId));
  const myRank = useMyRank();
  const card = useProfile((s) => s.card);
  const showcaseIds = useProfile((s) => s.showcase);
  const bio = useProfile((s) => s.bio);
  const roomKey = useProfile((s) => s.room);
  const [editing, setEditing] = useState(false);
  const [ladder, setLadder] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  const person = visiting && friend ? { name: friend.name, hue: friend.hue, avatar: friend.avatar, handle: friend.handle } : { name: me.name, hue: me.hue, avatar: me.avatar, handle: me.handle };
  const rank: RankProgress = visiting ? rankFor(seedXp(route.userId!)) : myRank;
  const room = ROOMS[visiting ? (["forge", "night", "sakura", "deep"] as Room[])[seedXp(route.userId!) % 4] : roomKey];
  const showcase = useMemo(() => {
    if (visiting) return [];
    const picked = showcaseIds.map((id) => builds.find((b) => b.id === id)).filter((b): b is Build => !!b);
    return picked.length ? picked : [...builds].sort((a, b) => b.playtimeMin - a.playtimeMin).slice(0, 3);
  }, [visiting, showcaseIds, builds]);
  const playMin = builds.reduce((a, b) => a + b.playtimeMin, 0);

  // Pointer-driven camera.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18 });
  const sy = useSpring(my, { stiffness: 60, damping: 18 });
  const rotY = useTransform(sx, [-1, 1], [-9, 9]);
  const rotX = useTransform(sy, [-1, 1], [6, -4]);
  const far = useTransform(sx, [-1, 1], [24, -24]);
  const near = useTransform(sx, [-1, 1], [-36, 36]);
  const turn = useTransform(sx, [-1, 1], [-35, 35]);
  const [turnNow, setTurnNow] = useState(0);
  useEffect(() => turn.on("change", (v) => setTurnNow(v)), [turn]);

  return (
    <div
      ref={stage}
      onPointerMove={(e) => {
        const r = stage.current?.getBoundingClientRect();
        if (!r) return;
        mx.set(((e.clientX - r.left) / r.width) * 2 - 1);
        my.set(((e.clientY - r.top) / r.height) * 2 - 1);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      className="relative h-full min-h-[680px] overflow-hidden"
      style={{ background: room.sky, perspective: 1400 }}
    >
      <Embers count={48} color={room.ember} className="opacity-70" />

      {/* back wall + banner */}
      <motion.div style={{ x: far }} className="pointer-events-none absolute inset-x-[-5%] top-0 h-[58%]">
        <div className="absolute inset-0 opacity-90" style={{ background: room.wall, maskImage: "linear-gradient(180deg, transparent, #000 30%, #000 80%, transparent)" }} />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)", backgroundSize: "48px 48px" }}
        />
        <div className="absolute left-1/2 top-[14%] -translate-x-1/2 select-none whitespace-nowrap text-[120px] font-black uppercase leading-none tracking-[0.08em] text-white/[0.04]">{person.name}</div>
      </motion.div>

      {/* floor */}
      <motion.div style={{ rotateX: rotX, rotateY: rotY, transformStyle: "preserve-3d" }} className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] origin-top">
        <div
          className="absolute inset-[-40%_-30%_0_-30%]"
          style={{
            transform: "rotateX(62deg)",
            transformOrigin: "50% 0%",
            backgroundImage: `linear-gradient(${room.floor}33 1px, transparent 1px), linear-gradient(90deg, ${room.floor}33 1px, transparent 1px)`,
            backgroundSize: "64px 64px",
            maskImage: "radial-gradient(70% 80% at 50% 10%, #000 20%, transparent 75%)",
          }}
        />
        <div className="absolute left-1/2 top-[8%] h-[220px] w-[620px] -translate-x-1/2 rounded-[50%] blur-3xl" style={{ background: `radial-gradient(closest-side, rgba(${room.glow},0.35), transparent)` }} />
      </motion.div>

      {/* top bar */}
      <div className="relative z-10 flex items-center gap-3 px-8 pt-6">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => (useNav.getState().stack.length ? useNav.getState().back() : go({ to: "settings", section: "account" }))}>
          Back
        </Button>
        {visiting ? (
          <Chip icon={<Eye className="size-3" />} className="bg-black/40 backdrop-blur">
            Visiting
          </Chip>
        ) : (
          <Chip icon={<Sparkles className="size-3" />} className="bg-black/40 backdrop-blur">
            Your space · this is what friends see
          </Chip>
        )}
        <div className="flex-1" />
        {visiting ? (
          <>
            <Button size="sm" variant="secondary" icon={<MessageSquare className="size-3.5" />} onClick={() => friend && useSocial.getState().openThread(friend.id)}>
              Message
            </Button>
            {!friend && (
              <Button size="sm" variant="primary" icon={<UserPlus className="size-3.5" />}>
                Add friend
              </Button>
            )}
          </>
        ) : (
          <>
            <Button size="sm" variant="secondary" icon={<Palette className="size-3.5" />} onClick={() => setEditing(true)}>
              Room & showcase
            </Button>
            <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => go({ to: "settings", section: "account" })}>
              Profile
            </Button>
          </>
        )}
      </div>

      {/* identity + figure */}
      <div className="relative z-10 mx-auto grid max-w-[1320px] grid-cols-12 gap-6 px-8 pt-4">
        <motion.div style={{ x: far }} className="col-span-12 flex flex-col gap-4 lg:col-span-4">
          <div className="flex items-center gap-3">
            <Avatar name={person.name} hue={person.hue} src={person.avatar} size={52} />
            <div className="min-w-0">
              <div className="truncate text-[26px] font-semibold tracking-tight">
                <GradientText from={rank.rank.tier.colors[0]} to={rank.rank.tier.colors[1]}>
                  {person.name}
                </GradientText>
              </div>
              <div className="truncate text-[12.5px] text-white/55">@{person.handle}</div>
            </div>
          </div>
          {!visiting && bio && <p className="max-w-[40ch] text-[13.5px] leading-relaxed text-white/70">{bio}</p>}
          <button type="button" onClick={() => setLadder(true)} className="w-fit rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-left backdrop-blur-md transition-colors hover:border-white/25">
            <RankBadge p={rank} />
            <div className="mt-2 flex items-center gap-1 text-[11px] text-white/45">
              <Layers className="size-3" /> See all 30 ranks
            </div>
          </button>
          {guild && !visiting && (
            <button type="button" onClick={() => go({ to: "guilds" })} className="flex w-fit items-center gap-2 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-[12px] backdrop-blur-md hover:border-white/25">
              <Shield className="size-3.5 text-accent" /> {guild.name} · {guild.role}
            </button>
          )}
        </motion.div>

        <div className="col-span-12 flex h-[340px] items-end justify-center lg:col-span-4" style={{ perspective: 900 }}>
          <motion.div style={{ x: near, rotateX: rotX, transformStyle: "preserve-3d" }} className="relative mb-6">
            <div className="absolute left-1/2 top-[44px] h-6 w-36 -translate-x-1/2 rounded-[50%] blur-md" style={{ background: `rgba(${room.glow},0.45)` }} />
            <div className="relative" style={{ transform: "translateY(-30px)", transformStyle: "preserve-3d" }}>
              <VoxelAvatar hue={person.hue} turn={turnNow} />
            </div>
            <motion.div className="absolute -top-[300px] left-1/2 -translate-x-1/2" animate={{ y: [0, -8, 0], rotateY: [0, 360] }} transition={{ y: { duration: 3, repeat: Infinity }, rotateY: { duration: 12, repeat: Infinity, ease: "linear" } }}>
              <RankEmblem rank={rank.rank} size={46} glow />
            </motion.div>
          </motion.div>
        </div>

        <motion.div style={{ x: far }} className="col-span-12 grid grid-cols-2 content-start gap-3 lg:col-span-4">
          <Plaque icon={<Clock className="size-3" />} label="Played" value={visiting ? "—" : <CountUp value={playMin / 60} format={(n) => `${Math.round(n)} h`} />} />
          <Plaque icon={<Gamepad2 className="size-3" />} label="Sessions" value={visiting ? "—" : <CountUp value={sessions} />} />
          <Plaque icon={<Trophy className="size-3" />} label="Score" value={<CountUp value={card?.score ?? rank.xp} />} sub={card?.rank ? `#${card.rank} overall` : undefined} />
          <Plaque icon={<Award className="size-3" />} label="Achievements" value={<CountUp value={card?.achievements ?? 0} />} sub={card?.activeTitle ?? undefined} />
        </motion.div>
      </div>

      {/* showcase */}
      <motion.div style={{ x: near }} className="relative z-10 mt-6 flex flex-wrap items-end justify-center gap-10 px-8 pb-16">
        <AnimatePresence>
          {showcase.map((b, i) => (
            <Pedestal key={b.id} build={b} i={i} glow={room.glow} />
          ))}
        </AnimatePresence>
        {!showcase.length && (
          <div className="rounded-2xl border border-white/10 bg-black/35 px-5 py-4 text-[13px] text-white/60 backdrop-blur-md">
            {visiting ? `${person.name} hasn't showcased any builds yet.` : "Make a build and it shows up here."}
          </div>
        )}
      </motion.div>

      <ShowcaseEditor open={editing} onClose={() => setEditing(false)} />
      <Modal open={ladder} onClose={() => setLadder(false)} label="Ranks" className="w-[min(760px,calc(100vw-48px))]">
        <ModalHeader title="Ranks" sub="Earn XP by playing, joining events and helping your guild. Six tiers, five levels each." onClose={() => setLadder(false)} />
        <div className="max-h-[70vh] overflow-y-auto px-6 pb-6">
          <RankLadder current={rank.rank.level} />
        </div>
      </Modal>
    </div>
  );
}
