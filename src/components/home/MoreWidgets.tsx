/**
 * Extra widgets for wide windows: the Home and Guild pages show them in a
 * right-hand rail once the window is wide enough, instead of stretching
 * the content.
 */
import { useMemo } from "react";
import { Activity, Award, Flame, Trophy } from "lucide-react";
import { MotionIcon } from "@/components/ui/MotionIcon";
import { MedalIcon } from "@/components/achievements/Achievements";
import { Widget } from "@/components/home/Widgets";
import { MEDAL_COLORS, medalFor } from "@/lib/achievements";
import { hours } from "@/lib/format";
import { useAchievementSummary } from "@/stores/achievements";
import { useApp } from "@/stores/app";
import { go } from "@/stores/nav";

const DAY = 86_400_000;

function startOfDay(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Days in a row (ending today or yesterday) with at least one session. */
export function useStreak(): { current: number; best: number } {
  const sessions = useApp((s) => s.sessions);
  return useMemo(() => {
    const days = new Set(sessions.map((s) => startOfDay(s.startedAt)));
    const today = startOfDay();
    let current = 0;
    let d = days.has(today) ? today : today - DAY;
    while (days.has(d)) {
      current++;
      d -= DAY;
    }
    const sorted = [...days].sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    for (let i = 0; i < sorted.length; i++) {
      run = i && Math.round((sorted[i] - sorted[i - 1]) / DAY) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
    }
    return { current, best };
  }, [sessions]);
}

/** The three achievements you're closest to finishing the next medal of. */
export function NextMedalsWidget({ className }: { className?: string }) {
  const sum = useAchievementSummary();
  const next = sum.list
    .filter((p) => !p.maxed)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 3);
  return (
    <Widget
      title="Almost there"
      icon={<Award className="size-3.5" />}
      className={className}
      action={
        <button type="button" onClick={() => go({ to: "space", tab: "achievements" })} className="text-[11.5px] text-fg-3 hover:text-fg">
          {sum.points.toLocaleString()} AP
        </button>
      }
    >
      <div className="space-y-3">
        {next.map((p) => {
          const m = medalFor(p.def, p.medal + 1);
          return (
            <div key={p.def.id} className="flex items-center gap-3">
              <MedalIcon icon={p.def.icon} medal={m} locked size={34} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[12.5px] font-medium">{p.def.name}</span>
                  <span className="shrink-0 text-[10.5px] text-fg-4 tabular">
                    {p.value}/{p.next}
                  </span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(3, p.progress * 100)}%`, background: MEDAL_COLORS[m][0] }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Widget>
  );
}

/** 16-week play heatmap, one cell per day. */
export function HeatmapWidget({ className }: { className?: string }) {
  const sessions = useApp((s) => s.sessions);
  const { cells, total, active } = useMemo(() => {
    const weeks = 16;
    const today = startOfDay();
    const end = today + (6 - new Date(today).getDay()) * DAY;
    const start = end - (weeks * 7 - 1) * DAY;
    const mins = new Map<number, number>();
    for (const s of sessions) {
      const d = startOfDay(s.startedAt);
      if (d >= start) mins.set(d, (mins.get(d) ?? 0) + s.minutes);
    }
    const out: { t: number; m: number; future: boolean }[] = [];
    for (let t = start; t <= end; t += DAY) out.push({ t, m: mins.get(startOfDay(t)) ?? 0, future: t > today });
    return { cells: out, total: [...mins.values()].reduce((a, b) => a + b, 0), active: mins.size };
  }, [sessions]);
  const level = (m: number) => (m === 0 ? 0 : m < 30 ? 1 : m < 90 ? 2 : m < 180 ? 3 : 4);
  return (
    <Widget title="Play activity" icon={<Activity className="size-3.5" />} className={className} action={<span className="text-[11.5px] text-fg-4 tabular">{hours(total)}</span>}>
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]" role="img" aria-label={`Play activity, last 16 weeks: ${active} active days, ${hours(total)}`}>
        {cells.map((c) => (
          <span
            key={c.t}
            title={c.future ? undefined : `${new Date(c.t).toLocaleDateString(undefined, { month: "short", day: "numeric" })}: ${c.m ? hours(c.m) : "no play"}`}
            className="aspect-square rounded-[3px]"
            style={{ background: c.future ? "transparent" : level(c.m) === 0 ? "rgb(255 255 255 / 0.05)" : `color-mix(in oklab, var(--a) ${[0, 30, 55, 78, 100][level(c.m)]}%, transparent)` }}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-fg-4">
        <span>{active} active days</span>
        <span className="flex items-center gap-1">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className="size-2 rounded-[2px]" style={{ background: l === 0 ? "rgb(255 255 255 / 0.05)" : `color-mix(in oklab, var(--a) ${[0, 30, 55, 78, 100][l]}%, transparent)` }} />
          ))}
          More
        </span>
      </div>
    </Widget>
  );
}

/** Streak and personal records. */
export function RecordsWidget({ className }: { className?: string }) {
  const sessions = useApp((s) => s.sessions);
  const builds = useApp((s) => s.builds);
  const streak = useStreak();
  const longest = sessions.reduce((m, s) => Math.max(m, s.minutes), 0);
  const top = [...builds].sort((a, b) => b.playtimeMin - a.playtimeMin)[0];
  const sum = useAchievementSummary();
  const rows: [string, string][] = [
    ["Current streak", `${streak.current} day${streak.current === 1 ? "" : "s"}`],
    ["Best streak", `${streak.best} day${streak.best === 1 ? "" : "s"}`],
    ["Longest session", hours(longest)],
    ["Most played", top ? `${top.name} · ${hours(top.playtimeMin)}` : "–"],
  ];
  return (
    <Widget title="Records" icon={<Trophy className="size-3.5" />} className={className}>
      <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.03] p-3">
        {streak.current ? <MotionIcon name="flame" size={36} /> : <Flame className="size-6 text-white/25" />}
        <div>
          <div className="text-[20px] font-semibold leading-none tabular">{streak.current}</div>
          <div className="mt-1 text-[11px] text-fg-4">{streak.current ? "day streak, keep it going" : "Play today to start a streak"}</div>
        </div>
        <div className="ml-auto flex gap-1">
          {sum.medalCounts.map((n, i) => (
            <span key={i} className="flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[10.5px] font-semibold tabular text-black" style={{ background: MEDAL_COLORS[i][0], opacity: n ? 1 : 0.25 }} title={`${n} medals`}>
              {n}
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 text-[12px]">
            <span className="text-fg-3">{k}</span>
            <span className="truncate text-right tabular">{v}</span>
          </div>
        ))}
      </div>
    </Widget>
  );
}
