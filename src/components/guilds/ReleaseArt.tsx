import { useState, type ReactNode } from "react";
import { Cover } from "@/components/ui/Art";
import type { GuildRelease } from "@/data/types";
import { cn } from "@/lib/cn";

type Art = Pick<GuildRelease, "id" | "name" | "hues" | "icon" | "banner">;

const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "GB";

/** A guild build's icon from the server; a hue tile with initials if it's missing or won't load. */
export function ReleaseIcon({ release, size = 36, className }: { release: Art; size?: number; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = !!release.icon && broken !== release.icon;
  const [a, b] = release.hues;
  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[26%] font-semibold text-white ring-1 ring-white/12", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.34),
        background: ok ? "var(--s-3)" : `radial-gradient(120% 120% at 15% 0%, hsl(${a} 85% 55%), hsl(${b} 70% 22%) 75%)`,
      }}
      aria-hidden
    >
      {ok ? <img src={release.icon} alt="" draggable={false} onError={() => setBroken(release.icon ?? null)} className="absolute inset-0 size-full object-cover" /> : initials(release.name)}
    </span>
  );
}

/**
 * The build's banner over its generated cover. If there's no banner, or it
 * fails to load, the generated cover alone shows, so nothing ever looks broken.
 */
export function ReleaseBanner({ release, className, children, dim = 0.55 }: { release: Art; className?: string; children?: ReactNode; dim?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = !!release.banner && broken !== release.banner;
  return (
    <Cover hues={release.hues} seed={release.id} className={className} mark={!ok} markClassName="h-[120%] right-[4%] opacity-70">
      {ok && <img src={release.banner} alt="" draggable={false} onError={() => setBroken(release.banner ?? null)} className="absolute inset-0 size-full object-cover" style={{ opacity: dim }} />}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
      <div className="relative h-full">{children}</div>
    </Cover>
  );
}
