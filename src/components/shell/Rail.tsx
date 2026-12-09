import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Gamepad2, Server, Settings, Shield, ShoppingBag, Users } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useSession } from "@/stores/session";
import { areaOf, go, useNav, type Area } from "@/stores/nav";
import { useSocial } from "@/stores/social";

export const NAV: { area: Exclude<Area, "settings">; label: string; icon: ReactNode; kbd: string }[] = [
  { area: "play", label: "Play", icon: <Gamepad2 className="size-[19px]" />, kbd: "Ctrl 1" },
  { area: "store", label: "Store", icon: <ShoppingBag className="size-[19px]" />, kbd: "Ctrl 2" },
  { area: "guilds", label: "Guilds", icon: <Shield className="size-[19px]" />, kbd: "Ctrl 3" },
  { area: "servers", label: "Servers", icon: <Server className="size-[19px]" />, kbd: "Ctrl 4" },
  { area: "friends", label: "Friends", icon: <Users className="size-[19px]" />, kbd: "Ctrl 5" },
];

function RailItem({ area, label, icon, kbd, badge, live }: { area: Area; label: string; icon: ReactNode; kbd: string; badge?: number; live?: boolean }) {
  const active = useNav((s) => areaOf(s.route) === area);
  return (
    <Tooltip label={label} kbd={kbd} side="right">
      <button
        type="button"
        aria-label={label}
        aria-current={active ? "page" : undefined}
        onClick={() => go({ to: area } as never)}
        className={cn(
          "relative flex h-[52px] w-[52px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors",
          active ? "text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2",
        )}
      >
        {active && (
          <>
            <motion.span layoutId="rail-bg" className="absolute inset-0 rounded-2xl border border-line-2 bg-ink-3" transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />
            <motion.span layoutId="rail-bar" className="absolute -left-[13px] top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-accent" transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />
          </>
        )}
        <span className="relative">{icon}</span>
        <span className="relative text-[9.5px] font-semibold tracking-wide">{label}</span>
        {badge ? (
          <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9.5px] font-bold text-accent-ink ring-2 ring-void tabular">{badge}</span>
        ) : null}
        {live && <span className="absolute right-2 top-2 size-2 rounded-full bg-ok ring-2 ring-void animate-breathe" />}
      </button>
    </Tooltip>
  );
}

export function Rail() {
  const requests = useSocial((s) => s.requests.filter((r) => r.direction === "in").length);
  const playing = useSession((s) => s.phase === "running" || s.phase === "launching");
  return (
    <nav aria-label="Primary" className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 border-r border-line bg-void py-3">
      {NAV.map((n) => (
        <RailItem key={n.area} {...n} badge={n.area === "friends" ? requests : undefined} live={n.area === "play" && playing} />
      ))}
      <div className="flex-1" />
      <RailItem area="settings" label="Settings" icon={<Settings className="size-[19px]" />} kbd="Ctrl ," />
    </nav>
  );
}
