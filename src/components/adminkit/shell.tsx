/**
 * The admin app shell shared by the staff console and guild admin: a fixed
 * left sidebar with grouped sections and counts, a top bar (breadcrumbs,
 * scope, search, role and session state) and a full-width content column.
 * Detail drawers portal into the shell so they sit beside the content
 * instead of scrolling with it.
 */
import { createContext, useContext, useState, type ComponentType, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { DOT, TEXT, type KitTone } from "./bits";

const DrawerHost = createContext<HTMLElement | null>(null);
/** Where DetailDrawer renders (null outside a shell: it then floats over the window). */
export const useDrawerHost = () => useContext(DrawerHost);

export function ConsoleShell({ sidebar, topbar, children, className, scrollId }: { sidebar: ReactNode; topbar: ReactNode; children: ReactNode; className?: string; scrollId?: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <div className={cn("flex h-full min-h-0 bg-void", className)}>
      {sidebar}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {topbar}
        <DrawerHost.Provider value={host}>
          <div id={scrollId} className="relative min-h-0 flex-1 overflow-y-auto">
            {children}
          </div>
          <div ref={setHost} className="pointer-events-none absolute inset-x-0 bottom-0 top-12 z-30 overflow-hidden [&>*]:pointer-events-auto" />
        </DrawerHost.Provider>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ sidebar */

export interface SideItem<T extends string> {
  id: T;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  count?: number | string | null;
  /** Colours the count: something needs attention. */
  tone?: KitTone;
  hint?: string;
  /** Shown on hover instead of the count (e.g. "g p"). */
  kbd?: string;
}

export function Sidebar<T extends string>({
  head,
  groups,
  active,
  onSelect,
  status,
  footer,
  label,
}: {
  head: ReactNode;
  groups: { label: string; items: SideItem<T>[] }[];
  active: T | null;
  onSelect: (id: T) => void;
  status?: ReactNode;
  footer?: ReactNode;
  label: string;
}) {
  return (
    <nav aria-label={label} className="flex w-[232px] shrink-0 flex-col border-r border-line bg-ink-1">
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-3.5">{head}</div>
      {status && <div className="border-b border-line px-2 py-2">{status}</div>}
      {/* pb-16: the launcher's Chloe dock floats over the bottom-left corner. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-16">
        {groups.map((g) => (
          <div key={g.label} className="mt-3.5">
            <div className="mb-1 px-2 text-[11px] font-medium text-fg-4">{g.label}</div>
            <ul className="space-y-px">
              {g.items.map((it) => {
                const on = it.id === active;
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      title={it.hint}
                      data-section={it.id}
                      aria-current={on ? "page" : undefined}
                      onClick={() => onSelect(it.id)}
                      className={cn(
                        "group relative flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] transition-colors",
                        on ? "bg-white/[0.07] font-medium text-fg" : "text-fg-2 hover:bg-white/[0.035] hover:text-fg",
                      )}
                    >
                      {on && <span className="absolute inset-y-2 -left-2 w-[2px] rounded-r bg-accent" />}
                      <it.Icon className={cn("size-[15px] shrink-0", on ? "text-fg" : "text-fg-3 group-hover:text-fg-2")} />
                      <span className="min-w-0 flex-1 truncate">{it.label}</span>
                      {it.kbd && <span className="hidden font-mono text-[10px] text-fg-4 group-hover:inline">{it.kbd}</span>}
                      {it.count !== undefined && it.count !== null && it.count !== 0 && (
                        <span className={cn("font-mono text-[11px] tabular", it.kbd && "group-hover:hidden", it.tone && it.tone !== "neutral" ? TEXT[it.tone] : "text-fg-3")}>{it.count}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {footer && <div className="border-t border-line px-3 py-2.5">{footer}</div>}
    </nav>
  );
}

/** Sidebar header: product mark, title and scope line. */
export function SidebarHead({ mark, title, sub }: { mark: ReactNode; title: string; sub: ReactNode }) {
  return (
    <>
      <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-md border border-line-2 bg-ink-3 text-fg-2 [&>svg]:size-4">{mark}</span>
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[13px] font-semibold text-fg">{title}</div>
        <div className="truncate text-[11px] text-fg-3">{sub}</div>
      </div>
    </>
  );
}

/** One-line health/status row in the sidebar. */
export function SidebarStatus({ tone, label, sub, onClick }: { tone: KitTone; label: string; sub?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-white/[0.035]">
      <span className={cn("size-2 shrink-0 rounded-full", DOT[tone])} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-medium text-fg">{label}</span>
        {sub && <span className="block truncate text-[11px] text-fg-3">{sub}</span>}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------- top bar */

export interface Crumb {
  label: string;
  onClick?: () => void;
}

export function Topbar({ scope, crumbs, search, right }: { scope?: ReactNode; crumbs: Crumb[]; search?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-void px-4">
      <div className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
        {scope}
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <span key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
              {(i > 0 || scope) && <ChevronRight className="size-3 shrink-0 text-fg-4" />}
              {c.onClick && !last ? (
                <button type="button" onClick={c.onClick} className="truncate text-fg-3 hover:text-fg">
                  {c.label}
                </button>
              ) : (
                <span className={cn("truncate", last ? "font-medium text-fg" : "text-fg-3")}>{c.label}</span>
              )}
            </span>
          );
        })}
      </div>
      <div className="flex-1" />
      {search}
      {right}
    </header>
  );
}

/** Scope badge at the start of the breadcrumbs ("Platform", a guild tag). */
export function ScopeBadge({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-line-2 bg-ink-2 px-2 text-[12px] font-medium text-fg [&>svg]:size-3.5 [&>svg]:text-fg-3">
      {icon}
      {children}
    </span>
  );
}

/** Search trigger in the top bar (opens a palette or focuses a field). */
export function SearchButton({ label, kbd, onClick, width = 300 }: { label: string; kbd?: string; onClick: () => void; width?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ width }}
      className="flex h-8 max-w-[34vw] items-center gap-2 rounded-md border border-line bg-ink-1 px-2.5 text-left text-[12.5px] text-fg-3 transition-colors hover:border-line-2 hover:text-fg-2"
    >
      <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" strokeLinecap="round" />
      </svg>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {kbd && <kbd className="rounded border border-line px-1 font-mono text-[10px] text-fg-4">{kbd}</kbd>}
    </button>
  );
}

/** "Officer · 7 permissions" style badge: who you are here. */
export function RoleBadge({ role, detail, tone = "neutral", title }: { role: string; detail?: string; tone?: KitTone; title?: string }) {
  return (
    <span title={title} className="inline-flex h-8 shrink-0 items-center gap-2 rounded-md border border-line px-2.5 text-[12px]">
      <span className={cn("size-1.5 rounded-full", DOT[tone])} />
      <span className="font-medium text-fg">{role}</span>
      {detail && <span className="text-fg-3">{detail}</span>}
    </span>
  );
}

/* --------------------------------------------------------------------- pages */

/** Page title row: full width, ruled off from the content below. */
export function PageHeader({ title, desc, actions, meta, tabs, className }: { title: ReactNode; desc?: ReactNode; actions?: ReactNode; meta?: ReactNode; tabs?: ReactNode; className?: string }) {
  return (
    <div className={cn("border-b border-line px-6", tabs ? "pt-5" : "py-5", className)}>
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="truncate text-[18px] font-semibold tracking-[-0.01em] text-fg">{title}</h1>
            {meta}
          </div>
          {desc && <p className="mt-1 max-w-[760px] text-[12.5px] leading-relaxed text-fg-3">{desc}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {tabs && <div className="mt-3">{tabs}</div>}
    </div>
  );
}

export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("space-y-5 px-6 py-5 pb-16", className)}>{children}</div>;
}

/** Underline tabs that sit on a header's bottom rule. */
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: string; count?: number | null; hidden?: boolean }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn("-mb-px flex items-center gap-5", className)}>
      {tabs
        .filter((t) => !t.hidden)
        .map((t) => {
          const on = t.id === value;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(t.id)}
              className={cn("flex h-9 items-center gap-1.5 border-b-2 text-[12.5px] transition-colors", on ? "border-accent font-medium text-fg" : "border-transparent text-fg-3 hover:text-fg-2")}
            >
              {t.label}
              {t.count !== undefined && t.count !== null && <span className="font-mono text-[11px] text-fg-4 tabular">{t.count}</span>}
            </button>
          );
        })}
    </div>
  );
}

/** A bordered block with a header row: for tables and lists on overview pages. */
export function Panel({ title, meta, actions, children, className, bodyClassName, flush }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; /** Content touches the edges (tables). */ flush?: boolean }) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-line bg-ink-1", className)}>
      <header className="flex h-10 items-center gap-3 border-b border-line px-4">
        <h2 className="min-w-0 truncate text-[13px] font-semibold text-fg">{title}</h2>
        {meta && <span className="truncate text-[11.5px] text-fg-3 tabular">{meta}</span>}
        <div className="flex-1" />
        {actions}
      </header>
      <div className={cn(flush ? "" : "p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Text link for panel headers ("View all"). */
export function PanelLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="text-[12px] font-medium text-fg-3 hover:text-fg">
      {children}
    </button>
  );
}

export interface Stat {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: KitTone;
  onClick?: () => void;
}

/** A sober row of numbers for the top of an overview page. */
export function StatStrip({ items, className }: { items: Stat[]; className?: string }) {
  return (
    <div className={cn("grid divide-x divide-line overflow-hidden rounded-lg border border-line bg-ink-1", className)} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((s) => {
        const Tag = s.onClick ? "button" : "div";
        return (
          <Tag key={s.label} type={s.onClick ? "button" : undefined} onClick={s.onClick} className={cn("min-w-0 px-4 py-3 text-left", s.onClick && "transition-colors hover:bg-white/[0.025]")}>
            <div className="truncate text-[11.5px] text-fg-3">{s.label}</div>
            <div className={cn("mt-1 truncate text-[20px] font-semibold leading-none tracking-[-0.01em] tabular", s.tone && s.tone !== "neutral" ? TEXT[s.tone] : "text-fg")}>{s.value}</div>
            <div className="mt-1.5 truncate text-[11px] text-fg-3">{s.sub ?? " "}</div>
          </Tag>
        );
      })}
    </div>
  );
}

/** Inline callout (banners on a page: degraded service, banned account, read-only). */
export function Callout({ tone = "neutral", icon, title, children, action, className }: { tone?: KitTone; icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  const border: Record<KitTone, string> = {
    neutral: "border-line",
    accent: "border-accent/30",
    ok: "border-ok/25",
    warn: "border-warn/30",
    bad: "border-bad/30",
    info: "border-info/30",
  };
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border bg-ink-1 px-3.5 py-2.5", border[tone], className)}>
      {icon && <span className={cn("shrink-0 [&>svg]:size-4", TEXT[tone])}>{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium text-fg">{title}</div>
        {children && <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{children}</div>}
      </div>
      {action}
    </div>
  );
}
