/**
 * Weekly challenges (MX03): small goals that reset every Monday 00:00 local
 * time and pay XP once per week. Progress comes from what the launcher already
 * records (sessions, backups), so nothing is self-reported.
 */
import type { Backup, Session } from "@/data/types";

export interface ChallengeDef {
  id: string;
  name: string;
  how: string;
  goal: number;
  xp: number;
  /** How far this week's activity got. */
  measure: (w: WeekActivity) => number;
  unit?: "h";
}

export interface WeekActivity {
  sessions: Session[];
  backups: Backup[];
}

export interface ChallengeProgress {
  def: ChallengeDef;
  value: number;
  done: boolean;
  progress: number;
}

/** Monday 00:00 local of the week containing `t`. */
export function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

/** "2026-W50"-style key, stable for the whole week. */
export function weekKey(t: number): string {
  return `w${weekStart(t)}`;
}

export const CHALLENGES: ChallengeDef[] = [
  {
    id: "sessions",
    name: "Show up",
    how: "Play 3 sessions",
    goal: 3,
    xp: 150,
    measure: (w) => w.sessions.length,
  },
  {
    id: "hours",
    name: "Put in the hours",
    how: "Play for 5 hours",
    goal: 5,
    xp: 250,
    unit: "h",
    measure: (w) => w.sessions.reduce((a, s) => a + s.minutes, 0) / 60,
  },
  {
    id: "variety",
    name: "Mix it up",
    how: "Play 2 different builds",
    goal: 2,
    xp: 150,
    measure: (w) => new Set(w.sessions.map((s) => s.buildId)).size,
  },
  {
    id: "server",
    name: "Out in the world",
    how: "Join a server",
    goal: 1,
    xp: 100,
    measure: (w) => w.sessions.filter((s) => !!s.server).length,
  },
  {
    id: "night",
    name: "Night shift",
    how: "Start a session after 10 PM",
    goal: 1,
    xp: 100,
    measure: (w) => w.sessions.filter((s) => new Date(s.startedAt).getHours() >= 22).length,
  },
  {
    id: "backup",
    name: "Safety first",
    how: "Back up a build",
    goal: 1,
    xp: 100,
    measure: (w) => w.backups.length,
  },
];

export function weekActivity(sessions: Session[], backups: Backup[], now: number): WeekActivity {
  const from = weekStart(now);
  return {
    sessions: sessions.filter((s) => s.startedAt >= from),
    backups: backups.filter((b) => b.createdAt >= from),
  };
}

export function challengeProgress(w: WeekActivity): ChallengeProgress[] {
  return CHALLENGES.map((def) => {
    const value = def.measure(w);
    return {
      def,
      value,
      done: value >= def.goal,
      progress: Math.max(0, Math.min(1, value / def.goal)),
    };
  });
}

/** Milliseconds until the next Monday 00:00. */
export function untilReset(now: number): number {
  return weekStart(now) + 7 * 86_400_000 - now;
}

/** XP paid for completed challenges: "w<start>:<id>" entries, one per challenge per week. */
export function challengeXp(log: string[]): number {
  const byId = new Map(CHALLENGES.map((c) => [c.id, c.xp]));
  return log.reduce((a, k) => a + (byId.get(k.split(":")[1]) ?? 0), 0);
}
