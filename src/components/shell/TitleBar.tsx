import { ArrowDownToLine, Bell, ChevronLeft, MessagesSquare, Minus, Search, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Logo } from "@/components/ui/Art";
import { IconButton } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { Avatar } from "@/components/ui/kit";
import { Kbd, Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useApp } from "@/stores/app";
import { useJobs } from "@/stores/jobs";
import { go, useNav, type Route } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";
import { useAccount } from "@/stores/account";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const win = () => (isTauri ? getCurrentWindow() : null);

function crumbs(route: Route, buildName?: string): string[] {
  switch (route.to) {
    case "play":
      return ["Play"];
    case "build":
      return ["Play", buildName ?? "Build"];
    case "store":
      return ["Store"];
    case "guilds":
      return ["Guilds"];
    case "servers":
      return ["Servers"];
    case "friends":
      return ["Friends"];
    case "settings":
      return ["Settings"];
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

export function TitleBar() {
  const route = useNav((s) => s.route);
  const canBack = useNav((s) => s.stack.length > 0);
  const back = useNav((s) => s.back);
  const buildName = useApp((s) => (route.to === "build" ? s.builds.find((b) => b.id === route.id)?.name : undefined));
  const setPalette = useUi((s) => s.setPalette);
  const panel = useUi((s) => s.panel);
  const togglePanel = useUi((s) => s.togglePanel);
  const connection = useUi((s) => s.connection);
  const signedIn = useAccount((s) => s.status === "signed-in" || s.status === "preview");
  const unread = useSocial((s) => s.notices.reduce((a, n) => a + (n.read ? 0 : 1), 0));
  const dmUnread = useSocial((s) => s.threads.reduce((a, t) => a + t.unread, 0));
  const me = useSocial((s) => s.me);
  const parts = crumbs(route, buildName);

  return (
    <header data-tauri-drag-region className="relative z-30 flex h-12 shrink-0 items-center border-b border-line bg-void">
      <div data-tauri-drag-region className="mr-3 flex w-16 shrink-0 items-center justify-center">
        <Logo className="size-[22px]" />
      </div>
      <div className="flex items-center gap-1.5">
        <IconButton label="Back" kbd="Alt ←" size="sm" disabled={!canBack} onClick={back}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <nav data-tauri-drag-region className="flex items-center gap-1.5 text-[12.5px]" aria-label="Breadcrumb">
          {parts.map((p, i) => (
            <span key={p + i} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-fg-4">/</span>}
              {i < parts.length - 1 ? (
                <button type="button" className="text-fg-3 hover:text-fg" onClick={() => go({ to: "play" })}>
                  {p}
                </button>
              ) : (
                <span className="font-medium text-fg">{p}</span>
              )}
            </span>
          ))}
        </nav>
      </div>

      <div data-tauri-drag-region className="h-full flex-1" />

      <button
        type="button"
        onClick={() => setPalette(true)}
        className="absolute left-1/2 top-1/2 flex h-8 w-[min(420px,34vw)] -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-[10px] border border-line bg-ink-2 px-3 text-[12.5px] text-fg-3 transition-colors hover:border-line-2 hover:text-fg-2"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left">Search builds, mods, friends, actions…</span>
        <Kbd>Ctrl K</Kbd>
      </button>

      <div className="flex items-center gap-1">
        {connection === "offline" && <span className="mr-2 rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[11px] font-medium text-warn">Offline</span>}
        <JobsButton />
        <IconButton label="Notifications" badge={unread} active={panel === "notifications"} onClick={() => togglePanel("notifications")}>
          <Bell className="size-[17px]" />
        </IconButton>
        <IconButton label="Messages" kbd="Ctrl M" badge={dmUnread} active={panel === "messages"} onClick={() => togglePanel("messages")}>
          <MessagesSquare className="size-[17px]" />
        </IconButton>
        <Tooltip label={signedIn ? `${me.name} · @${me.handle}` : "Sign in"}>
          <button
            type="button"
            aria-label={signedIn ? "Account" : "Sign in"}
            className="ml-1 rounded-full"
            onClick={() => (signedIn ? go({ to: "settings", section: "account" }) : useAccount.getState().showSignIn())}
          >
            <Avatar name={me.name} hue={me.hue} src={me.avatar} size={26} presence={connection === "online" ? "online" : "offline"} />
          </button>
        </Tooltip>
        <WindowControls />
      </div>
    </header>
  );
}
