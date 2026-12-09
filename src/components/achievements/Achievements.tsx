import { useId, useMemo, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  Archive,
  Boxes,
  Calendar,
  Check,
  Clock,
  Crown,
  Flag,
  Globe,
  History,
  Layers,
  Lock,
  MessageSquare,
  Moon,
  Mountain,
  Play,
  Puzzle,
  Radio,
  Shield,
  Smile,
  Sparkles,
  Sun,
  Timer,
  Users,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { CATEGORIES, MEDAL_AP, MEDAL_COLORS, MEDALS, medalFor, RARITY_LABEL, type AchievementProgress, type Category, type Medal, type Rarity } from "@/lib/achievements";
import type { RankProgress } from "@/lib/ranks";
import { RankEmblem, tierBackdrop, XpBar } from "@/components/ui/Rank";
import { useAchievements, useAchievementSummary } from "@/stores/achievements";

const ICONS: Record<string, LucideIcon> = {
  clock: Clock,
  play: Play,
  timer: Timer,
  moon: Moon,
  mountain: Mountain,
  boxes: Boxes,
  puzzle: Puzzle,
  layers: Layers,
  history: History,
  sun: Sun,
  archive: Archive,
  globe: Globe,
  users: Users,
  message: MessageSquare,
  calendar: Calendar,
  shield: Shield,
  crown: Crown,
  flag: Flag,
  radio: Radio,
  wifi: Wifi,
  smile: Smile,
  sparkles: Sparkles,
};

export const RARITY_COLOR: Record<Rarity, string> = {
  common: "#b9bfca",
  rare: "#5fb4ff",
  epic: "#b77cff",
  legendary: "#ffb84d",
  mythic: "#ff5fa8",
};

/** Round medal with the achievement's icon; locked medals are hollow. */
export function MedalIcon({ icon, medal, locked, size = 44 }: { icon: string; medal: Medal; locked?: boolean; size?: number }) {
  const id = useId().replace(/:/g, "");
  const Icon = ICONS[icon] ?? Sparkles;
  const [a, b] = MEDAL_COLORS[medal];
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" width={size} height={size} className="absolute inset-0">
        <defs>
          <linearGradient id={`m${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        </defs>
        {locked ? (
          <circle cx="24" cy="24" r="21" fill="rgb(255 255 255 / 0.03)" stroke="rgb(255 255 255 / 0.14)" strokeWidth="1.5" strokeDasharray="3 3" />
        ) : (
          <>
            <circle cx="24" cy="24" r="22" fill={`url(#m${id})`} />
            <circle cx="24" cy="24" r="17.5" fill="rgb(0 0 0 / 0.42)" stroke="rgb(255 255 255 / 0.25)" strokeWidth="1" />
            {medal >= 3 && <circle cx="24" cy="24" r="22" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="0.8" strokeDasharray="1 3" />}
          </>
        )}
      </svg>
      <Icon className="relative" style={{ width: size * 0.38, height: size * 0.38, color: locked ? "rgb(255 255 255 / 0.3)" : a }} strokeWidth={2.2} />
    </span>
  );
}

/** The equipped title as a rarity-coloured tag. */
export function TitleTag({ name, rarity, className }: { name: string; rarity: Rarity; className?: string }) {
  const c = RARITY_COLOR[rarity];
  return (
    <span
      className={cn("inline-flex items-center rounded-md px-1.5 py-[1px] text-[10.5px] font-semibold uppercase tracking-[0.08em]", className)}
      style={{ color: c, background: `color-mix(in oklab, ${c} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 35%, transparent)` }}
      title={`${RARITY_LABEL[rarity]} title`}
    >
      {name}
    </span>
  );
}

/**
 * Battle-royale style nameplate: tier-coloured banner with the emblem,
 * name, equipped title and XP. Used in the space, Home hero and guild
 * member cards.
 */
export function Nameplate({
  name,
  rank,
  title,
  head,
  size = "md",
  className,
  right,
}: {
  name: string;
  rank: RankProgress;
  title?: { name: string; rarity: Rarity };
  head?: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
  right?: ReactNode;
}) {
  const t = rank.rank.tier;
  const big = size === "lg";
  const small = size === "sm";
  return (
    <div
      className={cn("relative flex items-center gap-3 overflow-hidden rounded-2xl border", small ? "p-2 pr-3" : big ? "p-4 pr-5" : "p-3 pr-4", className)}
      style={{ background: `${tierBackdrop(t)}, rgb(255 255 255 / 0.02)`, borderColor: `color-mix(in oklab, ${t.accent} 28%, transparent)` }}
    >
      <span className="pointer-events-none absolute inset-y-0 left-0 w-1" style={{ background: `linear-gradient(${t.colors[0]}, ${t.colors[1]})` }} />
      {head}
      <RankEmblem rank={rank.rank} size={small ? 30 : big ? 58 : 42} glow={!small} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("truncate font-semibold tracking-tight", small ? "text-[13px]" : big ? "text-[22px]" : "text-[15px]")}>{name}</span>
          {title && !small && <TitleTag name={title.name} rarity={title.rarity} />}
        </div>
        <div className={cn("flex items-center gap-2 text-fg-3", small ? "text-[10.5px]" : "text-[11.5px]")}>
          <span style={{ color: t.accent }}>{rank.rank.title}</span>
          <span>·</span>
          <span>Level {rank.rank.level}</span>
          {small && title && <span className="truncate">· {title.name}</span>}
        </div>
        {!small && rank.next && (
          <div className="mt-1.5 flex items-center gap-2">
            <XpBar p={rank} className={big ? "w-56" : "w-36"} />
            <span className="text-[10.5px] text-fg-4 tabular">{Math.round(rank.progress * 100)}%</span>
          </div>
        )}
      </div>
      {right}
    </div>
  );
}

function AchievementRow({ p, pinned, onPin }: { p: AchievementProgress; pinned: boolean; onPin?: () => void }) {
  const { def } = p;
  const earned = p.medal >= 0;
  const medal = medalFor(def, Math.max(0, p.medal));
  const nextMedal = p.maxed ? medal : medalFor(def, p.medal + 1);
  const goal = def.goal.replace("{n}", String(p.next ?? def.tiers[def.tiers.length - 1]));
  return (
    <div className={cn("group flex items-center gap-3 rounded-xl border px-3 py-2.5", earned ? "border-line-2 bg-ink-2" : "border-line bg-ink-1")}>
      <MedalIcon icon={def.icon} medal={medal} locked={!earned} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-semibold">{def.name}</span>
          {earned && (
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em]" style={{ color: MEDAL_COLORS[medal][0] }}>
              {MEDALS[medal]}
            </span>
          )}
        </div>
        <div className="truncate text-[11.5px] text-fg-3">{p.maxed ? "Top medal earned" : goal}</div>
        {!p.maxed && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1 w-full max-w-48 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, p.progress * 100)}%`, background: MEDAL_COLORS[nextMedal][0] }} />
            </div>
            <span className="shrink-0 text-[10.5px] text-fg-4 tabular">
              {p.value.toLocaleString()}/{p.next?.toLocaleString()}
              {def.unit ? ` ${def.unit}` : ""}
            </span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {def.tiers.map((_, i) => (
          <span key={i} className="size-1.5 rounded-full" style={{ background: i <= p.medal ? MEDAL_COLORS[medalFor(def, i)][0] : "rgb(255 255 255 / 0.12)" }} />
        ))}
      </div>
      {onPin && earned && (
        <button
          type="button"
          onClick={onPin}
          className={cn("ml-1 rounded-md px-1.5 py-0.5 text-[10.5px] transition-colors", pinned ? "bg-accent/15 text-accent" : "text-fg-4 opacity-0 hover:text-fg-2 group-hover:opacity-100")}
        >
          {pinned ? "Pinned" : "Pin"}
        </button>
      )}
    </div>
  );
}

/** Medal totals in Bronze → Diamond order. */
export function MedalTally({ counts, className }: { counts: number[]; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      {counts.map((n, i) => (
        <span key={i} className="flex items-center gap-1.5 text-[12px] tabular" title={`${MEDALS[i]} medals`}>
          <span className="size-2.5 rounded-full" style={{ background: `linear-gradient(135deg, ${MEDAL_COLORS[i][0]}, ${MEDAL_COLORS[i][1]})` }} />
          {n}
        </span>
      ))}
    </div>
  );
}

/** Full achievements + titles browser (used in the space and Settings → Account). */
export function AchievementsPanel({ editable = true, initialTab = "medals", fixedTab }: { editable?: boolean; initialTab?: "medals" | "titles"; /** Show one half only, without the inner tab bar. */ fixedTab?: "medals" | "titles" }) {
  const sum = useAchievementSummary();
  const { equippedTitle, equipTitle, showcase, setShowcase } = useAchievements();
  const [tabState, setTab] = useState<"medals" | "titles">(initialTab);
  const tab = fixedTab ?? tabState;
  const [cat, setCat] = useState<Category | "all">("all");
  const list = useMemo(() => sum.list.filter((p) => cat === "all" || p.def.category === cat).sort((a, b) => b.medal - a.medal || b.progress - a.progress), [sum.list, cat]);
  const earned = sum.list.filter((p) => p.medal >= 0).length;
  const togglePin = (id: string) => setShowcase(showcase.includes(id) ? showcase.filter((x) => x !== id) : [...showcase, id].slice(-3));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-line bg-ink-1 px-4 py-3">
        <div>
          <div className="text-[22px] font-semibold tabular tracking-tight">{sum.points.toLocaleString()}</div>
          <div className="text-[11px] text-fg-4">Achievement points · each one is worth 10 XP</div>
        </div>
        <div>
          <div className="text-[22px] font-semibold tabular tracking-tight">
            {earned}
            <span className="text-fg-4">/{sum.list.length}</span>
          </div>
          <div className="text-[11px] text-fg-4">Achievements started</div>
        </div>
        <MedalTally counts={sum.medalCounts} className="ml-auto" />
      </div>
      <div className="mt-3 flex items-center gap-1 border-b border-line">
        {(fixedTab ? [fixedTab] : (["medals", "titles"] as const)).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cn("relative px-3 pb-2 pt-1 text-[13px] font-medium capitalize", tab === t ? "text-fg" : "text-fg-3 hover:text-fg-2")}>
            {t === "medals" ? "Achievements" : `Titles · ${sum.titles.filter((x) => x.unlocked).length}/${sum.titles.length}`}
            {tab === t && <motion.span layoutId="ach-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
          </button>
        ))}
        {tab === "medals" && (
          <div className="ml-auto flex items-center gap-1 pb-1.5">
            {[{ id: "all" as const, label: "All" }, ...CATEGORIES].map((c) => (
              <button key={c.id} type="button" onClick={() => setCat(c.id)} className={cn("rounded-full px-2.5 py-0.5 text-[11.5px]", cat === c.id ? "bg-white/10 text-fg" : "text-fg-3 hover:text-fg-2")}>
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {tab === "medals" ? (
        <div className="mt-3 grid gap-2 lg:grid-cols-2">
          {list.map((p) => (
            <AchievementRow key={p.def.id} p={p} pinned={showcase.includes(p.def.id)} onPin={editable ? () => togglePin(p.def.id) : undefined} />
          ))}
        </div>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {editable && (
            <button
              type="button"
              onClick={() => equipTitle("auto")}
              className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors", equippedTitle === "auto" ? "border-accent/60 bg-accent/[0.07]" : "border-line-2 bg-ink-2 hover:border-white/20")}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold">Automatic</span>
                <span className="mt-1 block truncate text-[11px] text-fg-4">Always show your rarest unlocked title</span>
              </span>
              {equippedTitle === "auto" && <Check className="size-4 text-accent" />}
            </button>
          )}
          {sum.titles.map((t) => {
            const on = t.id === equippedTitle;
            return (
              <button
                key={t.id}
                type="button"
                disabled={!t.unlocked || !editable}
                onClick={() => equipTitle(t.id)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                  on ? "border-accent/60 bg-accent/[0.07]" : t.unlocked ? "border-line-2 bg-ink-2 hover:border-white/20" : "border-line bg-ink-1 opacity-60",
                )}
              >
                <span className="min-w-0 flex-1">
                  {t.unlocked ? <TitleTag name={t.name} rarity={t.rarity} /> : <span className="text-[12.5px] font-semibold text-fg-3">{t.name}</span>}
                  <span className="mt-1 block truncate text-[11px] text-fg-4">
                    {RARITY_LABEL[t.rarity]} · {t.how}
                  </span>
                </span>
                {on ? <Check className="size-4 text-accent" /> : !t.unlocked ? <Lock className="size-3.5 text-fg-4" /> : null}
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] text-fg-4">
        Medals: {MEDALS.map((m, i) => `${m} ${MEDAL_AP[i]} AP`).join(" · ")}. Progress is measured by this launcher on this PC.
      </p>
    </div>
  );
}

/** Up to three pinned medals, for showcases (space, member cards). */
export function PinnedMedals({ ids, size = 36, className }: { ids?: string[]; size?: number; className?: string }) {
  const sum = useAchievementSummary();
  const pinned = useAchievements((s) => s.showcase);
  const show = (ids ?? pinned).map((id) => sum.list.find((p) => p.def.id === id)).filter((p): p is AchievementProgress => !!p && p.medal >= 0);
  const fallback = show.length ? show : [...sum.list].filter((p) => p.medal >= 0).sort((a, b) => b.medal - a.medal).slice(0, 3);
  if (!fallback.length) return null;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {fallback.map((p) => (
        <span key={p.def.id} title={`${p.def.name} · ${MEDALS[medalFor(p.def, p.medal)]}`}>
          <MedalIcon icon={p.def.icon} medal={medalFor(p.def, p.medal)} size={size} />
        </span>
      ))}
    </div>
  );
}
