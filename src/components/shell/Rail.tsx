import type { ReactNode } from "react";
import { motion } from "motion/react";
import { ChartLine, Gamepad2, Hammer, House, Moon, Server, Settings, Shield, ShoppingBag, Sun, Users } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { useAnalyst } from "@/stores/analytics";
import { useSession } from "@/stores/session";
import { areaOf, go, useNav, type Area } from "@/stores/nav";
import { CultToken } from "@/components/ui/CultToken";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

type Icon = (p: { className?: string; strokeWidth?: number }) => ReactNode;

const ITEMS: { area: Area; label: string; Icon: Icon; kbd: string }[] = [
  { area: "home", label: "Home", Icon: House, kbd: "Ctrl 1" },
  { area: "play", label: "Play", Icon: Gamepad2, kbd: "Ctrl 2" },
  { area: "store", label: "Store", Icon: ShoppingBag, kbd: "Ctrl 3" },
  { area: "cultstore", label: "CultStore", Icon: () => <CultToken size={20} />, kbd: "Ctrl 7" },
  { area: "studio", label: "Creator Studio", Icon: Hammer, kbd: "Ctrl 8" },
  { area: "analytics", label: "Analytics", Icon: ChartLine, kbd: "" },
  { area: "guilds", label: "Guilds", Icon: Shield, kbd: "Ctrl 4" },
  { area: "servers", label: "Servers", Icon: Server, kbd: "Ctrl 5" },
  { area: "friends", label: "Friends", Icon: Users, kbd: "Ctrl 6" },
  { area: "settings", label: "Settings", Icon: Settings, kbd: "Ctrl ," },
];

/** The areas (no Settings), for the command palette. */
export const NAV = ITEMS.filter((n): n is (typeof ITEMS)[number] & { area: Exclude<Area, "settings"> } => n.area !== "settings").map(({ area, label, Icon, kbd }) => ({
  area,
  label,
  kbd,
  icon: <Icon className="size-[19px]" />,
}));

const SPRING = { type: "spring", bounce: 0.22, duration: 0.5 } as const;

/** The accent tab that grows out of the window edge next to the active item. */
function Bump() {
  return (
    <motion.span layoutId="rail-bump" transition={SPRING} className="pointer-events-none absolute left-0 top-1/2 h-[88px] w-[60px] -translate-y-1/2" aria-hidden>
      {/* soft light spilling from the tab onto the rail */}
      <span className="absolute inset-0" style={{ background: "radial-gradient(55% 42% at 0% 50%, color-mix(in oklab, var(--a) 26%, transparent), transparent 75%)" }} />
      <svg viewBox="0 0 14 88" className="absolute left-0 top-0 h-full w-[14px] drop-shadow-[0_0_10px_var(--a)]">
        <path d="M0 0C0 24 13 28 13 44C13 60 0 64 0 88Z" fill="var(--a)" />
      </svg>
    </motion.span>
  );
}

function RailItem({ area, label, Icon, kbd, badge, live }: { area: Area; label: string; Icon: Icon; kbd: string; badge?: number; live?: boolean }) {
  const active = useNav((s) => areaOf(s.route) === area);
  return (
    <div className="relative flex h-12 w-full items-center justify-center">
      {active && <Bump />}
      <Tooltip label={label} kbd={kbd} side="right">
        <button
          type="button"
          aria-label={label}
          aria-current={active ? "page" : undefined}
          onClick={() => {
            // Leaving through the rail closes the admin console (also when the area is already current).
            useAdmin.getState().setOpen(false);
            go({ to: area } as never);
          }}
          className={cn(
            "group relative grid size-11 place-items-center rounded-full transition-colors duration-200",
            active ? "text-fg" : "text-fg-4 hover:bg-white/[0.05] hover:text-fg-2",
          )}
        >
          <motion.span animate={{ scale: active ? 1.08 : 1 }} transition={SPRING} className={cn(active && "drop-shadow-[0_0_8px_rgb(255_255_255/0.35)]")}>
            <Icon className="size-[20px]" strokeWidth={active ? 2.25 : 1.6} />
          </motion.span>
          {badge ? (
            <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9.5px] font-bold text-accent-ink ring-2 ring-void tabular">{badge}</span>
          ) : null}
          {live && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-ok ring-2 ring-void animate-breathe" />}
        </button>
      </Tooltip>
    </div>
  );
}

/** Vertical OLED/Dim switch: the knob carries the current surface's icon. */
function SurfaceSwitch() {
  const surface = useUi((s) => s.prefs.surface);
  const setPref = useUi((s) => s.setPref);
  const oled = surface === "oled";
  return (
    <Tooltip label={oled ? "OLED black · switch to Dim" : "Dim · switch to OLED black"} side="right">
      <button
        type="button"
        role="switch"
        aria-checked={oled}
        aria-label="OLED black"
        onClick={() => setPref("surface", oled ? "dim" : "oled")}
        className="relative flex h-[68px] w-9 flex-col items-center justify-between rounded-full border border-line bg-ink-1 p-1 transition-colors hover:border-line-2"
      >
        <span className="grid size-7 place-items-center text-fg-4">{oled && <Sun className="size-[15px]" />}</span>
        <span className="grid size-7 place-items-center text-fg-4">{!oled && <Moon className="size-[14px]" />}</span>
        <motion.span
          layout
          transition={SPRING}
          className={cn("absolute left-1 grid size-7 place-items-center rounded-full bg-fg text-void shadow-[0_4px_14px_rgb(0_0_0/0.6)]", oled ? "bottom-1" : "top-1")}
        >
          {oled ? <Moon className="size-[14px] fill-current" /> : <Sun className="size-[15px]" />}
        </motion.span>
      </button>
    </Tooltip>
  );
}

export function Rail() {
  const requests = useSocial((s) => s.requests.filter((r) => r.direction === "in").length);
  const playing = useSession((s) => s.phase === "running" || s.phase === "launching");
  const top = useUi((s) => s.prefs.railAlign === "top");
  const analyst = useAnalyst((s) => s.analyst);
  return (
    <nav aria-label="Primary" className="relative flex w-16 shrink-0 flex-col items-center border-r border-line bg-void pb-4">
      <div className={cn("flex w-full flex-1 flex-col items-center gap-2", top ? "justify-start pt-4" : "justify-center")}>
        {ITEMS.filter((n) => n.area !== "analytics" || analyst).map((n) => (
          <RailItem key={n.area} {...n} badge={n.area === "friends" ? requests : undefined} live={n.area === "play" && playing} />
        ))}
      </div>
      <SurfaceSwitch />
    </nav>
  );
}
