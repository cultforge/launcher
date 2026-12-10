/**
 * Title-bar pieces for staff: the shield toggle (and Ctrl+Shift+A) and the
 * "Admin" crumb while the console is open. Both render nothing unless the
 * current account passed `/admin/whoami` (see stores/admin.ts).
 */
import { ShieldUser } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useHotkey } from "@/lib/hooks";
import { ADMIN_SECTION_LABEL, useAdmin } from "@/stores/admin";

export function AdminToggle() {
  const isAdmin = useAdmin((s) => s.isAdmin === true);
  if (!isAdmin) return null;
  return <Toggle />;
}

/** Mounted only for verified admins, so the shortcut doesn't exist for anyone else. */
function Toggle() {
  const open = useAdmin((s) => s.open);
  const toggle = useAdmin((s) => s.toggle);
  useHotkey("mod+shift+a", () => toggle(), { allowInInput: true });
  return (
    <Tooltip label={open ? "Close admin console" : "Admin"} kbd="Ctrl Shift A">
      <button
        type="button"
        aria-label="Admin console"
        aria-pressed={open}
        onClick={toggle}
        className={cn(
          "relative grid size-9 place-items-center rounded-[10px] transition-colors",
          open ? "bg-accent/15 text-accent ring-1 ring-inset ring-accent/30" : "text-fg-2 hover:bg-white/[0.06] hover:text-fg",
        )}
      >
        <ShieldUser className="size-[17px]" />
      </button>
    </Tooltip>
  );
}

/** Replaces the breadcrumbs while the console is open. */
export function AdminCrumb({ className }: { className?: string }) {
  const section = useAdmin((s) => s.section);
  const entity = useAdmin((s) => s.entity);
  return (
    <span className={cn("flex items-center gap-1.5 text-[12.5px]", className)}>
      <span className="inline-flex h-5 items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
        <ShieldUser className="size-3" />
        Admin
      </span>
      <span className="text-fg-4">/</span>
      <span className={entity ? "text-fg-3" : "font-medium text-fg"}>{ADMIN_SECTION_LABEL[section]}</span>
      {entity && (
        <>
          <span className="text-fg-4">/</span>
          <span className="max-w-[220px] truncate font-medium text-fg">{entity.label ?? entity.id}</span>
        </>
      )}
    </span>
  );
}
