import { useMemo, type ReactNode } from "react";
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
