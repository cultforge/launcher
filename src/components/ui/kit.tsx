import { forwardRef, useId, useRef, useState, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { motion } from "motion/react";
import type { Presence } from "@/data/types";
import { cn } from "@/lib/cn";

/* ------------------------------------------------------------------ surfaces */

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-line bg-ink-1", className)} {...rest} />;
}

export function SectionTitle({ title, hint, action, className }: { title: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
        {hint && <p className="mt-0.5 text-[12.5px] text-fg-3">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ icon, art, title, body, action, className }: { icon?: ReactNode; /** Larger picture shown without the icon frame. */ art?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {art && <div className="mb-3">{art}</div>}
      {icon && <div className="mb-4 grid size-12 place-items-center rounded-2xl border border-line bg-ink-2 text-fg-3">{icon}</div>}
      <div className="text-[14px] font-semibold text-fg">{title}</div>
      {body && <div className="mt-1 max-w-sm text-[12.5px] text-fg-3">{body}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* --------------------------------------------------------------------- chips */

type Tone = "neutral" | "accent" | "ok" | "warn" | "bad" | "info";

const CHIP_TONES: Record<Tone, string> = {
  neutral: "border-line bg-white/[0.03] text-fg-2",
  accent: "border-accent/30 bg-accent/10 text-accent",
  ok: "border-ok/25 bg-ok/10 text-ok",
  warn: "border-warn/25 bg-warn/10 text-warn",
  bad: "border-bad/25 bg-bad/10 text-bad",
  info: "border-info/25 bg-info/10 text-info",
};

export function Chip({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[11.5px] font-medium", CHIP_TONES[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

const DOT_TONES: Record<Tone, string> = {
  neutral: "bg-fg-4",
  accent: "bg-accent",
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-info",
};

export function Dot({ tone = "neutral", pulse, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)}>
      {pulse && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", DOT_TONES[tone])} />}
      <span className={cn("relative inline-flex size-2 rounded-full", DOT_TONES[tone])} />
    </span>
  );
}

export const PRESENCE_TONE: Record<Presence, Tone> = { playing: "accent", online: "ok", away: "warn", offline: "neutral" };

export function Avatar({
  name,
  hue,
  size = 32,
  presence,
  className,
  square,
  src,
}: {
  name: string;
  hue: number;
  size?: number;
  presence?: Presence;
  className?: string;
  square?: boolean;
  /** Profile picture; initials show until it loads or if it fails. */
  src?: string;
}) {
  const ring = Math.max(8, Math.round(size * 0.3));
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center font-semibold text-white/95", square ? "rounded-[30%]" : "rounded-full", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: `linear-gradient(140deg, hsl(${hue} 85% 58%), hsl(${(hue + 45) % 360} 75% 34%))`,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
      {src && broken !== src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setBroken(src)}
          className={cn("absolute inset-0 size-full object-cover", square ? "rounded-[30%]" : "rounded-full")}
        />
      )}
      {presence && (
        <span
          className={cn("absolute -bottom-px -right-px rounded-full ring-[2.5px] ring-void", DOT_TONES[PRESENCE_TONE[presence]])}
          style={{ width: ring, height: ring }}
        />
      )}
    </span>
  );
}

export function AvatarStack({ people, size = 24, max = 5 }: { people: { name: string; hue: number; avatar?: string }[]; size?: number; max?: number }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex items-center">
      {shown.map((p, i) => (
        <span key={p.name + i} className="rounded-full ring-2 ring-ink-1" style={{ marginLeft: i ? -size * 0.3 : 0 }}>
          <Avatar name={p.name} hue={p.hue} src={p.avatar} size={size} />
        </span>
      ))}
      {extra > 0 && (
        <span
          className="grid place-items-center rounded-full bg-ink-4 text-[10px] font-semibold text-fg-2 ring-2 ring-ink-1 tabular"
          style={{ width: size, height: size, marginLeft: -size * 0.3 }}
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ controls */

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "relative flex h-[22px] w-[38px] shrink-0 items-center rounded-full px-[3px] transition-colors duration-200 disabled:opacity-40",
        checked ? "justify-end bg-accent" : "justify-start bg-ink-4 shadow-[inset_0_0_0_1px_var(--color-line-2)]",
      )}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 700, damping: 38 }}
        className={cn("size-4 rounded-full shadow-md", checked ? "bg-accent-ink" : "bg-fg-2")}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; count?: number; disabled?: boolean }[];
  size?: "sm" | "md";
  className?: string;
}) {
  const id = useId();
  return (
    <div role="tablist" className={cn("inline-flex items-center rounded-[11px] border border-line bg-ink-2 p-0.5", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative whitespace-nowrap rounded-[9px] font-medium transition-colors disabled:opacity-40",
              size === "sm" ? "h-6 px-2.5 text-[11.5px]" : "h-7.5 px-3 text-[12.5px]",
              on ? "text-fg" : "text-fg-3 hover:text-fg-2",
            )}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-[9px] border border-line-2 bg-ink-4"
                transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {o.label}
              {o.count !== undefined && <span className={cn("text-[10.5px] tabular", on ? "text-fg-2" : "text-fg-4")}>{o.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; icon?: ReactNode; badge?: number }[];
  className?: string;
}) {
  const id = useId();
  return (
    <div role="tablist" className={cn("flex items-center gap-1", className)}>
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={cn("relative flex h-11 items-center gap-2 px-3 text-[13px] font-medium transition-colors", on ? "text-fg" : "text-fg-3 hover:text-fg-2")}
          >
            {t.icon}
            {t.label}
            {t.badge ? <span className="rounded-full bg-accent/15 px-1.5 text-[10.5px] font-semibold text-accent tabular">{t.badge}</span> : null}
            {on && (
              <motion.span
                layoutId={`tab-${id}`}
                className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent"
                transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode; right?: ReactNode; wrapClassName?: string };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon, right, wrapClassName, className, ...rest }, ref) {
  return (
    <label
      className={cn(
        "flex h-9 items-center gap-2 rounded-[10px] border border-line bg-ink-2 px-3 transition-colors focus-within:border-accent/60 focus-within:bg-ink-1",
        wrapClassName,
      )}
    >
      {icon && <span className="shrink-0 text-fg-3">{icon}</span>}
      <input ref={ref} autoComplete="off" spellCheck={false} className={cn("min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-4", className)} {...rest} />
      {right}
    </label>
  );
});

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  band,
  marks,
  format,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  band?: [number, number];
  marks?: number[];
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const setFrom = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const v = Math.round((min + t * (max - min)) / step) * step;
    onChange(Math.min(max, Math.max(min, v)));
  };
  return (
    <div className={cn("select-none", disabled && "pointer-events-none opacity-40")}>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format ? format(value) : String(value)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setFrom(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons & 1) setFrom(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(max, value + step));
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(min, value - step));
        }}
        className="group relative h-6 outline-none"
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink-4" />
        {band && (
          <div
            className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ok/30"
            style={{ left: `${pct(band[0])}%`, width: `${pct(band[1]) - pct(band[0])}%` }}
          />
        )}
        <div className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent" style={{ width: `${pct(value)}%` }} />
        <div
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg shadow-[0_0_0_4px_rgb(0_0_0/0.65)] transition-transform group-focus-visible:ring-2 group-focus-visible:ring-accent group-active:scale-110"
          style={{ left: `${pct(value)}%` }}
        />
      </div>
      {marks && (
        <div className="relative mt-1 h-4 text-[10.5px] text-fg-3 tabular">
          {marks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2" style={{ left: `${pct(m)}%` }}>
              {format ? format(m) : m}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const BAR_TONES: Record<Tone, string> = { ...DOT_TONES, neutral: "bg-fg-3" };

export function Progress({ value, tone = "accent", className, indeterminate }: { value: number; tone?: Tone; className?: string; indeterminate?: boolean }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-white/[0.07]", className)}>
      {indeterminate ? (
        <div className={cn("h-full w-1/3 rounded-full animate-[slide_1.2s_ease-in-out_infinite]", BAR_TONES[tone])} />
      ) : (
        <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out", BAR_TONES[tone])} style={{ width: `${Math.round(value * 100)}%` }} />
      )}
    </div>
  );
}

/** Settings-style row: label and hint on the left, control on the right. */
export function Row({ title, hint, children, className }: { title: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-8 border-b border-line py-4 last:border-0", className)}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-fg">{title}</div>
        {hint && <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function Stat({ label, value, sub, icon, className }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center gap-2 text-[11.5px] font-medium uppercase tracking-[0.08em] text-fg-3">
        {icon}
        {label}
      </div>
      <div className="mt-2 text-[22px] font-semibold tracking-tight text-fg tabular">{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-fg-3">{sub}</div>}
    </Card>
  );
}

/** Square tile for mods and projects: the project's icon, or a hue gradient with initials. */
export function Glyph({ name, hue, size = 40, src, className }: { name: string; hue: number; size?: number; src?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const showImg = !!src && broken !== src;
  const initials = name
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[28%] font-semibold text-white", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.34),
        background: showImg ? "var(--s-3)" : `radial-gradient(120% 120% at 20% 0%, hsl(${hue} 90% 62%), hsl(${(hue + 30) % 360} 70% 30%) 70%)`,
        boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.12)",
      }}
    >
      {showImg ? (
        <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(src)} className="absolute inset-0 size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}
