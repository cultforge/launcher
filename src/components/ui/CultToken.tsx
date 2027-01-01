/** The CultToken: an 8-sided pixel coin (16×16 grid, like a Minecraft item) with the forge flame struck into it. */
import { cn } from "@/lib/cn";

/** One character per pixel: o rim, L light, g gold, d dark gold, f flame, h flame core. */
const PIXELS = [
  "....oooooooo....",
  "..ooLLLLLLLgoo..",
  ".oLLgggggggggdo.",
  ".oLgggggfggggdo.",
  "oLgggggffggggggo",
  "oLggggfffggfgggo",
  "oLgggffhffffgggo",
  "oLgggfhhhfffgggo",
  "oLggffhhhhffgggo",
  "oLggffhhhhffggdo",
  "oLgggffhhffgggdo",
  "ogggggffffggggdo",
  ".ogggggggggggdo.",
  ".ogdggggggggddo.",
  "..oodddddddddo..",
  "....oooooooo....",
];
const COLOR: Record<string, string> = { o: "#5a2d05", L: "#ffe9a0", g: "#ffc53d", d: "#d98a1c", f: "#ff6b2c", h: "#fff2c2" };

export function CultToken({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" className={cn("shrink-0", className)} aria-hidden>
      {PIXELS.flatMap((row, y) =>
        // Runs of one colour become one rect.
        [...row.matchAll(/([^.])\1*/g)].map((m) => <rect key={`${m.index}-${y}`} x={m.index} y={y} width={m[0].length} height={1} fill={COLOR[m[1]]} />),
      )}
    </svg>
  );
}

/** An amount with its coin. */
export function Tokens({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 font-semibold tabular", className)} title={`${value.toLocaleString()} CultTokens`}>
      <CultToken size={size} />
      {value.toLocaleString()}
    </span>
  );
}
