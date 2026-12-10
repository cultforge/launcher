/**
 * Console charts: one series each, accent or neutral ink, thin marks,
 * recessive grid, a hover readout on every plot. No entrance animation.
 */
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const TONE = {
  accent: "var(--a)",
  ok: "var(--color-ok)",
  warn: "var(--color-warn)",
  bad: "var(--color-bad)",
  info: "var(--color-info)",
  fg: "var(--color-fg-2)",
};
type ChartTone = keyof typeof TONE;

const nice = (v: number) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};

/** Area chart with a crosshair readout. `labelAt(i)` names a point ("-12m", "14:00"). */
export function AreaChart({
  data,
  height = 160,
  tone = "accent",
  labelAt,
  format = (v) => v.toLocaleString(),
  ticks = 4,
  fill,
  className,
}: {
  data: number[];
  height?: number;
  /** Grow to the parent's free height (min `height`). */
  fill?: boolean;
  tone?: ChartTone;
  labelAt: (i: number) => string;
  format?: (v: number) => string;
  ticks?: number;
  className?: string;
}) {
  const gid = `area-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!fill || !el) return;
    const ro = new ResizeObserver(() => setMeasured(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill, data.length >= 2]);
  const W = 1000;
  const H = fill ? Math.max(height, measured ?? height) : height;
  const padT = 8;
  const padB = 22;
  if (data.length < 2) return <div className={cn("grid place-items-center text-[12px] text-fg-3", className)} style={{ height }}>Not enough points yet</div>;
  const top = nice(Math.max(...data) * 1.1);
  const x = (i: number) => (i / (data.length - 1)) * W;
  const y = (v: number) => padT + (1 - v / top) * (H - padT - padB);
  const line = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const color = TONE[tone];
  const step = Math.max(1, Math.round(data.length / 6));
  const onMove = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    setHover(Math.round(t * (data.length - 1)));
  };
  return (
    <div ref={box} className={cn("relative select-none", fill && "flex-1", className)} style={fill ? { minHeight: height } : { height }} onPointerMove={(e) => onMove(e.clientX)} onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.22" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const yy = padT + (i / ticks) * (H - padT - padB);
          return <line key={i} x1="0" x2={W} y1={yy} y2={yy} stroke="rgb(255 255 255 / 0.05)" strokeWidth="1" vectorEffect="non-scaling-stroke" />;
        })}
        <path d={`${line} L${W},${H - padB} L0,${H - padB} Z`} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="rgb(255 255 255 / 0.25)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* y labels */}
      {Array.from({ length: ticks + 1 }, (_, i) => (
        <span key={i} className="pointer-events-none absolute left-0 -translate-y-full pb-0.5 text-[10px] text-fg-4 tabular" style={{ top: padT + (i / ticks) * (H - padT - padB) }}>
          {i < ticks ? format(top * (1 - i / ticks)) : ""}
        </span>
      ))}
      {/* x labels */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4">
        {data.map((_, i) =>
          i % step === 0 || i === data.length - 1 ? (
            <span key={i} className={cn("absolute text-[10px] text-fg-4 tabular", i === 0 ? "" : i === data.length - 1 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${(i / (data.length - 1)) * 100}%` }}>
              {labelAt(i)}
            </span>
          ) : null,
        )}
      </div>
      {hover !== null && (
        <>
          <span
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-void"
            style={{ left: `${(hover / (data.length - 1)) * 100}%`, top: y(data[hover]), background: color }}
          />
          <div
            className={cn("pointer-events-none absolute top-0 z-10 rounded-lg border border-line-2 bg-ink-3 px-2 py-1 text-[11px] shadow-lg", hover > data.length / 2 ? "-translate-x-[calc(100%+10px)]" : "translate-x-[10px]")}
            style={{ left: `${(hover / (data.length - 1)) * 100}%` }}
          >
            <div className="text-fg-3">{labelAt(hover)}</div>
            <div className="font-semibold text-fg tabular">{format(data[hover])}</div>
          </div>
        </>
      )}
    </div>
  );
}

/** Column chart with a hover readout per bar; the last bar can be highlighted. */
export function Columns({
  data,
  height = 120,
  labelAt,
  format = (v) => v.toLocaleString(),
  highlightLast = true,
  className,
}: {
  data: number[];
  height?: number;
  labelAt: (i: number) => string;
  format?: (v: number) => string;
  highlightLast?: boolean;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data, 1);
  const step = Math.max(1, Math.round(data.length / 6));
  return (
    <div className={cn("relative", className)}>
      <div className="flex items-end gap-[3px]" style={{ height }} onPointerLeave={() => setHover(null)}>
        {data.map((v, i) => {
          const last = highlightLast && i === data.length - 1;
          return (
            <div key={i} className="relative flex h-full flex-1 items-end" onPointerEnter={() => setHover(i)}>
              <div
                className={cn("w-full rounded-t-[4px] transition-colors", last ? "bg-accent" : hover === i ? "bg-white/[0.32]" : "bg-white/[0.13]")}
                style={{ height: `${Math.max(v ? 3 : 1.5, (v / max) * 100)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="relative mt-1.5 h-4">
        {data.map((_, i) =>
          i % step === 0 || i === data.length - 1 ? (
            <span key={i} className="absolute -translate-x-1/2 text-[10px] text-fg-4 tabular" style={{ left: `${((i + 0.5) / data.length) * 100}%` }}>
              {labelAt(i)}
            </span>
          ) : null,
        )}
      </div>
      {hover !== null && (
        <div
          className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line-2 bg-ink-3 px-2 py-1 text-[11px] shadow-lg"
          style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}
        >
          <div className="text-fg-3">{labelAt(hover)}</div>
          <div className="font-semibold text-fg tabular">{format(data[hover])}</div>
        </div>
      )}
    </div>
  );
}

/** Latency on a log scale, with the slow zone marked. */
export function LatencyBar({ ms, warnAt = 150, badAt = 400, status, className }: { ms: number | null; warnAt?: number; badAt?: number; status?: "ok" | "warn" | "bad" | "neutral" | "info" | "accent"; className?: string }) {
  const max = 1000;
  const pos = (v: number) => (Math.log10(Math.max(1, v)) / Math.log10(max)) * 100;
  // The service's own status wins (an assistant is slow by nature); thresholds only when there is none.
  const tone = ms === null ? "bg-fg-4" : status === "ok" ? "bg-ok/80" : status === "warn" ? "bg-warn" : status === "bad" ? "bg-bad" : ms >= badAt ? "bg-bad" : ms >= warnAt ? "bg-warn" : "bg-ok";
  return (
    <div className={cn("relative h-1.5 rounded-full bg-white/[0.06]", className)}>
      <span className="absolute inset-y-0 rounded-r-full bg-warn/[0.12]" style={{ left: `${pos(warnAt)}%`, right: 0 }} />
      {ms !== null && <span className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-500", tone)} style={{ width: `${Math.max(2, pos(ms))}%` }} />}
    </div>
  );
}

/** Horizontal share bar for a handful of named parts, labelled below. */
export function ShareBar({ parts, className }: { parts: { label: string; value: number }[]; className?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const shades = ["bg-fg-2", "bg-fg-3", "bg-fg-4", "bg-white/[0.12]"];
  return (
    <div className={className}>
      <div className="flex h-2 gap-[2px] overflow-hidden rounded-full">
        {parts.map((p, i) => (
          <span key={p.label} className={cn("h-full first:rounded-l-full last:rounded-r-full", shades[i % shades.length])} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${p.value.toLocaleString()}`} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {parts.map((p, i) => (
          <span key={p.label} className="inline-flex items-center gap-1.5 text-[11.5px] text-fg-2">
            <span className={cn("size-2 rounded-[3px]", shades[i % shades.length])} />
            <span className="capitalize">{p.label}</span>
            <span className="text-fg-3 tabular">{Math.round((p.value / total) * 100)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Thin meter for "used of max" with an optional tone threshold. */
export function UseMeter({ value, max, plain, className }: { value: number; max: number | null; /** No warning colours (capacity, not a problem). */ plain?: boolean; className?: string }) {
  if (max === null || max <= 0) return <div className={cn("h-1 rounded-full bg-white/[0.06]", className)} />;
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className={cn("h-1 overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div className={cn("h-full rounded-full", plain ? (pct >= 100 ? "bg-fg-4" : "bg-fg-3") : pct >= 100 ? "bg-bad" : pct > 80 ? "bg-warn" : "bg-fg-2")} style={{ width: `${pct}%` }} />
    </div>
  );
}
