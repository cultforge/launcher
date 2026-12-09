import { useId, type ReactNode } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";

const TONE_VAR = {
  accent: "var(--a)",
  ok: "var(--color-ok)",
  warn: "var(--color-warn)",
  bad: "var(--color-bad)",
  info: "var(--color-info)",
  fg: "var(--color-fg-2)",
};
type ChartTone = keyof typeof TONE_VAR;

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");

export function Sparkline({
  data,
  width = 120,
  height = 32,
  max,
  tone = "accent",
  className,
}: {
  data: number[];
  width?: number;
  height?: number;
  max?: number;
  tone?: ChartTone;
  className?: string;
}) {
  const gid = `spark-${safeId(useId())}`;
  if (data.length < 2) return <svg width={width} height={height} className={className} />;
  const hi = max ?? Math.max(...data, 1);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - (v / hi) * (height - 3) - 1.5]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const color = TONE_VAR[tone];
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.32" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={`url(#${gid})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.4" fill={color} />
    </svg>
  );
}

export function Bars({
  values,
  labels,
  highlight,
  height = 96,
  format,
}: {
  values: number[];
  labels: string[];
  highlight?: number;
  height?: number;
  format?: (v: number) => string;
}) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-2" style={{ height }}>
      {values.map((v, i) => (
        <div key={i} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <div className="relative flex w-full flex-1 items-end">
            <motion.div
              initial={{ height: 0 }}
              animate={{ height: `${Math.max(v ? 6 : 3, (v / max) * 100)}%` }}
              transition={{ delay: i * 0.035, type: "spring", bounce: 0.2, duration: 0.6 }}
              className={cn("w-full rounded-[5px]", i === highlight ? "bg-accent" : "bg-white/[0.09] group-hover:bg-white/[0.18]")}
            />
            <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10.5px] text-fg-2 opacity-0 transition-opacity group-hover:opacity-100 tabular">
              {format ? format(v) : v}
            </span>
          </div>
          <span className={cn("text-[10.5px]", i === highlight ? "font-semibold text-fg" : "text-fg-3")}>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export function Ring({
  value,
  size = 40,
  stroke = 4,
  tone = "accent",
  children,
  className,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: ChartTone;
  children?: ReactNode;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={TONE_VAR[tone]}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: "stroke-dashoffset .45s cubic-bezier(.2,.9,.1,1)" }}
        />
      </svg>
      {children && <span className="absolute inset-0 grid place-items-center">{children}</span>}
    </span>
  );
}

export function PingBars({ ping, offline }: { ping: number; offline?: boolean }) {
  const level = offline ? 0 : ping < 50 ? 4 : ping < 90 ? 3 : ping < 150 ? 2 : 1;
  const tone = level >= 3 ? "bg-ok" : level === 2 ? "bg-warn" : "bg-bad";
  return (
    <span className="inline-flex h-3.5 items-end gap-[2px]" aria-label={offline ? "Offline" : `${ping} ms`}>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={cn("w-[3px] rounded-[1px]", i <= level ? tone : "bg-white/[0.12]")} style={{ height: `${i * 25}%` }} />
      ))}
    </span>
  );
}

/** Horizontal fill meter with a label, e.g. player counts. */
export function Meter({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = Math.min(100, (value / Math.max(1, max)) * 100);
  return (
    <div className={cn("h-1 overflow-hidden rounded-full bg-white/[0.07]", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", pct > 85 ? "bg-warn" : "bg-fg-2")} style={{ width: `${pct}%` }} />
    </div>
  );
}
