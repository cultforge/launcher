/**
 * Staff admin console. Covers the page area (title bar and rail stay) while
 * open; the page underneath stays mounted, so closing returns exactly where
 * you were. Rendered only while `useAdmin.isAdmin === true`.
 */
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Castle, FileChartColumn, Gauge, KeyRound, Megaphone, ScrollText, ShieldUser, Ticket, Timer, Users, Wrench, X } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Chip } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { ADMIN_SECTION_LABEL, useAdmin, type AdminSection } from "@/stores/admin";
import { CapabilityBadge, StepUpButton } from "./ui";
import { OverviewSection } from "./sections/Overview";
import { UsersSection } from "./sections/Users";
import { GuildsSection, InvitesSection } from "./sections/Guilds";
import { AuditSection } from "./sections/Audit";
import { CommsSection } from "./sections/Comms";
import { RateLimitsSection, ReportsSection } from "./sections/Ops";
import { AuthSection, ChloeSection, HotfixesSection } from "./sections/Platform";
import { SessionSection } from "./sections/Session";

type Icon = (p: { className?: string }) => ReactNode;

const ADMIN_NAV: { group: string; items: { id: AdminSection; label: string; Icon: Icon }[] }[] = [
  {
    group: "Operations",
    items: [
      { id: "overview", label: "Overview", Icon: Gauge },
      { id: "users", label: "Users", Icon: Users },
      { id: "audit", label: "Audit", Icon: ScrollText },
      { id: "comms", label: "Comms", Icon: Megaphone },
      { id: "rate-limits", label: "Rate limits", Icon: Timer },
      { id: "reports", label: "Reports", Icon: FileChartColumn },
    ],
  },
  {
    group: "Platform",
    items: [
      { id: "guilds", label: "Guilds", Icon: Castle },
      { id: "invites", label: "Invites", Icon: Ticket },
      { id: "auth", label: "Auth", Icon: KeyRound },
      { id: "chloe", label: "Chloe", Icon: Bot },
      { id: "hotfixes", label: "Hotfixes", Icon: Wrench },
    ],
  },
  { group: "You", items: [{ id: "session", label: "Session", Icon: ShieldUser }] },
];


function Section({ id }: { id: AdminSection }) {
  switch (id) {
    case "overview":
      return <OverviewSection />;
    case "users":
      return <UsersSection />;
    case "guilds":
      return <GuildsSection />;
    case "invites":
      return <InvitesSection />;
    case "audit":
      return <AuditSection />;
    case "comms":
      return <CommsSection />;
    case "rate-limits":
      return <RateLimitsSection />;
    case "reports":
      return <ReportsSection />;
    case "auth":
      return <AuthSection />;
    case "chloe":
      return <ChloeSection />;
    case "hotfixes":
      return <HotfixesSection />;
    case "session":
      return <SessionSection />;
  }
}

export function AdminConsole() {
  const isAdmin = useAdmin((s) => s.isAdmin);
  const open = useAdmin((s) => s.open);
  return <AnimatePresence>{isAdmin === true && open && <ConsoleBody key="admin-console" />}</AnimatePresence>;
}

function ConsoleBody() {
  const section = useAdmin((s) => s.section);
  const setSection = useAdmin((s) => s.setSection);
  const setOpen = useAdmin((s) => s.setOpen);
  const handle = useAdmin((s) => s.handle);
  const roles = useAdmin((s) => s.roles);
  const preview = useAdmin((s) => s.preview);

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
      <nav className="flex w-[216px] shrink-0 flex-col border-r border-line bg-ink-1/60 px-3 pb-4 pt-6" aria-label="Admin sections">
        <div className="mb-5 px-2">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-3">
            <ShieldUser className="size-3.5 text-accent" />
            Staff
          </div>
          <h1 className="mt-1.5 text-[22px] font-semibold tracking-[-0.02em] text-fg">Admin console</h1>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">
          {ADMIN_NAV.map((g) => (
            <div key={g.group}>
              <div className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-4">{g.group}</div>
              <div className="space-y-0.5">
                {g.items.map(({ id, label, Icon }) => {
                  const on = id === section;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-admin-section={id}
                      aria-current={on ? "page" : undefined}
                      onClick={() => setSection(id)}
                      className={cn("relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] transition-colors", on ? "text-fg" : "text-fg-3 hover:text-fg-2")}
                    >
                      {on && <motion.span layoutId="admin-nav-active" className="absolute inset-0 rounded-lg bg-white/[0.06]" transition={{ duration: 0.2, ease: "easeOut" }} />}
                      <Icon className={cn("relative size-4", on && "text-accent")} />
                      <span className="relative">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-line bg-ink-2 px-3 py-2.5">
          <div className="truncate text-[12.5px] font-medium text-fg">{handle ? `@${handle}` : "Staff"}</div>
          <div className="mt-0.5 truncate text-[11px] text-fg-3">{roles.length ? roles.join(" · ") : "platform admin"}</div>
        </div>
      </nav>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-6">
          <span className="text-[13px] font-medium text-fg-2">{ADMIN_SECTION_LABEL[section]}</span>
          {preview && (
            <Chip tone="info" className="h-5 text-[10.5px]">
              Preview · sample data
            </Chip>
          )}
          <div className="flex-1" />
          <CapabilityBadge />
          <StepUpButton />
          <IconButton label="Close admin console" kbd="Ctrl Shift A" size="sm" onClick={() => setOpen(false)}>
            <X className="size-4" />
          </IconButton>
        </header>
        <div id="admin-scroll" className="min-h-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={section}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="mx-auto max-w-[1180px] px-8 pt-6"
            >
              <Section id={section} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
