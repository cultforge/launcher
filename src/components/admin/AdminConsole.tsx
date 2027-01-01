/**
 * Staff admin console. Covers the page area (title bar and rail stay) while
 * open; the page underneath stays mounted, so closing returns exactly where
 * you were. Rendered only while `useAdmin.isAdmin === true`.
 *
 * Shell (adminkit): job-grouped sidebar with live counts, a top bar with
 * breadcrumbs, the Ctrl+K command bar, your staff role and the step-up
 * session state, and full-width pages.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Globe, KeyRound, Lock, ShieldCheck, ShieldUser, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { ADMIN_SECTION_LABEL, useAdmin, type AdminSection } from "@/stores/admin";
import type { KitTone } from "@/components/adminkit/bits";
import { ConsoleShell, RoleBadge, ScopeBadge, SearchButton, Sidebar, SidebarHead, SidebarStatus, Topbar, type Crumb } from "@/components/adminkit/shell";
import { CommandBar } from "./CommandBar";
import { ConfirmHost } from "./Confirm";
import { limitEnds, useChloe, useLimits, useServices, useUsers } from "./feeds";
import { toneOf, useCapability } from "./hooks";
import { ADMIN_NAV, GROUP_OF, NAV_ITEMS } from "./nav";
import { useTriage } from "./triage";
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
import { CultStoreSection } from "./sections/CultStore";
import { StorageSection } from "./sections/Storage";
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
    case "cultstore":
      return <CultStoreSection />;
    case "storage":
      return <StorageSection />;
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
    document.getElementById("admin-scroll")?.scrollTo({ top: 0 });
  }, [viewKey]);

  return (
    <motion.div
      role="region"
      aria-label="Admin console"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.14, ease: "easeOut" }}
      className="absolute inset-0 z-20"
    >
      <ConsoleShell scrollId="admin-scroll" sidebar={<StaffSidebar />} topbar={<StaffTopbar onPalette={() => setPalette(true)} />}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={viewKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }}>
            {entity ? entity.kind === "user" ? <UserPage id={entity.id} /> : <GuildPage id={entity.id} /> : <Section id={section} />}
          </motion.div>
        </AnimatePresence>
      </ConsoleShell>
      <CommandBar open={palette} onClose={() => setPalette(false)} />
      <ConfirmHost />
    </motion.div>
  );
}

/* ----------------------------------------------------------------- sidebar */

function StaffSidebar() {
  const section = useAdmin((s) => s.section);
  const entity = useAdmin((s) => s.entity);
  const setSection = useAdmin((s) => s.setSection);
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

  const badge = (id: AdminSection): { count?: number | string; tone?: KitTone } => {
    switch (id) {
      case "inbox":
        return { count: triage.items.length || undefined, tone: urgent ? "bad" : undefined };
      case "users":
        return { count: users.data ? (users.data.total ?? users.data.rows.length) : undefined };
      case "limits":
        return { count: activeLimits || undefined, tone: "warn" };
      case "chloe":
        return { count: chloe.data?.pending || undefined, tone: "warn" };
      case "health":
        return { count: degraded.length || undefined, tone: toneOf(aggregate) === "bad" ? "bad" : "warn" };
      default:
        return {};
    }
  };

  const tone: KitTone = !services.data ? "neutral" : (toneOf(aggregate) as KitTone);
  const statusLabel = !services.data ? (services.error ? "Status unknown" : "Checking services…") : tone === "ok" ? "All systems normal" : `${aggregate.charAt(0).toUpperCase()}${aggregate.slice(1)}`;

  return (
    <Sidebar
      label="Admin sections"
      head={<SidebarHead mark={<ShieldUser />} title="Staff console" sub="CultForge platform" />}
      status={<SidebarStatus tone={tone} label={statusLabel} sub={degraded.length ? degraded.map((d) => d.name).join(", ") : services.data ? `${services.data.list.length} services checked` : undefined} onClick={() => setSection("health")} />}
      groups={ADMIN_NAV.map((g) => ({ label: g.group, items: g.items.map((it) => ({ id: it.id, label: it.label, Icon: it.Icon, hint: it.hint, kbd: `g ${it.key}`, ...badge(it.id) })) }))}
      active={entity ? null : section}
      onSelect={setSection}
    />
  );
}

/* ----------------------------------------------------------------- top bar */

function StaffTopbar({ onPalette }: { onPalette: () => void }) {
  const section = useAdmin((s) => s.section);
  const entity = useAdmin((s) => s.entity);
  const canBack = useAdmin((s) => s.history.length > 0);
  const back = useAdmin((s) => s.back);
  const setSection = useAdmin((s) => s.setSection);
  const setOpen = useAdmin((s) => s.setOpen);
  const roles = useAdmin((s) => s.roles);
  const handle = useAdmin((s) => s.handle);

  const crumbs: Crumb[] = [{ label: GROUP_OF[section] }, { label: ADMIN_SECTION_LABEL[section], onClick: () => setSection(section) }];
  if (entity) crumbs.push({ label: entity.label ?? entity.id });

  return (
    <Topbar
      scope={
        <>
          <IconButton label="Back" kbd="Alt ←" size="sm" disabled={!canBack} onClick={() => back()} className="-ml-1 mr-1">
            <ArrowLeft className="size-4" />
          </IconButton>
          <ScopeBadge icon={<Globe />}>Platform</ScopeBadge>
        </>
      }
      crumbs={crumbs}
      search={<SearchButton label="Search people, guilds, invites…" kbd="Ctrl K" onClick={onPalette} />}
      right={
        <>
          <RoleBadge role={handle ? `@${handle}` : "Staff"} detail={roles[0]?.replace(/_/g, " ") ?? "platform admin"} tone="accent" title={roles.join(", ") || undefined} />
          <SessionStatus />
          <IconButton label="Close admin console" kbd="Ctrl Shift A" size="sm" onClick={() => setOpen(false)}>
            <X className="size-4" />
          </IconButton>
        </>
      }
    />
  );
}

/** Read-only vs write access, with the step-up time left. */
function SessionStatus() {
  const { state, left } = useCapability(5_000);
  const stepping = useAdmin((s) => s.stepping);
  const stepUp = useAdmin((s) => s.stepUp);
  const active = state === "active";
  const low = active && left !== null && left <= 2;
  return (
    <div className={cn("flex h-8 shrink-0 items-center gap-2 rounded-md border pl-2.5", active ? "border-ok/25 pr-2.5" : "border-line pr-1")}>
      {active ? <ShieldCheck className={cn("size-3.5", low ? "text-warn" : "text-ok")} /> : <Lock className="size-3.5 text-fg-3" />}
      <span className="text-[12px] font-medium text-fg">{active ? "Write access" : "Read-only"}</span>
      <span className={cn("whitespace-nowrap text-[11.5px] tabular", state === "relogin" ? "text-bad" : low ? "text-warn" : "text-fg-3")}>
        {active ? (left !== null ? `${left} min left` : "stepped up") : state === "expired" ? "step-up expired" : state === "relogin" ? "sign in again" : ""}
      </span>
      {!active && (
        <Button size="xs" variant="primary" icon={<KeyRound className="size-3" />} loading={stepping} disabled={state === "relogin"} onClick={() => void stepUp()}>
          Step up
        </Button>
      )}
    </div>
  );
}
