/**
 * Staff admin console. Covers the page area (title bar and rail stay) while
 * open; the page underneath stays mounted, so closing returns exactly where
 * you were. Rendered only while `useAdmin.isAdmin === true`.
 *
 * Shell: job-grouped sidebar with live counts, a top bar with the console's
 * own back stack, Ctrl+K command bar and the always-visible access state.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ChevronRight, Search, ShieldUser, X } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Avatar, Chip } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import { hueFor } from "@/backend/sidecar";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { ADMIN_SECTION_LABEL, useAdmin, type AdminSection } from "@/stores/admin";
import { CommandBar } from "./CommandBar";
import { ConfirmHost } from "./Confirm";
import { limitEnds, useChloe, useLimits, useServices, useUsers } from "./feeds";
import { toneOf } from "./hooks";
import { ADMIN_NAV, GROUP_OF, NAV_ITEMS } from "./nav";
import { useTriage } from "./triage";
import { CapabilityPill } from "./ui";
import { HomeSection } from "./sections/Home";
import { HealthSection } from "./sections/Health";
import { ActivitySection } from "./sections/Activity";
import { TriageSection } from "./sections/Triage";
import { PeopleSection } from "./sections/People";
import { UserPage } from "./sections/UserPage";
import { GuildsSection, InvitesSection } from "./sections/Guilds";
import { GuildPage } from "./sections/GuildPage";
import { ThrottlesSection } from "./sections/Throttles";
import { BroadcastsSection } from "./sections/Broadcasts";
import { AuthSection, ChloeSection, HotfixesSection, ReportsSection } from "./sections/Platform";
import { AccessSection } from "./sections/Access";

function Section({ id }: { id: AdminSection }) {
  switch (id) {
    case "home":
      return <HomeSection />;
    case "health":
      return <HealthSection />;
    case "audit":
      return <ActivitySection />;
    case "inbox":
      return <TriageSection />;
    case "users":
      return <PeopleSection />;
    case "limits":
      return <ThrottlesSection />;
    case "guilds":
      return <GuildsSection />;
    case "invites":
      return <InvitesSection />;
    case "comms":
      return <BroadcastsSection />;
    case "auth":
      return <AuthSection />;
    case "chloe":
      return <ChloeSection />;
    case "hotfixes":
      return <HotfixesSection />;
    case "reports":
      return <ReportsSection />;
    case "session":
      return <AccessSection />;
  }
}

export function AdminConsole() {
  const isAdmin = useAdmin((s) => s.isAdmin);
  const open = useAdmin((s) => s.open);
  return <AnimatePresence>{isAdmin === true && open && <ConsoleBody key="admin-console" />}</AnimatePresence>;
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

function ConsoleBody() {
  const section = useAdmin((s) => s.section);
  const entity = useAdmin((s) => s.entity);
  const [palette, setPalette] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const viewKey = entity ? `${entity.kind}:${entity.id}` : section;

  // Console keys win over the app's own while it's open: Ctrl+K opens the
  // admin command bar, Alt+← walks the console's back stack, "g" + letter jumps.
  useEffect(() => {
    let chord = 0;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopPropagation();
        setPalette((p) => !p);
        return;
      }
      if (e.altKey && e.key === "ArrowLeft" && useAdmin.getState().history.length) {
        e.preventDefault();
        e.stopPropagation();
        useAdmin.getState().back();
        return;
      }
      if (mod || e.altKey || typing(e.target) || document.querySelector("[role=dialog][aria-modal]")) return;
      if (chord && Date.now() - chord < 1200) {
        chord = 0;
        const hit = NAV_ITEMS.find((n) => n.key === e.key.toLowerCase());
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          useAdmin.getState().setSection(hit.id);
        }
        return;
      }
      if (e.key === "g") chord = Date.now();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
  }, [viewKey]);

  return (
    <motion.div
      role="region"
      aria-label="Admin console"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className="absolute inset-0 z-20 flex bg-void"
    >
      <Sidebar />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <TopBar onPalette={() => setPalette(true)} />
        <div ref={scroll} id="admin-scroll" className="min-h-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={viewKey}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="mx-auto max-w-[1560px] px-8 pb-24 pt-6"
            >
              {entity ? entity.kind === "user" ? <UserPage id={entity.id} /> : <GuildPage id={entity.id} /> : <Section id={section} />}
            </motion.div>
          </AnimatePresence>
        </div>
        <CommandBar open={palette} onClose={() => setPalette(false)} />
      </div>
      <ConfirmHost />
    </motion.div>
  );
}

/* ----------------------------------------------------------------- sidebar */

function Sidebar() {
  const section = useAdmin((s) => s.section);
  const entity = useAdmin((s) => s.entity);
  const setSection = useAdmin((s) => s.setSection);
  const handle = useAdmin((s) => s.handle);
  const roles = useAdmin((s) => s.roles);
  const preview = useAdmin((s) => s.preview);
  const now = useNow(60_000);
  const services = useServices();
  const triage = useTriage(now);
  const users = useUsers();
  const limits = useLimits();
  const chloe = useChloe();

  const aggregate = services.data?.aggregate ?? "";
  const degraded = (services.data?.list ?? []).filter((s) => toneOf(s.status) !== "ok");
  const urgent = triage.items.filter((i) => i.severity !== "low").length;
  const activeLimits = (limits.data ?? []).filter((r) => {
    const end = limitEnds(r);
    return end === null || end > now;
  }).length;

  const badge = (id: AdminSection): { n: number | string; tone?: "bad" | "warn" } | null => {
    switch (id) {
      case "inbox":
        return triage.items.length ? { n: triage.items.length, tone: urgent ? "bad" : undefined } : null;
      case "users":
        return users.data ? { n: users.data.total ?? users.data.rows.length } : null;
      case "limits":
        return activeLimits ? { n: activeLimits, tone: "warn" } : null;
      case "chloe":
        return chloe.data?.pending ? { n: chloe.data.pending } : null;
      case "health":
        return degraded.length ? { n: degraded.length, tone: toneOf(aggregate) === "bad" ? "bad" : "warn" } : null;
      default:
        return null;
    }
  };

  const statusTone = !services.data ? "neutral" : toneOf(aggregate);
  const name = handle ? `@${handle}` : "Staff";

  return (
    <nav className="flex w-[240px] shrink-0 flex-col border-r border-line bg-ink-1/40" aria-label="Admin sections">
      <div className="px-4 pb-3 pt-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[10px] border border-accent/30 bg-accent/10 text-accent">
            <ShieldUser className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold tracking-[-0.01em] text-fg">Staff console</div>
            <div className="text-[11px] text-fg-3">CultForge operations</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSection("health")}
          className={cn(
            "mt-4 flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors hover:border-line-2",
            statusTone === "ok" ? "border-ok/20 bg-ok/[0.04]" : statusTone === "warn" ? "border-warn/25 bg-warn/[0.05]" : statusTone === "bad" ? "border-bad/25 bg-bad/[0.05]" : "border-line bg-ink-2",
          )}
        >
          <span className="relative flex size-2">
            {statusTone !== "neutral" && statusTone !== "ok" && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-50", statusTone === "bad" ? "bg-bad" : "bg-warn")} />}
            <span className={cn("relative size-2 rounded-full", statusTone === "ok" ? "bg-ok" : statusTone === "warn" ? "bg-warn" : statusTone === "bad" ? "bg-bad" : "bg-fg-4")} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-medium text-fg">
              {!services.data ? (services.error ? "Status unknown" : "Checking services…") : statusTone === "ok" ? "All systems normal" : `${aggregate.charAt(0).toUpperCase()}${aggregate.slice(1)}`}
            </span>
            <span className="block truncate text-[10.5px] text-fg-3">
              {degraded.length ? degraded.map((d) => d.name).join(", ") : services.data ? `${services.data.list.length} services checked` : " "}
            </span>
          </span>
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-3 pt-2">
        {ADMIN_NAV.map((g) => (
          <div key={g.group}>
            <div className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-fg-4">{g.group}</div>
            <div className="space-y-px">
              {g.items.map(({ id, label, Icon, key }) => {
                const on = id === section;
                const b = badge(id);
                return (
                  <button
                    key={id}
                    type="button"
                    data-admin-section={id}
                    aria-current={on && !entity ? "page" : undefined}
                    onClick={() => setSection(id)}
                    className={cn("group relative flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors", on ? "bg-white/[0.06] text-fg" : "text-fg-3 hover:bg-white/[0.03] hover:text-fg-2")}
                  >
                    {on && <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-accent" />}
                    <Icon className={cn("size-[15px] shrink-0", on && "text-accent")} />
                    <span className="min-w-0 flex-1 truncate text-left">{label}</span>
                    <span className="hidden font-mono text-[10px] text-fg-4 group-hover:inline">g {key}</span>
                    {b && (
                      <span
                        className={cn(
                          "min-w-[20px] rounded-md px-1.5 text-center text-[10.5px] font-semibold tabular group-hover:hidden",
                          b.tone === "bad" ? "bg-bad/15 text-bad" : b.tone === "warn" ? "bg-warn/15 text-warn" : "text-fg-4",
                        )}
                      >
                        {b.n}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-line px-3 py-3">
        <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-1">
          <Avatar name={handle ?? "S"} hue={hueFor(handle ?? "staff")} size={30} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium text-fg">{name}</div>
            <div className="truncate text-[10.5px] text-fg-3">{roles.length ? roles.join(" · ") : "platform admin"}</div>
          </div>
          {preview && (
            <Chip tone="info" className="h-5 px-1.5 text-[10px]">
              Sample
            </Chip>
          )}
        </div>
      </div>
    </nav>
  );
}

/* ----------------------------------------------------------------- top bar */

function TopBar({ onPalette }: { onPalette: () => void }) {
  const section = useAdmin((s) => s.section);
  const entity = useAdmin((s) => s.entity);
  const canBack = useAdmin((s) => s.history.length > 0);
  const back = useAdmin((s) => s.back);
  const setSection = useAdmin((s) => s.setSection);
  const setOpen = useAdmin((s) => s.setOpen);
  const preview = useAdmin((s) => s.preview);

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-5">
      <IconButton label="Back" kbd="Alt ←" size="sm" disabled={!canBack} onClick={() => back()}>
        <ArrowLeft className="size-4" />
      </IconButton>
      <div className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
        <span className="text-fg-4">{GROUP_OF[section]}</span>
        <ChevronRight className="size-3 text-fg-4" />
        {entity ? (
          <>
            <button type="button" onClick={() => setSection(section)} className="text-fg-3 hover:text-fg">
              {ADMIN_SECTION_LABEL[section]}
            </button>
            <ChevronRight className="size-3 text-fg-4" />
            <span className="truncate font-medium text-fg">{entity.label ?? entity.id}</span>
          </>
        ) : (
          <span className="font-medium text-fg">{ADMIN_SECTION_LABEL[section]}</span>
        )}
        {preview && (
          <Chip tone="info" className="ml-2 h-5 px-1.5 text-[10.5px]">
            Preview · sample data
          </Chip>
        )}
      </div>
      <div className="flex-1" />
      <button
        type="button"
        onClick={onPalette}
        className="flex h-9 w-[min(380px,30vw)] items-center gap-2.5 rounded-xl border border-line bg-ink-2 px-3 text-left text-[12.5px] text-fg-3 transition-colors hover:border-line-2 hover:text-fg-2"
      >
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate">Jump to person, guild, invite or action</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <CapabilityPill />
      <IconButton label="Close admin console" kbd="Ctrl Shift A" size="sm" onClick={() => setOpen(false)}>
        <X className="size-4" />
      </IconButton>
    </header>
  );
}
