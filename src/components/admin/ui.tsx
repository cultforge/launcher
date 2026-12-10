/**
 * Building blocks for the admin console: page heads, widgets, KPI tiles,
 * honest loading/empty/error states, entity links, the capability pill and
 * small form fields. Charts live in charts.tsx, the confirm dialog in
 * Confirm.tsx.
 */
import { useState, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Braces, ChevronRight, Copy, KeyRound, Lock, RefreshCw, ShieldCheck, TriangleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Ring, Sparkline } from "@/components/ui/Charts";
import { Avatar, Chip, Glyph } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import type { DeltaSpec } from "./feeds";
import { useCapability, type Tone } from "./hooks";

/* ------------------------------------------------------------------ layout */

export function PageHead({ title, desc, actions, meta }: { title: ReactNode; desc?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-6">
      <div className="min-w-0">
        <h2 className="text-[21px] font-semibold tracking-[-0.02em] text-fg">{title}</h2>
        {desc && <p className="mt-1 max-w-[720px] text-[12.5px] leading-relaxed text-fg-3">{desc}</p>}
        {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A dashboard card with a quiet header: icon, title, meta on the right. */
export function Widget({
  title,
  icon,
  meta,
  action,
  className,
  bodyClassName,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border border-line bg-ink-1", className)}>
      <header className="flex h-11 shrink-0 items-center gap-2.5 border-b border-line px-4">
        {icon && <span className="text-fg-3 [&>svg]:size-[15px]">{icon}</span>}
        <h3 className="min-w-0 truncate text-[12.5px] font-semibold text-fg">{title}</h3>
        <div className="flex-1" />
        {meta && <span className="truncate text-[11px] text-fg-3 tabular">{meta}</span>}
        {action}
      </header>
      <div className={cn("min-h-0 flex-1 p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** "Open →" link in a widget header. */
export function WidgetLink({ onClick, children = "Open" }: { onClick: () => void; children?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group -mr-1.5 flex h-7 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium text-fg-3 hover:bg-white/[0.05] hover:text-fg">
      {children}
      <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

export function SubHead({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2 flex items-center justify-between gap-3", className)}>
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-3">{children}</span>
      {right}
    </div>
  );
}

/* --------------------------------------------------------------------- KPI */

export function Delta({ d }: { d: DeltaSpec }) {
  const pct = Math.round(d.value * 100);
  const flat = Math.abs(pct) < 1;
  const up = d.value > 0;
  const tone = flat || d.good === "none" ? "text-fg-3" : (up ? d.good === "up" : d.good === "down") ? "text-ok" : "text-bad";
  return (
    <Tooltip label={`Compared with ${d.basis}`}>
      <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-medium tabular", tone)}>
        {flat ? "±0%" : (
          <>
            {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {Math.abs(pct)}%
          </>
        )}
      </span>
    </Tooltip>
  );
}

export function Kpi({
  label,
  value,
  unit,
  delta,
  spark,
  sparkTone = "fg",
  foot,
  alert,
  onClick,
  loading,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  delta?: DeltaSpec;
  spark?: number[];
  sparkTone?: "accent" | "ok" | "warn" | "bad" | "info" | "fg";
  foot?: ReactNode;
  /** Draws a status edge: the number needs attention. */
  alert?: "warn" | "bad";
  onClick?: () => void;
  loading?: boolean;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-ink-1 px-4 pb-3 pt-3.5 text-left",
        onClick && "transition-colors hover:border-line-2 hover:bg-ink-2",
      )}
    >
      {alert && <span className={cn("absolute inset-y-3 left-0 w-[2px] rounded-full", alert === "bad" ? "bg-bad" : "bg-warn")} />}
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-fg-3">{label}</span>
        {delta && <Delta d={delta} />}
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {loading && value === "—" ? (
            <span className="block h-7 w-16 animate-pulse rounded-md bg-white/[0.05]" />
          ) : (
            <div className="truncate text-[25px] font-semibold leading-none tracking-[-0.02em] text-fg tabular">
              {value}
              {unit && <span className="ml-1 text-[13px] font-medium text-fg-3">{unit}</span>}
            </div>
          )}
        </div>
        {spark && spark.length > 1 && <Sparkline data={spark} width={84} height={30} tone={sparkTone} className="mb-0.5 shrink-0 opacity-90" />}
      </div>
      <div className="mt-2 truncate text-[11px] text-fg-3">{foot ?? " "}</div>
    </Tag>
  );
}

/* ------------------------------------------------------------------ states */

export function StatusChip({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <Chip tone={tone} className={cn("h-5 px-1.5 text-[10.5px]", className)}>
      {children}
    </Chip>
  );
}

export function ErrorNote({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border border-bad/25 bg-bad/[0.06] px-3.5 py-2.5 text-[12.5px] text-fg-2", className)}>
      <TriangleExclamationPoint className="size-4 shrink-0 text-bad" />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <Button size="xs" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/**
 * Loading / error / empty for a block of content. Says what happened and
 * what to do, instead of a bare "Nothing here".
 */
export function Gate({
  loading,
  error,
  empty,
  onRetry,
  emptyTitle,
  emptyBody,
  emptyAction,
  skeleton = 3,
  children,
}: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  onRetry?: () => void;
  emptyTitle: string;
  emptyBody?: ReactNode;
  emptyAction?: ReactNode;
  skeleton?: number;
  children: ReactNode;
}) {
  if (error && empty) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-xl border border-bad/20 bg-bad/[0.04] px-4 py-3.5">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-fg">
          <TriangleExclamationPoint className="size-4 text-bad" />
          Couldn't load this
        </div>
        <div className="text-[12px] leading-relaxed text-fg-3">
          {error}. {/step up|capability/i.test(error) ? "Step up, then retry." : "The helper or server may be busy; retrying is safe."}
        </div>
        {onRetry && (
          <Button size="xs" variant="secondary" icon={<RefreshCw className="size-3" />} onClick={onRetry}>
            Retry
          </Button>
        )}
      </div>
    );
  }
  if (loading && empty) return <Skeleton rows={skeleton} />;
  if (empty) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 py-7 text-center">
        <div className="text-[12.5px] font-medium text-fg-2">{emptyTitle}</div>
        {emptyBody && <div className="mt-1 max-w-sm text-[11.5px] leading-relaxed text-fg-3">{emptyBody}</div>}
        {emptyAction && <div className="mt-3">{emptyAction}</div>}
      </div>
    );
  }
  return (
    <>
      {error && <ErrorNote className="mb-3" message={`Showing older data: ${error}`} onRetry={onRetry} />}
      {children}
    </>
  );
}

export function Skeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2.5", className)} aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="size-7 shrink-0 animate-pulse rounded-lg bg-white/[0.05]" />
          <span className="h-3 animate-pulse rounded bg-white/[0.05]" style={{ width: `${70 - ((i * 17) % 35)}%` }} />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- bits */

export function KeyVals({ items, className, cols = 2 }: { items: [string, ReactNode][]; className?: string; cols?: 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-5 gap-y-3.5", cols === 3 ? "grid-cols-3" : "grid-cols-2", className)}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[11px] text-fg-3">{k}</dt>
          <dd className="mt-0.5 truncate text-[12.5px] text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("selectable font-mono text-[11.5px] text-fg-2", className)}>{children}</span>;
}

export function CopyId({ id, label = "Copy id", className }: { id: string; label?: string; className?: string }) {
  if (!id) return null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      <Mono className="truncate text-[11px] text-fg-3">{id}</Mono>
      <Tooltip label={label}>
        <button type="button" aria-label={label} className="grid size-5 shrink-0 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg" onClick={() => copy(id, "Copied")}>
          <Copy className="size-3" />
        </button>
      </Tooltip>
    </span>
  );
}

/** Collapsible raw response, for whatever the parsers didn't show. */
export function RawJson({ value, title = "Raw response", defaultOpen = false }: { value: unknown; title?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const text = (() => {
    try {
      return JSON.stringify(value ?? null, null, 2);
    } catch {
      return String(value);
    }
  })();
  return (
    <div className="rounded-xl border border-line bg-ink-2/60">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[11.5px] font-medium text-fg-3 hover:text-fg">
          <ChevronRight className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} />
          <Braces className="size-3.5" />
          {title}
        </button>
        {open && (
          <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(text, "JSON copied")}>
            Copy
          </Button>
        )}
      </div>
      {open && <pre className="selectable max-h-[360px] overflow-auto border-t border-line px-3 py-2.5 font-mono text-[11px] leading-relaxed text-fg-2">{text}</pre>}
    </div>
  );
}

/** Small tinted icon tile used in lists and timelines. */
export function IconTile({ tone = "neutral", children, size = 28, className }: { tone?: Tone; children: ReactNode; size?: number; className?: string }) {
  const tones: Record<Tone, string> = {
    neutral: "bg-white/[0.04] text-fg-2 border-line",
    accent: "bg-accent/10 text-accent border-accent/25",
    ok: "bg-ok/10 text-ok border-ok/20",
    warn: "bg-warn/10 text-warn border-warn/20",
    bad: "bg-bad/10 text-bad border-bad/20",
    info: "bg-info/10 text-info border-info/20",
  };
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-[9px] border [&>svg]:size-[14px]", tones[tone], className)} style={{ width: size, height: size }}>
      {children}
    </span>
  );
}

/* ---------------------------------------------------------- entity links */

export function UserLink({ id, name, className }: { id: string; name: string; className?: string }) {
  const open = useAdmin((s) => s.openEntity);
  if (!id) return <span className={className}>{name}</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        open({ kind: "user", id, label: name });
      }}
      className={cn("inline-flex min-w-0 items-center gap-1.5 rounded-md text-left text-fg hover:text-accent", className)}
    >
      <Avatar name={name} hue={hueFor(name)} size={16} />
      <span className="truncate">{name}</span>
    </button>
  );
}

export function GuildLink({ id, name, className }: { id: string; name: string; className?: string }) {
  const open = useAdmin((s) => s.openEntity);
  if (!id) return <span className={className}>{name}</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        open({ kind: "guild", id, label: name });
      }}
      className={cn("inline-flex min-w-0 items-center gap-1.5 rounded-md text-left text-fg hover:text-accent", className)}
    >
      <Glyph name={name} hue={hueFor(name)} size={16} />
      <span className="truncate">{name}</span>
    </button>
  );
}

/* -------------------------------------------------------------- capability */

const CAP: Record<ReturnType<typeof useCapability>["state"], { label: string; sub: string; tone: "ok" | "warn" | "bad" }> = {
  active: { label: "Write access", sub: "Stepped up", tone: "ok" },
  "needs-step-up": { label: "Read-only", sub: "Step up to change things", tone: "warn" },
  expired: { label: "Read-only", sub: "Step-up expired", tone: "warn" },
  relogin: { label: "Read-only", sub: "Sign in again to step up", tone: "bad" },
};

/** Always-visible access state: read-only vs write, with the time left as a ring. */
export function CapabilityPill() {
  const { state, left, fraction } = useCapability(5_000);
  const stepping = useAdmin((s) => s.stepping);
  const stepUp = useAdmin((s) => s.stepUp);
  const c = CAP[state];
  const active = state === "active";
  return (
    <div className={cn("flex h-9 items-center gap-2.5 rounded-xl border pl-1.5 pr-1.5", active ? "border-ok/25 bg-ok/[0.05]" : "border-line bg-ink-2")}>
      <Ring value={active ? fraction : 0} size={24} stroke={2.5} tone={active ? (left !== null && left <= 2 ? "warn" : "ok") : "fg"}>
        {active ? <ShieldCheck className="size-3 text-ok" /> : <Lock className="size-3 text-fg-3" />}
      </Ring>
      <div className="shrink-0 leading-tight">
        <div className="text-[12px] font-semibold text-fg">{c.label}</div>
        <div className={cn("whitespace-nowrap text-[10.5px] tabular", active ? "text-fg-3" : c.tone === "bad" ? "text-bad" : "text-fg-3")}>{active && left !== null ? `${left} min left` : c.sub}</div>
      </div>
      {!active && (
        <Button size="sm" variant="primary" icon={<KeyRound className="size-3.5" />} loading={stepping} disabled={state === "relogin"} onClick={() => void stepUp()} className="ml-1">
          Step up
        </Button>
      )}
    </div>
  );
}

export function StepUpButton({ size = "sm" }: { size?: "xs" | "sm" | "md" }) {
  const stepping = useAdmin((s) => s.stepping);
  const stepUp = useAdmin((s) => s.stepUp);
  const { state } = useCapability();
  if (state === "active") return null;
  return (
    <Button size={size} variant="primary" icon={<KeyRound className="size-3.5" />} loading={stepping} disabled={state === "relogin"} onClick={() => void stepUp()}>
      Step up
    </Button>
  );
}

/* ------------------------------------------------------------------ fields */

export const fieldCls =
  "w-full rounded-[10px] border border-line bg-ink-2 px-3 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-4 focus:border-accent/60 focus:bg-ink-1";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    // A div, not a label: kit Input already renders its own <label>.
    <div role="group" aria-label={label} className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-[11.5px] font-medium text-fg-2">{label}</span>
      {children}
      {hint && <span className="text-[11px] leading-relaxed text-fg-3">{hint}</span>}
    </div>
  );
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea spellCheck={false} className={cn(fieldCls, "min-h-[84px] resize-y py-2 leading-relaxed", className)} {...rest} />;
}

export function SelectField({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldCls, "h-9 cursor-pointer pr-8", className)} {...rest}>
      {children}
    </select>
  );
}

/** Pill-style filter with a count, for facet rows above lists. */
export function Facet({ on, onClick, children, count, tone }: { on: boolean; onClick: () => void; children: ReactNode; count?: number | null; tone?: "bad" | "warn" }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
        on ? "border-line-2 bg-ink-4 text-fg" : "border-line bg-transparent text-fg-3 hover:border-line-2 hover:text-fg-2",
      )}
    >
      {tone && <span className={cn("size-1.5 rounded-full", tone === "bad" ? "bg-bad" : "bg-warn")} />}
      {children}
      {count !== undefined && count !== null && <span className={cn("text-[11px] tabular", on ? "text-fg-2" : "text-fg-4")}>{count}</span>}
    </button>
  );
}

/** Checkbox drawn to match the kit. */
export function Check({ checked, onChange, label, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: string; indeterminate?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors",
        checked || indeterminate ? "border-accent bg-accent text-accent-ink" : "border-line-2 bg-ink-2 hover:border-fg-3",
      )}
    >
      {indeterminate ? <span className="h-[2px] w-2 rounded bg-current" /> : checked ? <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M2.5 6.2 5 8.6l4.6-5" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
    </button>
  );
}
