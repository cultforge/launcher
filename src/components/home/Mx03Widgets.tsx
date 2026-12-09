/**
 * MX03 widgets that fill the gaps on Home, Play and your space: weekly
 * challenges, recent downloads, quick actions, playtime by build, recent
 * unlocks and a build switcher for the Play hero. Ideas taken from the
 * design references (challenge tables, last downloads, round quick actions,
 * a statistic donut), rebuilt for a launcher.
 */
import { useMemo, type ReactNode } from "react";
import { Archive, ArrowDownToLine, Check, CircleAlert, Coffee, Gift, Layers, Moon, Plus, Radio, Server, ShieldPlus, ShoppingBag, Timer, Trophy } from "lucide-react";
import { MedalIcon, RARITY_COLOR, TitleTag } from "@/components/achievements/Achievements";
import { Widget } from "@/components/home/Widgets";
import { Cover } from "@/components/ui/Art";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Build, Job } from "@/data/types";
import { ACHIEVEMENTS, MEDALS, medalFor, TITLES } from "@/lib/achievements";
import { challengeProgress, untilReset, weekActivity, weekKey, type ChallengeProgress } from "@/lib/challenges";
import { cn } from "@/lib/cn";
import { ago, hours } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useAchievements } from "@/stores/achievements";
import { useApp } from "@/stores/app";
import { useJobs } from "@/stores/jobs";
import { go } from "@/stores/nav";
import { useUi } from "@/stores/ui";

/* ------------------------------------------------------------- challenges */

const CHALLENGE_ICON: Record<string, ReactNode> = {
  sessions: <Coffee className="size-4" />,
  hours: <Timer className="size-4" />,
  variety: <Layers className="size-4" />,
  server: <Server className="size-4" />,
  night: <Moon className="size-4" />,
  backup: <Archive className="size-4" />,
};

function resetLabel(now: number): string {
  const ms = untilReset(now);
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

/** This week's challenges, with whether each one has paid out yet. */
export function useChallenges() {
  const sessions = useApp((s) => s.sessions);
  const backups = useApp((s) => s.backups);
  const log = useAchievements((s) => s.challengeLog);
  const now = useNow(60_000);
  return useMemo(() => {
    const wk = weekKey(now);
    const list = challengeProgress(weekActivity(sessions, backups, now)).map((c) => ({ ...c, paid: log.includes(`${wk}:${c.def.id}`) }));
    const done = list.filter((c) => c.done).length;
    const xpLeft = list.filter((c) => !c.done).reduce((a, c) => a + c.def.xp, 0);
    return { list, done, xpLeft, reset: resetLabel(now) };
  }, [sessions, backups, log, now]);
}

function fmtValue(c: ChallengeProgress) {
  const v = c.def.unit === "h" ? c.value.toFixed(1).replace(/\.0$/, "") : String(Math.floor(c.value));
  return `${c.done ? c.def.goal : v}/${c.def.goal}${c.def.unit ?? ""}`;
}

function ChallengeRow({ c }: { c: ChallengeProgress & { paid: boolean } }) {
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.03]">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl border", c.done ? "border-ok/30 bg-ok/10 text-ok" : "border-line bg-ink-2 text-fg-3")}>
        {c.done ? <Check className="size-4" /> : CHALLENGE_ICON[c.def.id]}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className={cn("truncate text-[13px] font-medium", c.done ? "text-fg-2" : "text-fg")}>{c.def.name}</span>
          <span className="shrink-0 text-[11px] text-fg-3 tabular">{fmtValue(c)}</span>
        </div>
        <div className="mt-0.5 truncate text-[11.5px] text-fg-4">{c.def.how}</div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div className={cn("h-full rounded-full", c.done ? "bg-ok" : "bg-accent")} style={{ width: `${Math.max(3, c.progress * 100)}%` }} />
        </div>
      </div>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular", c.paid ? "bg-ok/10 text-ok" : "bg-accent/10 text-accent")}>
        {c.paid ? "Paid" : `+${c.def.xp} XP`}
      </span>
    </div>
  );
}

/** Weekly challenges as a list (Play page, wide rails). */
export function ChallengesWidget({ className, columns }: { className?: string; /** Two columns of rows when there's room. */ columns?: boolean }) {
  const { list, done, reset } = useChallenges();
  return (
    <Widget
      title="Weekly challenges"
      icon={<Trophy className="size-3.5" />}
      className={className}
      action={
        <span className="text-[11.5px] text-fg-3 tabular">
          {done}/{list.length} done · resets in {reset}
        </span>
      }
    >
      <div className={cn("-mx-2 -my-1", columns ? "grid gap-x-4 md:grid-cols-2" : "space-y-0.5")}>
        {list.map((c) => (
          <ChallengeRow key={c.def.id} c={c} />
        ))}
      </div>
    </Widget>
  );
}

function MiniRing({ p, done, children }: { p: number; done: boolean; children: ReactNode }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-10 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
        <circle cx="20" cy="20" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="3" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={done ? "var(--color-ok)" : "var(--a)"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${c * Math.max(0.02, p)} ${c}`}
        />
      </svg>
      <span className={done ? "text-ok" : "text-fg-2"}>{children}</span>
    </span>
  );
}

/** A slim strip of the closest unfinished challenges, for the Home hero. */
export function ChallengeStrip({ className }: { className?: string }) {
  const { list, done, xpLeft, reset } = useChallenges();
  const show = useMemo(() => [...list].sort((a, b) => Number(a.done) - Number(b.done) || b.progress - a.progress).slice(0, 3), [list]);
  return (
    <button
      type="button"
      onClick={() => go({ to: "play" })}
      className={cn(
        "flex w-full max-w-[560px] items-center gap-4 rounded-2xl border border-line bg-white/[0.02] px-4 py-3 text-left transition-colors hover:border-line-2",
        className,
      )}
    >
      <div className="min-w-0 shrink-0">
        <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-fg-4">This week</div>
        <div className="mt-0.5 text-[13px] font-semibold text-fg tabular">
          {done}/{list.length} challenges
        </div>
        <div className="text-[11px] text-fg-4 tabular">{xpLeft ? `+${xpLeft} XP left · ${reset}` : `All done · new in ${reset}`}</div>
      </div>
      <div className="ml-auto flex min-w-0 items-center gap-3">
        {show.map((c) => (
          <Tooltip key={c.def.id} label={`${c.def.how} · ${fmtValue(c)} · +${c.def.xp} XP`}>
            <span className="flex items-center gap-2">
              <MiniRing p={c.progress} done={c.done}>
                {c.done ? <Check className="size-4" /> : CHALLENGE_ICON[c.def.id]}
              </MiniRing>
              <span className="hidden max-w-[96px] truncate text-[11.5px] text-fg-3 2xl:block">{c.def.name}</span>
            </span>
          </Tooltip>
        ))}
      </div>
    </button>
  );
}

/* -------------------------------------------------------------- downloads */

const JOB_TONE: Record<Job["state"], string> = {
  queued: "text-fg-3",
  running: "text-accent",
  paused: "text-warn",
  done: "text-ok",
  failed: "text-bad",
};

/** Last downloads and installs, newest first (from the jobs queue). */
export function RecentDownloadsWidget({ className }: { className?: string }) {
  const jobs = useJobs((s) => s.jobs);
  const openPanel = useUi((s) => s.openPanel);
  const now = useNow(30_000);
  const list = useMemo(() => [...jobs].sort((a, b) => (b.finishedAt ?? b.startedAt) - (a.finishedAt ?? a.startedAt)).slice(0, 4), [jobs]);
  return (
    <Widget
      title="Last downloads"
      icon={<ArrowDownToLine className="size-3.5" />}
      className={className}
      action={
        <button type="button" onClick={() => openPanel("activity")} className="text-[11.5px] text-fg-3 hover:text-fg">
          Activity
        </button>
      }
    >
      {list.length === 0 ? (
        <div className="grid flex-1 place-items-center py-6 text-[12.5px] text-fg-4">Nothing downloaded yet.</div>
      ) : (
        <div className="-mx-1 space-y-1">
          {list.map((j) => {
            const active = j.state === "running" || j.state === "queued" || j.state === "paused";
            return (
              <div key={j.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-ink-2", JOB_TONE[j.state])}>
                  {j.state === "failed" ? <CircleAlert className="size-4" /> : j.state === "done" ? <Check className="size-4" /> : <ArrowDownToLine className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-medium">{j.title}</span>
                    <span className={cn("shrink-0 text-[11px] tabular", JOB_TONE[j.state])}>
                      {active ? `${Math.round(j.progress * 100)}%` : j.state === "failed" ? "Failed" : ago(j.finishedAt ?? j.startedAt, now)}
                    </span>
                  </div>
                  {active ? (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(2, j.progress * 100)}%` }} />
                    </div>
                  ) : (
                    <div className="truncate text-[11.5px] text-fg-4">
                      {j.detail}
                      {j.totalMB ? ` · ${j.totalMB >= 1024 ? `${(j.totalMB / 1024).toFixed(1)} GB` : `${Math.round(j.totalMB)} MB`}` : ""}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Widget>
  );
}

/* ---------------------------------------------------------- quick actions */

/** Round shortcuts to the things people do most. */
export function QuickActions({ className, wide }: { className?: string; /** One row of six. */ wide?: boolean }) {
  const openModal = useUi((s) => s.openModal);
  const selectedId = useApp((s) => s.selectedId);
  const builds = useApp((s) => s.builds);
  const target = builds.find((b) => b.id === selectedId) ?? builds[0];
  const actions: {
    label: string;
    icon: ReactNode;
    run: () => void;
    disabled?: boolean;
    hint: string;
  }[] = [
    {
      label: "New build",
      icon: <Plus className="size-5" />,
      run: () => openModal("new-build"),
      hint: "Start a modded or vanilla build",
    },
    {
      label: "Store",
      icon: <ShoppingBag className="size-5" />,
      run: () => go({ to: "store" }),
      hint: "Mods, shaders and packs from Modrinth",
    },
    {
      label: "Back up",
      icon: <Archive className="size-5" />,
      run: () => target && useApp.getState().createBackup(target.id, "full"),
      disabled: !target,
      hint: target ? `Back up ${target.name} now` : "No build yet",
    },
    {
      label: "Host",
      icon: <Radio className="size-5" />,
      run: () => (target ? go({ to: "build", id: target.id }) : go({ to: "play" })),
      hint: "Host one of your worlds for friends",
    },
    {
      label: "Add server",
      icon: <Server className="size-5" />,
      run: () => openModal("add-server"),
      hint: "Save a server address",
    },
    {
      label: "Join guild",
      icon: <ShieldPlus className="size-5" />,
      run: () => openModal("join-guild"),
      hint: "Join with an invite code",
    },
  ];
  return (
    <Widget title="Quick actions" icon={<Gift className="size-3.5" />} className={className}>
      <div className={cn("grid gap-x-2 gap-y-4", wide ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-3")}>
        {actions.map((a) => (
          <Tooltip key={a.label} label={a.hint} className="w-full">
            <button type="button" disabled={a.disabled} onClick={a.run} className="group flex w-full flex-col items-center gap-2 disabled:opacity-40">
              <span className="grid size-12 place-items-center rounded-full border border-line-2 bg-ink-2 text-fg-2 transition-colors group-hover:border-accent/50 group-hover:bg-accent/10 group-hover:text-accent">
                {a.icon}
              </span>
              <span className="text-[11.5px] text-fg-3 group-hover:text-fg">{a.label}</span>
            </button>
          </Tooltip>
        ))}
      </div>
    </Widget>
  );
}

/* ------------------------------------------------------- playtime by build */

/** Total hours as a donut, split by your most played builds. */
export function PlaytimeDonut({ className }: { className?: string }) {
  const builds = useApp((s) => s.builds);
  const { segs, total } = useMemo(() => {
    const sorted = [...builds].filter((b) => b.playtimeMin > 0).sort((a, b) => b.playtimeMin - a.playtimeMin);
    const top = sorted.slice(0, 4).map((b) => ({
      id: b.id,
      name: b.name,
      min: b.playtimeMin,
      color: `hsl(${b.hues[0]} 75% 58%)`,
    }));
    const rest = sorted.slice(4).reduce((a, b) => a + b.playtimeMin, 0);
    if (rest)
      top.push({
        id: "other",
        name: "Other builds",
        min: rest,
        color: "rgb(255 255 255 / 0.25)",
      });
    return { segs: top, total: sorted.reduce((a, b) => a + b.playtimeMin, 0) };
  }, [builds]);
  const r = 52;
  const c = 2 * Math.PI * r;
  const gap = segs.length > 1 ? 4 : 0;
  let offset = 0;
  return (
    <Widget title="Playtime by build" icon={<Timer className="size-3.5" />} className={className}>
      {total === 0 ? (
        <div className="grid flex-1 place-items-center py-6 text-[12.5px] text-fg-4">Play a build and your hours show up here.</div>
      ) : (
        <div className="flex items-center gap-5">
          <div className="relative size-[136px] shrink-0">
            <svg viewBox="0 0 136 136" className="-rotate-90">
              <circle cx="68" cy="68" r={r} fill="none" stroke="rgb(255 255 255 / 0.05)" strokeWidth="12" />
              {segs.map((s) => {
                const len = (s.min / total) * c;
                const el = (
                  <circle
                    key={s.id}
                    cx="68"
                    cy="68"
                    r={r}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += len;
                return el;
              })}
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="text-[22px] font-semibold leading-none tracking-tight tabular">{Math.round(total / 60).toLocaleString()}h</div>
                <div className="mt-1 text-[10.5px] text-fg-4">in total</div>
              </div>
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            {segs.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-[12px]">
                <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="min-w-0 flex-1 truncate text-fg-2">{s.name}</span>
                <span className="shrink-0 text-fg-3 tabular">{hours(s.min)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Widget>
  );
}

/* ---------------------------------------------------------- recent unlocks */

/** The newest medals and titles (dated ones first, then your best undated medals). */
export function RecentUnlocks({ className, limit = 5 }: { className?: string; limit?: number }) {
  const medals = useAchievements((s) => s.medals);
  const titles = useAchievements((s) => s.titles);
  const at = useAchievements((s) => s.unlockedAt);
  const now = useNow(60_000);
  const items = useMemo(() => {
    const out: {
      key: string;
      when: number;
      node: ReactNode;
      label: string;
      sub: string;
    }[] = [];
    for (const d of ACHIEVEMENTS) {
      const m = medals[d.id];
      if (m === undefined || m < 0) continue;
      const medal = medalFor(d, m);
      out.push({
        key: d.id,
        when: at[d.id] ?? 0,
        node: <MedalIcon icon={d.icon} medal={medal} size={36} />,
        label: d.name,
        sub: `${MEDALS[medal]} medal`,
      });
    }
    for (const id of titles) {
      const t = TITLES.find((x) => x.id === id);
      if (!t) continue;
      out.push({
        key: `t:${id}`,
        when: at[`title:${id}`] ?? 0,
        node: (
          <span
            className="grid size-9 place-items-center rounded-full border"
            style={{
              borderColor: `${RARITY_COLOR[t.rarity]}55`,
              color: RARITY_COLOR[t.rarity],
            }}
          >
            <Trophy className="size-4" />
          </span>
        ),
        label: t.name,
        sub: "Title",
      });
    }
    return out.sort((a, b) => b.when - a.when).slice(0, limit);
  }, [medals, titles, at, limit]);
  return (
    <Widget
      title="Recent unlocks"
      icon={<Trophy className="size-3.5" />}
      className={className}
      action={
        <button type="button" onClick={() => go({ to: "space", tab: "achievements" })} className="text-[11.5px] text-fg-3 hover:text-fg">
          All
        </button>
      }
    >
      {items.length === 0 ? (
        <div className="grid flex-1 place-items-center py-6 text-[12.5px] text-fg-4">Your first medal is closer than you think.</div>
      ) : (
        <div className="space-y-2">
          {items.map((i) => (
            <div key={i.key} className="flex items-center gap-3">
              <span className="shrink-0">{i.node}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">
                  {i.sub === "Title" ? <TitleTag name={i.label} rarity={TITLES.find((t) => `t:${t.id}` === i.key)?.rarity ?? "common"} /> : i.label}
                </div>
                <div className="text-[11px] text-fg-4">{i.sub}</div>
              </div>
              <span className="shrink-0 text-[11px] text-fg-4 tabular">{i.when ? ago(i.when, now) : "Earlier"}</span>
            </div>
          ))}
        </div>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------ hero build switcher */

/** Small tiles for your next most recent builds; picking one swaps the Play hero. */
export function BuildSwitchStrip({ current, className }: { current: Build; className?: string }) {
  const builds = useApp((s) => s.builds);
  const select = useApp((s) => s.select);
  const others = useMemo(
    () =>
      [...builds]
        .filter((b) => b.id !== current.id)
        .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
        .slice(0, 3),
    [builds, current.id],
  );
  if (!others.length) return null;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-fg-3">Switch to</span>
      {others.map((b) => (
        <button
          key={b.id}
          type="button"
          onClick={() => select(b.id)}
          className="group flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-black/45 pl-1 pr-3 transition-colors hover:border-white/25 hover:bg-black/60"
        >
          <Cover hues={b.hues} seed={b.id} className="size-7 shrink-0 rounded-lg" mark={false} fade={false} />
          <span className="max-w-[120px] truncate text-[12px] text-fg-2 group-hover:text-fg">{b.name}</span>
        </button>
      ))}
    </div>
  );
}
