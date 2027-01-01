import { ArrowDownToLine, Bell, ChevronLeft, MessagesSquare, Minus, Search, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AdminCrumb, AdminToggle } from "@/components/admin/AdminToggle";
import { BrandMark, Wordmark } from "@/components/ui/Art";
import { IconButton } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { Avatar } from "@/components/ui/kit";
import { Tokens } from "@/components/ui/CultToken";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { isMac } from "@/lib/platform";
import { useAccount } from "@/stores/account";
import { useAdmin } from "@/stores/admin";
import { useApp } from "@/stores/app";
import { useCultStore } from "@/stores/cultstore";
import { useJobs } from "@/stores/jobs";
import { go, useNav, type Route } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const win = () => (isTauri ? getCurrentWindow() : null);

function crumbs(route: Route, buildName?: string): { label: string; to?: Route }[] {
  switch (route.to) {
    case "home":
      return [{ label: "Home" }];
    case "play":
      return [{ label: "Play" }];
    case "build":
      return [{ label: "Play", to: { to: "play" } }, { label: buildName ?? "Build" }];
    case "store":
      return [{ label: "Store" }];
    case "cultstore":
      return [{ label: "CultStore" }];
    case "studio":
      return [{ label: "Creator Studio" }];
    case "analytics":
      return [{ label: "Analytics" }];
    case "guilds":
      return route.channel ? [{ label: "Guilds", to: { to: "guilds" } }, { label: `#${route.channel}` }] : [{ label: "Guilds" }];
    case "servers":
      return [{ label: "Servers" }];
    case "friends":
      return [{ label: "Friends" }];
    case "settings":
      return [{ label: "Settings" }];
    case "space":
      return [{ label: "Settings", to: { to: "settings", section: "account" } }, { label: "Your space" }];
  }
}

function JobsButton() {
  const jobs = useJobs((s) => s.jobs);
  const panel = useUi((s) => s.panel);
  const toggle = useUi((s) => s.togglePanel);
  const active = jobs.filter((j) => j.state === "running" || j.state === "queued");
  const failed = jobs.some((j) => j.state === "failed");
  const avg = active.length ? active.reduce((a, j) => a + j.progress, 0) / active.length : 0;
  return (
    <Tooltip label={active.length ? `${active.length} in progress` : "Activity"} kbd="Ctrl J">
      <button
        type="button"
        aria-label="Activity"
        onClick={() => toggle("activity")}
        className={cn(
          "relative flex h-9 items-center gap-2 rounded-[10px] px-2 text-fg-2 transition-colors hover:bg-white/[0.06] hover:text-fg",
          panel === "activity" && "bg-white/[0.08] text-fg",
        )}
      >
        {active.length ? (
          <>
            <Ring value={avg} size={20} stroke={2.5}>
              <ArrowDownToLine className="size-2.5" />
            </Ring>
            <span className="text-[12px] font-medium tabular">{Math.round(avg * 100)}%</span>
          </>
        ) : (
          <ArrowDownToLine className="size-[17px]" />
        )}
        {failed && <span className="absolute right-1 top-1 size-2 rounded-full bg-bad ring-2 ring-void" />}
      </button>
    </Tooltip>
  );
}

/** Windows / Linux: caption buttons on the right. */
function WindowControls() {
  const btn = "grid h-12 w-[46px] place-items-center text-fg-3 transition-colors hover:bg-white/[0.07] hover:text-fg";
  return (
    <div className="ml-1 flex self-stretch">
      <button type="button" aria-label="Minimize" className={btn} onClick={() => void win()?.minimize()}>
        <Minus className="size-4" />
      </button>
      <button type="button" aria-label="Maximize" className={btn} onClick={() => void win()?.toggleMaximize()}>
        <Square className="size-3" />
      </button>
      <button type="button" aria-label="Close" className={cn(btn, "hover:bg-bad hover:text-white")} onClick={() => void win()?.close()}>
        <X className="size-4" />
      </button>
    </div>
  );
}

/** macOS: traffic lights on the left (the B3 header's dots). */
function TrafficLights() {
  const dot = "group/tl grid size-3 place-items-center rounded-full transition-[filter] hover:brightness-110";
  return (
    <div className="group flex items-center gap-2 pl-4 pr-3">
      <button type="button" aria-label="Close" className={cn(dot, "bg-[#ff5f56]")} onClick={() => void win()?.close()}>
        <X className="size-2 text-black/60 opacity-0 group-hover:opacity-100" strokeWidth={3} />
      </button>
      <button type="button" aria-label="Minimize" className={cn(dot, "bg-[#ffbd2e]")} onClick={() => void win()?.minimize()}>
        <Minus className="size-2 text-black/60 opacity-0 group-hover:opacity-100" strokeWidth={3} />
      </button>
      <button type="button" aria-label="Zoom" className={cn(dot, "bg-[#27c93f]")} onClick={() => void win()?.toggleMaximize()}>
        <Square className="size-1.5 text-black/60 opacity-0 group-hover:opacity-100" strokeWidth={3} />
      </button>
    </div>
  );
}

/**
 * Title bar, after the B3 header: the CultForge mark and wordmark in the
 * centre, navigation on the left, status and account on the right. Search
 * moved to the rail (and Ctrl K) to give the brand the middle.
 */
export function TitleBar() {
  const route = useNav((s) => s.route);
  const canBack = useNav((s) => s.stack.length > 0);
  const back = useNav((s) => s.back);
  const buildName = useApp((s) => (route.to === "build" ? s.builds.find((b) => b.id === route.id)?.name : undefined));
  const panel = useUi((s) => s.panel);
  const togglePanel = useUi((s) => s.togglePanel);
  const setPalette = useUi((s) => s.setPalette);
  const connection = useUi((s) => s.connection);
  const signedIn = useAccount((s) => s.status === "signed-in" || s.status === "preview");
  const unread = useSocial((s) => s.notices.reduce((a, n) => a + (n.read ? 0 : 1), 0));
  const dmUnread = useSocial((s) => s.threads.reduce((a, t) => a + t.unread, 0));
  const me = useSocial((s) => s.me);
  const tokens = useCultStore((s) => s.wallet?.balance);
  const parts = crumbs(route, buildName);
  const adminOpen = useAdmin((s) => s.isAdmin === true && s.open);

  return (
    <header data-tauri-drag-region className="relative z-30 flex h-12 shrink-0 items-center border-b border-line bg-ink-1/80 backdrop-blur-md">
      {/* macOS desktop keeps the native traffic lights (tauri.macos.conf.json overlays them); the preview draws its own. */}
      {isMac ? isTauri ? <div data-tauri-drag-region className="w-[84px] shrink-0" /> : <TrafficLights /> : <div data-tauri-drag-region className="w-3 shrink-0" />}
      <div className="flex items-center gap-1.5">
        <IconButton label="Back" kbd="Alt ←" size="sm" disabled={!canBack} onClick={back}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <nav data-tauri-drag-region className="flex items-center gap-1.5 text-[12.5px]" aria-label="Breadcrumb">
          {adminOpen ? <AdminCrumb /> : parts.map((p, i) => (
            <span key={p.label + i} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-fg-4">/</span>}
              {p.to ? (
                <button type="button" className="text-fg-3 hover:text-fg" onClick={() => go(p.to!)}>
                  {p.label}
                </button>
              ) : (
                <span className="max-w-[220px] truncate font-medium text-fg">{p.label}</span>
              )}
            </span>
          ))}
        </nav>
      </div>

      <div data-tauri-drag-region className="h-full flex-1" />

      <button
        type="button"
        onClick={() => go({ to: "home" })}
        className="group absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-xl px-3 py-1.5 transition-colors hover:bg-white/[0.04]"
        aria-label="CultForge home"
      >
        <BrandMark className="size-[22px] drop-shadow-[0_0_10px_rgb(155_92_255/0.55)] transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-110" />
        <Wordmark />
      </button>

      <div className="flex items-center gap-1">
        {connection === "offline" && <span className="mr-2 rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[11px] font-medium text-warn">Offline</span>}
        {tokens !== undefined && (
          <Tooltip label="CultTokens · open the CultStore">
            <button type="button" aria-label={`${tokens} CultTokens, open the CultStore`} onClick={() => go({ to: "cultstore" })} className="mr-1 flex h-7 items-center rounded-[8px] border border-line px-2 text-[12px] hover:border-line-2 hover:bg-white/[0.04]">
              <Tokens value={tokens} size={15} />
            </button>
          </Tooltip>
        )}
        <AdminToggle />
        <IconButton label="Search" kbd="Ctrl K" onClick={() => setPalette(true)}>
          <Search className="size-[17px]" />
        </IconButton>
        <JobsButton />
        <IconButton label="Notifications" badge={unread} active={panel === "notifications"} onClick={() => togglePanel("notifications")}>
          <Bell className="size-[17px]" />
        </IconButton>
        <IconButton label="Messages" kbd="Ctrl M" badge={dmUnread} active={panel === "messages"} onClick={() => togglePanel("messages")}>
          <MessagesSquare className="size-[17px]" />
        </IconButton>
        <Tooltip label={signedIn ? `${me.name} · your space` : "Sign in"}>
          <button
            type="button"
            aria-label={signedIn ? "Your space" : "Sign in"}
            className="ml-1 mr-2 rounded-full"
            onClick={() => (signedIn ? go({ to: "space" }) : useAccount.getState().showSignIn())}
          >
            <Avatar name={me.name} hue={me.hue} src={me.avatar} size={26} presence={connection === "online" ? "online" : "offline"} />
          </button>
        </Tooltip>
        {!isMac && <WindowControls />}
      </div>
    </header>
  );
}
