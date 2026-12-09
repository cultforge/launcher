import { useId, useMemo, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { rng } from "@/lib/rng";

const COS = 0.866;

interface Cube {
  x: number;
  y: number;
  key: string;
  shade: number;
  depth: number;
  k: number;
}

/** Deterministic isometric voxel cluster: the CultForge "forge" motif. */
function cluster(seed: string, s: number): Cube[] {
  const r = rng(seed);
  const out: Cube[] = [];
  const n = 3;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const edge = i === 0 || j === 0 || i === n - 1 || j === n - 1;
      const h = Math.floor(r() * (edge ? 2.2 : 3.4)) + (i === 1 && j === 1 ? 1 : 0);
      for (let k = 0; k < h; k++) {
        out.push({ x: (i - j) * COS * s, y: (i + j) * 0.5 * s - k * s, key: `${i}${j}${k}`, shade: r(), depth: i + j, k });
      }
    }
  }
  // Painter's order: far cells first, then bottom to top.
  return out.sort((a, b) => a.depth - b.depth || a.k - b.k);
}

function CubeShape({ c, s, a, b }: { c: Cube; s: number; a: number; b: number }) {
  const { x, y } = c;
  const top = `${x},${y - s * 0.5} ${x + COS * s},${y} ${x},${y + s * 0.5} ${x - COS * s},${y}`;
  const left = `${x - COS * s},${y} ${x},${y + s * 0.5} ${x},${y + s * 1.5} ${x - COS * s},${y + s}`;
  const right = `${x},${y + s * 0.5} ${x + COS * s},${y} ${x + COS * s},${y + s} ${x},${y + s * 1.5}`;
  const l = 58 + c.shade * 10;
  return (
    <g stroke="rgb(255 255 255 / 0.16)" strokeWidth="0.5" strokeLinejoin="round">
      <polygon points={top} fill={`hsl(${a} 90% ${l}%)`} />
      <polygon points={left} fill={`hsl(${a} 70% ${l - 28}%)`} />
      <polygon points={right} fill={`hsl(${b} 65% ${l - 38}%)`} />
    </g>
  );
}

export function VoxelMark({ seed, hues, className }: { seed: string; hues: [number, number]; className?: string }) {
  const s = 14;
  const cubes = useMemo(() => cluster(seed, s), [seed]);
  return (
    <svg viewBox="-50 -62 100 100" className={className} aria-hidden>
      {cubes.map((c) => (
        <CubeShape key={c.key} c={c} s={s} a={hues[0]} b={hues[1]} />
      ))}
    </svg>
  );
}

/** Generated cover art for builds, releases and guilds. */
export function Cover({
  hues,
  seed,
  className,
  mark = true,
  markClassName,
  children,
  fade = true,
}: {
  hues: [number, number];
  seed: string;
  className?: string;
  mark?: boolean;
  markClassName?: string;
  children?: ReactNode;
  fade?: boolean;
}) {
  const [a, b] = hues;
  return (
    <div className={cn("relative isolate overflow-hidden bg-black", className)}>
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(110% 90% at 85% 0%, hsl(${a} 95% 52% / 0.55), transparent 58%), radial-gradient(80% 100% at 0% 100%, hsl(${b} 90% 48% / 0.42), transparent 62%), #000`,
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.05) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          maskImage: "radial-gradient(100% 100% at 80% 10%, black, transparent 70%)",
        }}
      />
      {fade && <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />}
      {mark && (
        <VoxelMark
          seed={seed}
          hues={hues}
          className={cn("absolute right-[6%] top-1/2 h-[78%] -translate-y-1/2 drop-shadow-[0_20px_40px_rgb(0_0_0/0.7)]", markClassName)}
        />
      )}
      {children && <div className="relative h-full">{children}</div>}
    </div>
  );
}

/** Product mark: a single isometric cube in the accent color. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <polygon points="12,2 21,7 12,12 3,7" fill="var(--a)" />
      <polygon points="3,7 12,12 12,22 3,17" fill="color-mix(in oklab, var(--a) 55%, black)" />
      <polygon points="12,12 21,7 21,17 12,22" fill="color-mix(in oklab, var(--a) 30%, black)" />
    </svg>
  );
}

const BRAND_PATH =
  "M989.76 265c0.009 0.084 0.014 0.181 0.014 0.28s-0.005 0.196-0.015 0.292l0.001-0.012-65.56 336.68c0 0.24 0 0.48 0 0.72-21.2 112.759-118.855 196.944-236.19 197.040h-352.45c-0.027 0-0.060 0-0.092 0-117.639 0-215.471-84.809-235.689-196.621l-0.219-1.459-65.24-336.36c-0.009-0.084-0.014-0.181-0.014-0.28s0.005-0.196 0.015-0.292l-0.001 0.012c-1.388-7.509-2.182-16.15-2.182-24.976 0-79.529 64.471-144 144-144 39.744 0 75.728 16.101 101.783 42.137l-0.001-0.001 1.4 1.48 158.76 180.36h148l158.84-180.36c0.44-0.52 0.92-1 1.4-1.48 26.046-25.991 61.976-42.086 101.666-42.16h0.014c79.489 0.053 143.907 64.504 143.907 144 0 8.835-0.796 17.484-2.319 25.879l0.132-0.879zM416 512h-32v-32c0-17.673-14.327-32-32-32s-32 14.327-32 32v0 32h-32c-17.673 0-32 14.327-32 32s14.327 32 32 32v0h32v32c0 17.673 14.327 32 32 32s32-14.327 32-32v0-32h32c17.673 0 32-14.327 32-32s-14.327-32-32-32v0zM576 544c0 17.673 14.327 32 32 32v0h96c17.673 0 32-14.327 32-32s-14.327-32-32-32v0h-96c-17.673 0-32 14.327-32 32v0zM913.48 194.12c-11.961-17.064-30.107-29.091-51.119-32.849l-0.481-0.071c-4.162-0.764-8.952-1.201-13.843-1.201-21.803 0-41.577 8.683-56.055 22.779l0.018-0.017-120.8 137.24h16.8c0.010 0 0.021 0 0.032 0 85.71 0 160.927 44.929 203.382 112.521l0.586 0.999 34.96-180c0.737-4.059 1.158-8.731 1.158-13.501 0-17.211-5.484-33.141-14.8-46.138l0.162 0.238z";

/**
 * CultForge brand mark: the controller glyph from the B3 launcher header,
 * filled with the brand gradient (violet → magenta) or the current accent.
 */
export function BrandMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "accent" | "mono" }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 1024 1024" className={className} aria-hidden>
      <defs>
        <linearGradient id={`bm${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={tone === "accent" ? "var(--a)" : "#9b5cff"} />
          <stop offset="1" stopColor={tone === "accent" ? "color-mix(in oklab, var(--a) 60%, #ff2bd6)" : "#ff2bd6"} />
        </linearGradient>
      </defs>
      <g transform="translate(0,1024) scale(1,-1)">
        <path d={BRAND_PATH} fill={tone === "mono" ? "currentColor" : `url(#bm${id})`} />
      </g>
    </svg>
  );
}

/** "CULTFORGE" wordmark from the B3 header: heavy, wide-tracked caps. */
export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("select-none text-[12px] font-black uppercase tracking-[0.32em] text-fg", className)}>CultForge</span>;
}
