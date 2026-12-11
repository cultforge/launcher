/**
 * Admin kit atoms shared by the staff console and the guild admin: status
 * pills, monospace ids with copy, relative times with the exact time on
 * hover, checkboxes and role chips. One look for both surfaces.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { Copy } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, until } from "@/lib/format";

export type KitTone = "neutral" | "accent" | "ok" | "warn" | "bad" | "info";

const PILL: Record<KitTone, string> = {
  neutral: "bg-white/[0.05] text-fg-2",
  accent: "bg-accent/12 text-accent",
  ok: "bg-ok/10 text-ok",
  warn: "bg-warn/10 text-warn",
  bad: "bg-bad/10 text-bad",
  info: "bg-info/10 text-info",
};
export const DOT: Record<KitTone, string> = {
  neutral: "bg-fg-3",
  accent: "bg-accent",
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-info",
};
export const TEXT: Record<KitTone, string> = {
  neutral: "text-fg-2",
  accent: "text-accent",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  info: "text-info",
};

/** Status in a table cell or header: small, squared, a dot plus a word. */
export function StatusPill({ tone = "neutral", children, dot = true, className }: { tone?: KitTone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 max-w-full items-center gap-1.5 whitespace-nowrap rounded-[5px] px-1.5 text-[11px] font-medium", PILL[tone], className)}>
      {dot && <span className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} />}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** A role as a chip: its colour as a dot, the name in plain ink. */
export function RoleChip({ name, color, className }: { name: string; color?: string; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 max-w-full items-center gap-1.5 whitespace-nowrap rounded-[5px] border border-line px-1.5 text-[11px] font-medium text-fg-2", className)}>
      <span className="size-2 shrink-0 rounded-full" style={{ background: color ?? "var(--color-fg-3)" }} />
      <span className="truncate">{name}</span>
    </span>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("selectable font-mono text-[11.5px] text-fg-2", className)}>{children}</span>;
}

/** Monospace id with a copy button that shows on hover. */
export function CopyId({ id, label = "Copy id", className, short }: { id: string; label?: string; className?: string; /** Show the first N characters. */ short?: number }) {
  if (!id) return <span className="text-fg-4">—</span>;
  const shown = short && id.length > short + 1 ? `${id.slice(0, short)}…` : id;
  return (
    <span className={cn("group/id inline-flex min-w-0 max-w-full items-center gap-1", className)}>
      <span className="selectable truncate font-mono text-[11.5px] text-fg-3" title={id}>
        {shown}
      </span>
      <button
        type="button"
        aria-label={`${label}: ${id}`}
        className="grid size-5 shrink-0 place-items-center rounded text-fg-4 opacity-0 transition-opacity hover:bg-white/[0.06] hover:text-fg focus-visible:opacity-100 group-hover/id:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          copy(id, "Copied");
        }}
      >
        <Copy className="size-3" />
      </button>
    </span>
  );
}

/* One shared 30-second clock for every relative time on screen. */
let tick = Date.now();
const listeners = new Set<() => void>();
let timer = 0;
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    timer = window.setInterval(() => {
      tick = Date.now();
      listeners.forEach((f) => f());
    }, 30_000);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size) {
      window.clearInterval(timer);
      timer = 0;
    }
  };
}
/** Current time, refreshed every 30 s, shared by all subscribers. */
export const useTick = () => useSyncExternalStore(subscribe, () => tick);

export const exactTime = (t: number) => new Date(t).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** "5m ago" / "in 2h", exact time on hover. `at` in ms; null shows a dash. */
export function RelTime({ at, className, empty = "—" }: { at: number | null | undefined; className?: string; empty?: string }) {
  const now = useTick();
  if (at === null || at === undefined || !Number.isFinite(at)) return <span className={cn("text-fg-4", className)}>{empty}</span>;
  const future = at > now + 60_000;
  const label = future ? `in ${until(at, now)}` : ago(at, now);
  return (
    <time dateTime={new Date(at).toISOString()} title={exactTime(at)} className={cn("whitespace-nowrap tabular", className)}>
      {label}
    </time>
  );
}

/** Checkbox drawn to match the kit (tables, bulk selection). */
export function Check({ checked, onChange, label, indeterminate, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; indeterminate?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors disabled:opacity-30",
        checked || indeterminate ? "border-accent bg-accent text-accent-ink" : "border-line-2 bg-ink-2 hover:border-fg-3",
      )}
    >
      {indeterminate ? (
        <span className="h-[2px] w-2 rounded bg-current" />
      ) : checked ? (
        <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M2.5 6.2 5 8.6l4.6-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </button>
  );
}

/** Small "why is this disabled" wrapper: a tooltip on a dimmed control. */
export function Reason({ why, children }: { why?: string | false | null; children: ReactNode }) {
  if (!why) return <>{children}</>;
  return <Tooltip label={why}>{children}</Tooltip>;
}

/** A line of skeleton bars, for loading table rows and lists. */
export function SkeletonBar({ width = "60%", className }: { width?: string | number; className?: string }) {
  return <span className={cn("block h-2.5 animate-pulse rounded bg-white/[0.06]", className)} style={{ width }} />;
}
