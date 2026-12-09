import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { RotateCcw } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";

/** Wrap the first match of `q` in `text` with a subtle mark. */
export function Hi({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[3px] bg-white/15 px-px text-fg">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

/** Small round reset button; fades in when the value differs from its default. */
export function ResetButton({ show, onReset, label = "Reset to default", title }: { show: boolean; onReset: () => void; label?: string; title?: string }) {
  return (
    <div className="grid size-7 shrink-0 place-items-center">
      <AnimatePresence initial={false}>
        {show && (
          <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.12 }}>
            <Tooltip label={title ?? label}>
              <button
                type="button"
                aria-label={label}
                onClick={onReset}
                className="grid size-7 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-white/[0.06] hover:text-accent"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </Tooltip>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A settings row with a "changed" marker and a reset button. */
export function SettingRow({
  title,
  hint,
  changed,
  onReset,
  resetTitle,
  children,
  q = "",
  mono,
  className,
}: {
  title: string;
  hint?: ReactNode;
  changed?: boolean;
  onReset?: () => void;
  resetTitle?: string;
  children: ReactNode;
  q?: string;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-6 border-b border-line py-3 last:border-0", className)}>
      <div className="min-w-[112px] flex-1">
        <div className={cn("flex items-center gap-2 text-[13px] font-medium text-fg", mono && "font-mono text-[12px]")}>
          <span className="truncate">
            <Hi text={title} q={q} />
          </span>
          {changed && <span className="size-1.5 shrink-0 rounded-full bg-fg-2" title="Changed from default" />}
        </div>
        {hint && <div className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-fg-3">{typeof hint === "string" ? <Hi text={hint} q={q} /> : hint}</div>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        {children}
        {onReset && <ResetButton show={!!changed} onReset={onReset} title={resetTitle} />}
      </div>
    </div>
  );
}

const fieldCls =
  "h-8 rounded-lg border border-line bg-ink-2 px-2.5 text-[12.5px] text-fg outline-none transition-colors placeholder:text-fg-4 focus:border-accent/60 focus:bg-ink-1";

/** Text input that commits on blur / Enter and reverts on Escape. */
export function TextField({
  value,
  onCommit,
  mono,
  className,
  placeholder,
  validate,
  ariaLabel,
}: {
  value: string;
  onCommit: (v: string) => void;
  mono?: boolean;
  className?: string;
  placeholder?: string;
  validate?: (v: string) => boolean;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const bad = draft !== null && validate ? !validate(draft) : false;
  const commit = () => {
    if (draft !== null && draft !== value && !bad) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      value={shown}
      aria-label={ariaLabel}
      spellCheck={false}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setDraft(null);
      }}
      className={cn(fieldCls, mono && "font-mono text-[12px]", bad && "border-bad/60", className)}
    />
  );
}

export function NumberField({ value, onCommit, int, min, max, className, ariaLabel }: { value: string; onCommit: (v: string) => void; int?: boolean; min?: number; max?: number; className?: string; ariaLabel?: string }) {
  const ok = (v: string) => {
    const t = v.trim();
    if (!(int ? /^[+-]?\d+$/ : /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/).test(t)) return false;
    const n = Number(t);
    return (min === undefined || n >= min) && (max === undefined || n <= max);
  };
  return <TextField value={value} onCommit={(v) => onCommit(v.trim())} validate={ok} mono className={cn("w-28 text-right tabular", className)} ariaLabel={ariaLabel} />;
}

export function Select({ value, options, onChange, ariaLabel }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; ariaLabel?: string }) {
  const known = options.some((o) => o.value === value);
  return (
    <select
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={cn(fieldCls, "max-w-[240px] cursor-pointer pr-7")}
    >
      {!known && <option value={value}>{value || "—"}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** "Show more" button for windowed lists. */
export function ShowMore({ left, page = 200, onClick }: { left: number; page?: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <button type="button" onClick={onClick} className="w-full py-3 text-center text-[12px] font-medium text-fg-3 hover:text-fg">
      Show {Math.min(page, left)} more of {left}
    </button>
  );
}

/** Section heading used inside the settings centre. */
export function Heading({ title, hint, action }: { title: ReactNode; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h3>
        {hint && <p className="mt-0.5 text-[12.5px] text-fg-3">{hint}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export function GroupLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 pb-1 pt-4">
      <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg-3">{children}</span>
      {action}
    </div>
  );
}
