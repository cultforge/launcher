/** A whole Minecraft player in CSS 3D, cut from a 64×64 skin with its outer layer. Drag to turn. */
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import type { Pose } from "@/stores/profile";

/** Box size, skin offset of the base and outer layer, and position (skin pixels, y down from the head's top). */
type Part = { w: number; h: number; d: number; u: number; v: number; u2: number; v2: number; x: number; y: number; turn?: string };

/** How the right arm, left arm, right leg and left leg turn around their joint. */
const TURNS: Record<Pose, string[]> = {
  stand: [],
  wave: ["rotateZ(155deg)", "rotateZ(-4deg)"],
  walk: ["rotateX(-30deg)", "rotateX(30deg)", "rotateX(30deg)", "rotateX(-30deg)"],
  cheer: ["rotateZ(150deg)", "rotateZ(-150deg)"],
  point: ["rotateX(88deg) rotateY(-14deg)"],
  sit: ["rotateX(28deg)", "rotateX(28deg)", "rotateX(82deg) rotateY(9deg)", "rotateX(82deg) rotateY(-9deg)"],
};

const parts = (slim: boolean, pose: Pose): Part[] => {
  const arm = slim ? 3 : 4;
  return [
    { w: 8, h: 8, d: 8, u: 0, v: 0, u2: 32, v2: 0, x: 0, y: 4 },
    { w: 8, h: 12, d: 4, u: 16, v: 16, u2: 16, v2: 32, x: 0, y: 14 },
    { w: arm, h: 12, d: 4, u: 40, v: 16, u2: 40, v2: 32, x: -4 - arm / 2, y: 14 },
    { w: arm, h: 12, d: 4, u: 32, v: 48, u2: 48, v2: 48, x: 4 + arm / 2, y: 14 },
    { w: 4, h: 12, d: 4, u: 0, v: 16, u2: 0, v2: 32, x: -2, y: 26 },
    { w: 4, h: 12, d: 4, u: 16, v: 48, u2: 0, v2: 48, x: 2, y: 26 },
  ].map((p, i) => ({ ...p, turn: TURNS[pose][i - 2] }));
};

function Box({ p, k, src, outer }: { p: Part; k: number; src: string; outer: boolean }) {
  const { w, h, d } = p;
  const [u, v] = outer ? [p.u2, p.v2] : [p.u, p.v];
  const grow = outer ? 0.25 : 0;
  // [width, height, texture x, texture y, rotation, distance from the centre, light]
  const faces: [number, number, number, number, string, number, number][] = [
    [w, h, u + d, v + d, "", d / 2, 1],
    [w, h, u + 2 * d + w, v + d, "rotateY(180deg)", d / 2, 0.64],
    [d, h, u, v + d, "rotateY(-90deg)", w / 2, 0.84],
    [d, h, u + d + w, v + d, "rotateY(90deg)", w / 2, 0.74],
    [w, d, u + d, v, "rotateX(90deg)", h / 2, 1.1],
    [w, d, u + d + w, v, "rotateX(-90deg)", h / 2, 0.52],
  ];
  return (
    <div className="absolute left-1/2 top-0" style={{ transformStyle: "preserve-3d", transform: `translate3d(${p.x * k}px, ${p.y * k}px, 0) ${p.turn ?? ""}`, transformOrigin: `0 ${-6 * k}px` }}>
      {faces.map(([fw, fh, tx, ty, rot, dist, light], i) => {
        const style: CSSProperties = {
          position: "absolute",
          width: fw * k,
          height: fh * k,
          left: (-fw * k) / 2,
          top: (-fh * k) / 2,
          backgroundImage: `url("${src}")`,
          backgroundSize: `${64 * k}px ${64 * k}px`,
          backgroundPosition: `${-tx * k}px ${-ty * k}px`,
          imageRendering: "pixelated",
          backfaceVisibility: outer ? "visible" : "hidden",
          filter: light === 1 ? undefined : `brightness(${light})`,
          transform: `${rot} translateZ(${(dist + grow) * k}px)${outer ? ` scale(${1 + (2 * grow) / Math.min(fw, fh)})` : ""}`,
        };
        return <span key={i} style={style} />;
      })}
    </div>
  );
}

export function SkinFigure({ src, slim = false, height = 200, angle = -24, drag = false, pose = "stand", className, label }: { src: string; slim?: boolean; height?: number; angle?: number; drag?: boolean; pose?: Pose; className?: string; label?: string }) {
  const [yaw, setYaw] = useState(angle);
  const from = useRef<{ x: number; yaw: number } | null>(null);
  const k = height / 36; // 32 px tall, plus room for the tilt
  const handlers = drag
    ? {
        onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = { x: e.clientX, yaw };
        },
        onPointerMove: (e: PointerEvent<HTMLDivElement>) => from.current && setYaw(from.current.yaw + (e.clientX - from.current.x) * 0.7),
        onPointerUp: () => (from.current = null),
        onPointerCancel: () => (from.current = null),
      }
    : {};
  return (
    <div role="img" aria-label={label ?? "Minecraft skin"} className={cn("relative select-none", drag && "cursor-grab touch-none active:cursor-grabbing", className)} style={{ width: 20 * k, height, perspective: height * 4 }} {...handlers}>
      <div className="absolute inset-x-0" style={{ top: 2 * k, height: 32 * k, transformStyle: "preserve-3d", transform: `rotateX(-8deg) rotateY(${yaw}deg)` }}>
        {parts(slim, pose).map((p, i) => (
          <Box key={i} p={p} k={k} src={src} outer={false} />
        ))}
        {parts(slim, pose).map((p, i) => (
          <Box key={`o${i}`} p={p} k={k} src={src} outer />
        ))}
      </div>
    </div>
  );
}
