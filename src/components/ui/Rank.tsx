import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import { RANKS, TIERS, type Rank, type RankProgress, type Tier } from "@/lib/ranks";

const reducedMotion = () =>
  typeof document !== "undefined" && (document.documentElement.dataset.motion === "reduced" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/* ---------------------------------------------------------------- shapes */

/** Outline of each tier's emblem in a 64×64 box. */
const SHAPE: Record<string, string> = {
  // Plank shield
  wood: "M14 10 H50 Q54 10 54 14 V36 Q54 50 32 58 Q10 50 10 36 V14 Q10 10 14 10 Z",
  // Cobbled octagon
  stone: "M22 6 H42 L58 22 V42 L42 58 H22 L6 42 V22 Z",
  // Riveted hexagon
  copper: "M32 4 L56 18 V46 L32 60 L8 46 V18 Z",
  // Heater shield
  iron: "M10 8 H54 V30 Q54 48 32 60 Q10 48 10 30 Z",
  // Heater shield with a crest notch
  gold: "M10 10 L22 10 L32 4 L42 10 L54 10 V30 Q54 48 32 60 Q10 48 10 30 Z",
  // Rhombus
  lapis: "M32 4 L60 32 L32 60 L4 32 Z",
  // Long gem
  emerald: "M24 4 H40 L54 18 V46 L40 60 H24 L10 46 V18 Z",
  // Brilliant cut
  diamond: "M16 8 H48 L60 24 L32 60 L4 24 Z",
  // Spiked crest
  netherite: "M32 2 L38 14 L52 8 L48 22 L62 28 L50 36 L56 50 L42 48 L32 62 L22 48 L8 50 L14 36 L2 28 L16 22 L12 8 L26 14 Z",
  // Eight-point star
  mythforged: "M32 2 L38 20 L56 12 L46 28 L62 32 L46 36 L56 52 L38 44 L32 62 L26 44 L8 52 L18 36 L2 32 L18 28 L8 12 L26 20 Z",
};

/** Inner panel the level sits on. */
const INNER: Record<string, string> = {
  wood: "M17 15 H47 V35 Q47 45 32 51 Q17 45 17 35 Z",
  stone: "M24 13 H40 L51 24 V40 L40 51 H24 L13 40 V24 Z",
  copper: "M32 12 L49 22 V42 L32 52 L15 42 V22 Z",
  iron: "M17 15 H47 V30 Q47 43 32 52 Q17 43 17 30 Z",
  gold: "M17 16 H47 V30 Q47 43 32 52 Q17 43 17 30 Z",
  lapis: "M32 14 L50 32 L32 50 L14 32 Z",
  emerald: "M26 12 H38 L47 21 V43 L38 52 H26 L17 43 V21 Z",
  diamond: "M20 15 H44 L51 25 L32 50 L13 25 Z",
  netherite: "M32 16 L46 24 V40 L32 48 L18 40 V24 Z",
  mythforged: "M32 16 L46 24 V40 L32 48 L18 40 V24 Z",
};

function Effects({ tier, id, animated }: { tier: Tier; id: string; animated: boolean }) {
  const [a, b] = tier.colors;
  switch (tier.effect) {
    case "grain":
      return (
        <g stroke="rgb(0 0 0 / 0.22)" strokeWidth="1" fill="none">
          <path d="M12 22 H52 M12 34 H52 M14 46 H50" />
          <path d="M22 12 q3 4 0 8 M40 26 q-3 4 0 6 M28 38 q3 3 0 6" stroke="rgb(0 0 0 / 0.15)" />
        </g>
      );
    case "none":
      return (
        <g stroke="rgb(0 0 0 / 0.25)" strokeWidth="1" fill="none">
          <path d="M14 20 L22 26 L20 34 M50 18 L44 26 M46 46 L40 40 L42 34" />
        </g>
      );
    case "patina":
      return (
        <g>
          {[
            [12, 20],
            [52, 20],
            [12, 44],
            [52, 44],
            [32, 8],
            [32, 56],
          ].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill="rgb(255 255 255 / 0.55)" />
          ))}
          <ellipse cx="18" cy="48" rx="10" ry="6" fill={b} opacity="0.55">
            {animated && <animate attributeName="opacity" values="0.35;0.65;0.35" dur="6s" repeatCount="indefinite" />}
          </ellipse>
        </g>
      );
    case "sheen":
    case "sparkle":
      return (
        <g>
          <rect x="-30" y="0" width="16" height="64" fill="rgb(255 255 255 / 0.35)" transform="skewX(-20)" clipPath={`url(#c${id})`}>
            {animated && <animate attributeName="x" values="-40;90;90" keyTimes="0;0.45;1" dur="4.5s" repeatCount="indefinite" />}
          </rect>
          {tier.effect === "sparkle" &&
            [
              [10, 14, 0],
              [54, 20, 1.2],
              [48, 52, 2.1],
            ].map(([x, y, d]) => (
              <path key={`${x}`} d={`M${x} ${y - 4} L${x + 1} ${y - 1} L${x + 4} ${y} L${x + 1} ${y + 1} L${x} ${y + 4} L${x - 1} ${y + 1} L${x - 4} ${y} L${x - 1} ${y - 1} Z`} fill="#fff" opacity={animated ? 0 : 0.8}>
                {animated && <animate attributeName="opacity" values="0;1;0;0" keyTimes="0;0.15;0.3;1" dur="3s" begin={`${d}s`} repeatCount="indefinite" />}
              </path>
            ))}
        </g>
      );
    case "runes":
      return (
        <g>
          <circle cx="32" cy="32" r="29" fill="none" stroke={a} strokeOpacity="0.6" strokeWidth="1" strokeDasharray="2 4">
            {animated && <animateTransform attributeName="transform" type="rotate" from="0 32 32" to="360 32 32" dur="24s" repeatCount="indefinite" />}
          </circle>
          <circle cx="32" cy="32" r="24" fill="none" stroke={a} strokeOpacity="0.35" strokeWidth="0.8">
            {animated && <animate attributeName="stroke-opacity" values="0.15;0.6;0.15" dur="4s" repeatCount="indefinite" />}
          </circle>
        </g>
      );
    case "glint":
      return (
        <g stroke="rgb(255 255 255 / 0.3)" strokeWidth="0.8" fill="none">
          <path d="M24 4 L26 12 M40 4 L38 12 M10 18 L17 21 M54 18 L47 21 M10 46 L17 43 M54 46 L47 43 M24 60 L26 52 M40 60 L38 52" />
          <path d="M20 14 L28 30" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity={animated ? 0 : 0.6}>
            {animated && <animate attributeName="opacity" values="0;0.9;0;0" keyTimes="0;0.1;0.25;1" dur="5s" repeatCount="indefinite" />}
          </path>
        </g>
      );
    case "prism":
      return (
        <g>
          <g opacity="0.5">
            {animated && <animateTransform attributeName="transform" type="rotate" from="0 32 32" to="360 32 32" dur="30s" repeatCount="indefinite" />}
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} d="M32 32 L30 -4 L34 -4 Z" fill={`hsl(${i * 45} 90% 75%)`} transform={`rotate(${i * 45} 32 32)`} opacity="0.5" />
            ))}
          </g>
          <g stroke="rgb(255 255 255 / 0.4)" strokeWidth="0.8" fill="none">
            <path d="M16 8 L24 24 L32 8 L40 24 L48 8 M4 24 H60 M24 24 L32 60 L40 24" />
          </g>
        </g>
      );
    case "embers":
      return (
        <g>
          {[
            [18, 0],
            [32, 0.9],
            [46, 1.7],
            [26, 2.4],
          ].map(([x, d]) => (
            <circle key={x} cx={x} cy="60" r="1.3" fill="#ff8a3d" opacity={animated ? 0 : 0.8}>
              {animated && (
                <>
                  <animate attributeName="cy" values="58;6" dur="2.8s" begin={`${d}s`} repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0;1;0" dur="2.8s" begin={`${d}s`} repeatCount="indefinite" />
                </>
              )}
            </circle>
          ))}
        </g>
      );
    case "astral":
      return (
        <g>
          <g>
            {animated && <animateTransform attributeName="transform" type="rotate" from="0 32 32" to="360 32 32" dur="12s" repeatCount="indefinite" />}
            <circle cx="32" cy="1.5" r="1.6" fill="#fff" />
            <circle cx="62" cy="32" r="1.1" fill={a} />
            <circle cx="10" cy="54" r="1.3" fill="#fff" opacity="0.8" />
          </g>
        </g>
      );
  }
}

/** Tier emblem: per-tier shape, colours and (unless reduced motion) a subtle signature effect. */
export function RankEmblem({ rank, size = 40, glow, className, animated }: { rank: Rank; size?: number; glow?: boolean; className?: string; animated?: boolean }) {
  const id = useId().replace(/:/g, "");
  const tier = rank.tier;
  const [a, b] = tier.colors;
  const anim = (animated ?? size >= 30) && !reducedMotion();
  const shape = SHAPE[tier.id];
  const inner = INNER[tier.id];
  const dark = tier.id === "netherite";
  return (
    <svg viewBox="-4 -4 72 72" width={size} height={size} className={cn("shrink-0 overflow-visible", className)} aria-label={`Level ${rank.level}, ${rank.title}`}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <radialGradient id={`r${id}`} cx="0.5" cy="0.35" r="0.7">
          <stop offset="0" stopColor="rgb(255 255 255 / 0.28)" />
          <stop offset="1" stopColor="rgb(255 255 255 / 0)" />
        </radialGradient>
        <filter id={`f${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <clipPath id={`c${id}`}>
          <path d={shape} />
        </clipPath>
      </defs>
      {glow && <path d={shape} fill={tier.accent} opacity="0.45" filter={`url(#f${id})`} />}
      {tier.effect === "prism" || tier.effect === "runes" || tier.effect === "astral" ? <Effects tier={tier} id={id} animated={anim} /> : null}
      <path d={shape} fill={`url(#g${id})`} stroke={dark ? "#ff7a3d" : "rgb(255 255 255 / 0.4)"} strokeWidth={dark ? 1.4 : 1} />
      <g clipPath={`url(#c${id})`}>
        {tier.effect !== "prism" && tier.effect !== "runes" && tier.effect !== "astral" && <Effects tier={tier} id={id} animated={anim} />}
        <path d={shape} fill={`url(#r${id})`} />
      </g>
      <path d={inner} fill={dark ? "rgb(0 0 0 / 0.55)" : "rgb(0 0 0 / 0.42)"} stroke="rgb(255 255 255 / 0.12)" strokeWidth="0.8" />
      {rank.level === 100 && <path d="M20 4 L24 -2 L28 3 L32 -4 L36 3 L40 -2 L44 4 Z" fill="#ffd65c" stroke="#7a4a10" strokeWidth="0.8" />}
      <text x="32" y={tier.id === "lapis" || tier.id === "diamond" ? 38 : 39} textAnchor="middle" fontSize={rank.level >= 100 ? 14 : rank.level >= 10 ? 17 : 19} fontWeight="800" fill="#fff" fontFamily="Geist Variable, sans-serif" style={{ letterSpacing: "-0.04em" }}>
        {rank.level}
      </text>
    </svg>
  );
}

/** Thin XP bar in the tier's colours. */
export function XpBar({ p, className }: { p: RankProgress; className?: string }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-white/10", className)}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: `linear-gradient(90deg, ${p.rank.tier.colors[1]}, ${p.rank.tier.accent})` }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(2, p.progress * 100)}%` }}
        transition={{ duration: 0.8, ease: [0.2, 0.9, 0.1, 1] }}
      />
    </div>
  );
}

/** Emblem + title + tier, with an optional XP bar. */
export function RankBadge({ p, compact, className }: { p: RankProgress; compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <RankEmblem rank={p.rank} size={compact ? 28 : 46} glow={!compact} />
      <div className="min-w-0">
        <div className={cn("truncate font-semibold", compact ? "text-[12px]" : "text-[14px]")} style={{ color: p.rank.tier.accent }}>
          {p.rank.title}
        </div>
        <div className={cn("truncate text-fg-3", compact ? "text-[10.5px]" : "text-[11.5px]")}>
          {p.rank.tier.role} · Level {p.rank.level}
        </div>
        {!compact && p.next && (
          <div className="mt-1.5 w-44">
            <XpBar p={p} />
            <div className="mt-1 text-[10.5px] text-fg-4 tabular">
              {p.toNext.toLocaleString()} XP to level {p.next.level}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Tier-themed backdrop for banners and cards (static, no motion). */
export function tierBackdrop(tier: Tier): string {
  const [a, b] = tier.colors;
  return `radial-gradient(120% 140% at 0% 0%, color-mix(in oklab, ${a} 22%, transparent), transparent 55%), radial-gradient(90% 120% at 100% 100%, color-mix(in oklab, ${b} 28%, transparent), transparent 60%)`;
}

/** Ladder: tier rail on the left, the selected tier's ten levels and perks on the right. */
export function RankLadder({ current }: { current?: number }) {
  const currentTier = current ? Math.floor((current - 1) / 10) : 0;
  const [sel, setSel] = useState(currentTier);
  const tier = TIERS[sel];
  const levels = RANKS.slice(sel * 10, sel * 10 + 10);
  const reachedTier = current !== undefined && sel <= currentTier;
  return (
    <div className="grid grid-cols-[180px_1fr] gap-5">
      <div className="space-y-1">
        {TIERS.map((t, i) => {
          const locked = current === undefined || i > currentTier;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSel(i)}
              className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors", sel === i ? "bg-white/[0.07]" : "hover:bg-white/[0.03]")}
            >
              <RankEmblem rank={RANKS[i * 10]} size={26} animated={false} className={cn(locked && "opacity-40 grayscale")} />
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold" style={{ color: locked ? undefined : t.accent }}>
                  {t.name}
                </span>
                <span className="block text-[10.5px] text-fg-4 tabular">
                  Lv {i * 10 + 1}–{i * 10 + 10}
                </span>
              </span>
              {i === currentTier && <span className="size-1.5 rounded-full bg-accent" />}
            </button>
          );
        })}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tier.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <div className="relative overflow-hidden rounded-2xl border border-line p-5" style={{ background: tierBackdrop(tier) }}>
            <div className="flex items-center gap-4">
              <RankEmblem rank={levels[9]} size={76} glow />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-3">Tier {tier.index + 1} · {tier.role}</div>
                <div className="text-[24px] font-semibold tracking-tight" style={{ color: tier.accent }}>
                  {tier.name}
                </div>
                <div className="text-[12.5px] text-fg-3">{tier.blurb}</div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {tier.perks.map((p) => (
                <span key={p} className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px]", reachedTier ? "border-white/15 bg-black/30 text-fg-2" : "border-line text-fg-4")}>
                  {!reachedTier && <Lock className="size-2.5" />} {p}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-2">
            {levels.map((r) => {
              const reached = current !== undefined && r.level <= current;
              const here = current === r.level;
              return (
                <div
                  key={r.level}
                  className={cn(
                    "flex flex-col items-center rounded-xl border p-2 text-center",
                    here ? "border-accent/60 bg-accent/[0.08]" : reached ? "border-line-2 bg-ink-2" : "border-line bg-ink-1 opacity-55",
                  )}
                >
                  <RankEmblem rank={r} size={34} glow={here} animated={here} />
                  <div className="mt-1 text-[11.5px] font-semibold">{r.title}</div>
                  <div className="text-[10px] text-fg-4 tabular">{r.xp.toLocaleString()} XP</div>
                </div>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Small tier chip ("Iron IV") for lists. */
export function RankChip({ rank, className, children }: { rank: Rank; className?: string; children?: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[12px]", className)} style={{ color: rank.tier.accent }} title={`${rank.tier.role} · Level ${rank.level}`}>
      <RankEmblem rank={rank} size={20} animated={false} />
      <span className="truncate">{children ?? rank.title}</span>
    </span>
  );
}
