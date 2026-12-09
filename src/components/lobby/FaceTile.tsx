/**
 * An 8x8 player face drawn crisp at any size: the pixels go onto an 8x8
 * canvas once, become a data URL (cached per face) and scale with
 * `image-rendering: pixelated`.
 */
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { facePixels } from "@/lib/face";

const cache = new Map<string, string>();

function faceUrl(face: string): string | null {
  const hit = cache.get(face);
  if (hit) return hit;
  const px = facePixels(face);
  if (!px || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  px.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i % 8, Math.floor(i / 8), 1, 1);
  });
  const url = canvas.toDataURL("image/png");
  if (cache.size > 200) cache.clear();
  cache.set(face, url);
  return url;
}

export function FaceTile({ face, size = 48, className, dim }: { face: string; size?: number; className?: string; /** Greyed out (hidden / unreachable). */ dim?: boolean }) {
  const url = useMemo(() => faceUrl(face), [face]);
  const radius = Math.max(3, Math.round(size * 0.12));
  return (
    <span
      className={cn("relative inline-block shrink-0 overflow-hidden bg-ink-3", className)}
      style={{ width: size, height: size, borderRadius: radius, boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.1)" }}
    >
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          className={cn("absolute inset-0 size-full transition-[filter,opacity] duration-300", dim && "opacity-50 grayscale")}
          style={{ imageRendering: "pixelated" }}
        />
      ) : (
        // No face sent: a plain silhouette in the same 8x8 grid.
        <svg viewBox="0 0 8 8" className="absolute inset-0 size-full text-fg-4" shapeRendering="crispEdges" aria-hidden>
          <rect x="0" y="0" width="8" height="2" fill="currentColor" opacity="0.7" />
          <rect x="1" y="4" width="2" height="1" fill="currentColor" />
          <rect x="5" y="4" width="2" height="1" fill="currentColor" />
          <rect x="3" y="6" width="2" height="1" fill="currentColor" opacity="0.7" />
        </svg>
      )}
    </span>
  );
}
