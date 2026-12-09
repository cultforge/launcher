import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownToLine, Bell, ChevronRight, Gamepad2, MemoryStick, Network, Radio, Users, Wifi, WifiOff } from "lucide-react";
import { DiscordMark } from "@/components/discord/DiscordWidget";
import { Ring } from "@/components/ui/Charts";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAccount } from "@/stores/account";
import { useDiscordWidget } from "@/stores/discord";
import { useJobs } from "@/stores/jobs";
import { go } from "@/stores/nav";
import { useSession } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { useSystemStats } from "@/stores/system";
import { useUi } from "@/stores/ui";
import { useHosting } from "@/stores/hostingTray";
import { useLobby, useLobbyCount } from "@/stores/lobby";

function Cell({ label, children, onClick, tone }: { label: string; children: ReactNode; onClick?: () => void; tone?: "ok" | "warn" | "bad" | "accent" | "info" }) {
  return (
    <Tooltip label={label} side="top">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          "flex h-7 items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium tabular text-fg-2 transition-colors hover:bg-white/[0.07] hover:text-fg",
          tone === "ok" && "text-ok",
          tone === "warn" && "text-warn",
          tone === "bad" && "text-bad",
          tone === "accent" && "text-accent",
          tone === "info" && "text-info",
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function DiscordCell({ source }: { source: string }) {
  const w = useDiscordWidget(source);
  if (w.status !== "ready") return null;
  return (
    <Cell label={`${w.data.name}: ${w.data.online} online on Discord`} onClick={() => go({ to: "home" })}>
      <DiscordMark className="size-3.5 text-[#8b94ff]" />
      {w.data.online}
    </Cell>
  );
}

/**
 * Always-on status tray, bottom right: connection, downloads, game, hosted
 * worlds, friends, Discord, memory and notifications at a glance. Each cell
 * opens the place that explains it. Collapses to a single dot.
 */
export function StatusTray() {
  const enabled = useUi((s) => s.prefs.tray);
  const connection = useUi((s) => s.connection);
  const auth = useAccount((s) => s.status);
  const openPanel = useUi((s) => s.openPanel);
  const jobs = useJobs((s) => s.jobs);
  const friends = useSocial((s) => s.friends.filter((f) => f.presence !== "offline").length);
  const unread = useSocial((s) => s.notices.reduce((a, n) => a + (n.read ? 0 : 1), 0));
  const discordSource = useUi((s) => s.prefs.discordSource);
  const session = useSession((s) => s.phase);
  const hosted = useHosting();
  const lanOn = useLobby((s) => s.enabled);
  const lan = useLobbyCount();
  const stats = useSystemStats();
  const now = useNow(30_000);
  const [open, setOpen] = useState(() => localStorage.getItem("cf-gen3-tray-open") !== "0");
  if (!enabled) return null;

  const active = jobs.filter((j) => j.state === "running" || j.state === "queued");
  const avg = active.length ? active.reduce((a, j) => a + j.progress, 0) / active.length : 0;
  const down = connection === "offline" || auth === "offline" || auth === "remote-down";
  const toggle = () => {
    setOpen((o) => {
      localStorage.setItem("cf-gen3-tray-open", o ? "0" : "1");
      return !o;
    });
  };
  const memUsed = stats ? 1 - stats.availableMemoryMb / Math.max(1, stats.totalMemoryMb) : 0;

  return (
    <div className="pointer-events-none fixed bottom-3 right-3 z-[60] flex justify-end">
      <motion.div layout transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} className="pointer-events-auto relative flex items-center gap-0.5 rounded-full border border-line-2 bg-ink-1/90 p-0.5 shadow-[0_12px_40px_-8px_rgb(0_0_0/0.9)] glass">
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="cells" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} className="flex items-center gap-0.5 overflow-hidden">
              {session !== "idle" && (
                <Cell label={session === "running" ? "Minecraft is running" : "Minecraft is starting"} tone="ok">
                  <Gamepad2 className="size-3.5" />
                  <span className="relative flex size-1.5">
                    <span className="absolute inset-0 animate-ping rounded-full bg-ok/70" />
                    <span className="relative size-1.5 rounded-full bg-ok" />
                  </span>
                </Cell>
              )}
              {active.length > 0 && (
                <Cell label={`${active.length} download${active.length > 1 ? "s" : ""} in progress`} tone="accent" onClick={() => openPanel("activity")}>
                  <Ring value={avg} size={15} stroke={2}>
                    <span />
                  </Ring>
                  {Math.round(avg * 100)}%
                </Cell>
              )}
              {active.length === 0 && jobs.some((j) => j.state === "failed") && (
                <Cell label="A download failed" tone="bad" onClick={() => openPanel("activity")}>
                  <ArrowDownToLine className="size-3.5" /> !
                </Cell>
              )}
              {hosted > 0 && (
                <Cell label={`${hosted} world${hosted > 1 ? "s" : ""} hosted from this PC`} tone="info" onClick={() => go({ to: "play" })}>
                  <Radio className="size-3.5" /> {hosted}
                </Cell>
              )}
              {lanOn && (
                <Cell label={`LAN lobby: ${lan} player${lan === 1 ? "" : "s"} nearby`} tone={lan ? "info" : undefined} onClick={() => go({ to: "servers", tab: "lobby" })}>
                  <Network className="size-3.5" /> {lan}
                </Cell>
              )}
              <Cell label={`${friends} friend${friends === 1 ? "" : "s"} online`} onClick={() => go({ to: "friends" })}>
                <Users className="size-3.5" /> {friends}
              </Cell>
              {discordSource && <DiscordCell source={discordSource} />}
              {stats && (
                <Cell label={`Memory: ${(stats.availableMemoryMb / 1024).toFixed(1)} GB free of ${(stats.totalMemoryMb / 1024).toFixed(0)} GB`} tone={memUsed > 0.9 ? "warn" : undefined} onClick={() => go({ to: "home" })}>
                  <MemoryStick className="size-3.5" /> {Math.round(memUsed * 100)}%
                </Cell>
              )}
              <Cell label="Notifications" tone={unread ? "accent" : undefined} onClick={() => openPanel("notifications")}>
                <Bell className="size-3.5" />
                {unread > 0 && unread}
              </Cell>
              <span className="mx-1 h-4 w-px bg-line-2" />
              <span className="px-1.5 text-[11.5px] tabular text-fg-3">{new Date(now).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
            </motion.div>
          )}
        </AnimatePresence>
        <Tooltip label={down ? "Offline: local play only" : auth === "connecting" ? "Connecting…" : "Connected"} side="top">
          <button type="button" aria-label={open ? "Collapse status tray" : "Expand status tray"} onClick={toggle} className="group flex h-7 items-center gap-1 rounded-full px-2 hover:bg-white/[0.07]">
            {down ? <WifiOff className="size-3.5 text-warn" /> : <Wifi className={cn("size-3.5", auth === "connecting" ? "animate-pulse text-fg-3" : "text-ok")} />}
            <ChevronRight className={cn("size-3 text-fg-4 transition-transform group-hover:text-fg-2", !open && "rotate-180")} />
          </button>
        </Tooltip>
      </motion.div>
    </div>
  );
}
