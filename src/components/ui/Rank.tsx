import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { division, RANKS, type Rank, type RankProgress } from "@/lib/ranks";

/** Hexagonal emblem: tier gradient, facets that get richer with each tier, level in the middle. */
export function RankEmblem({ rank, size = 40, glow, className }: { rank: Rank; size?: number; glow?: boolean; className?: string }) {
  const id = useId().replace(/:/g, "");
  const [a, b] = rank.tier.colors;
  const tierIndex = Math.floor((rank.level - 1) / 5);
  return (
    <svg viewBox="0 0 48 52" width={size} height={size * (52 / 48)} className={cn("shrink-0", className)} aria-label={`Level ${rank.level} ${rank.title}`}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <filter id={`f${id}`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      {glow && <polygon points="24,2 45,14 45,38 24,50 3,38 3,14" fill={a} opacity="0.55" filter={`url(#f${id})`} />}
      <polygon points="24,2 45,14 45,38 24,50 3,38 3,14" fill={`url(#g${id})`} stroke="rgb(255 255 255 / 0.35)" strokeWidth="1" />
      <polygon points="24,8 40,17 40,35 24,44 8,35 8,17" fill="rgb(0 0 0 / 0.38)" />
      {tierIndex >= 1 && <polygon points="24,8 40,17 24,26 8,17" fill="rgb(255 255 255 / 0.10)" />}
      {tierIndex >= 3 && <path d="M24 2 L24 8 M45 14 L40 17 M3 14 L8 17" stroke="rgb(255 255 255 / 0.5)" strokeWidth="1.2" />}
      {tierIndex >= 4 && <circle cx="24" cy="5.5" r="1.6" fill="#fff" />}
      <text x="24" y="31" textAnchor="middle" fontSize={rank.level >= 10 ? 15 : 17} fontWeight="700" fill="#fff" fontFamily="Geist Variable, sans-serif">
        {rank.level}
      </text>
    </svg>
  );
}

/** Emblem + title + tier, with an optional XP bar. */
export function RankBadge({ p, compact, className }: { p: RankProgress; compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <RankEmblem rank={p.rank} size={compact ? 26 : 40} glow={!compact} />
      <div className="min-w-0">
        <div className={cn("truncate font-semibold", compact ? "text-[12px]" : "text-[14px]")} style={{ color: p.rank.tier.colors[0] }}>
          {p.rank.title}
        </div>
        <div className={cn("truncate text-fg-3", compact ? "text-[10.5px]" : "text-[11.5px]")}>
          {p.rank.tier.name} {division(p.rank.level)} · Level {p.rank.level}
        </div>
        {!compact && p.next && (
          <div className="mt-1.5 w-40">
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${p.rank.tier.colors[0]}, ${p.rank.tier.colors[1]})` }} initial={{ width: 0 }} animate={{ width: `${p.progress * 100}%` }} transition={{ duration: 0.8, ease: [0.2, 0.9, 0.1, 1] }} />
            </div>
            <div className="mt-1 text-[10.5px] text-fg-4 tabular">
              {p.toNext.toLocaleString()} XP to {p.next.title}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** The full 1–30 ladder, grouped by tier, with the current level highlighted. */
export function RankLadder({ current }: { current?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: 6 }, (_, t) => RANKS.slice(t * 5, t * 5 + 5)).map((group) => (
        <div key={group[0].tier.id}>
          <div className="mb-2 flex items-baseline gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: group[0].tier.colors[0] }}>
              {group[0].tier.name}
            </span>
            <span className="text-[11.5px] text-fg-4">{group[0].tier.blurb}</span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {group.map((r) => {
              const reached = current !== undefined && r.level <= current;
              const here = current === r.level;
              return (
                <div
                  key={r.level}
                  className={cn(
                    "flex flex-col items-center rounded-xl border p-2.5 text-center transition-colors",
                    here ? "border-accent/60 bg-accent/[0.08]" : reached ? "border-line-2 bg-ink-2" : "border-line bg-ink-1 opacity-60",
                  )}
                >
                  <RankEmblem rank={r} size={34} glow={here} />
                  <div className="mt-1.5 text-[12px] font-semibold">{r.title}</div>
                  <div className="text-[10.5px] text-fg-4 tabular">{r.xp.toLocaleString()} XP</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
