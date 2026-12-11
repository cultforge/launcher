/**
 * Detail views: a right-hand drawer docked in the shell (or floating when
 * used outside one), a detail-page header, and key–value property lists.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { CopyId } from "./bits";
import { useDrawerHost } from "./shell";

/**
 * Detail drawer. Inside a ConsoleShell it docks on the right of the content
 * column, under the top bar; anywhere else it floats over the window.
 */
export function DetailDrawer({
  open,
  onClose,
  label,
  header,
  tabs,
  footer,
  children,
  width = 460,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  header: ReactNode;
  tabs?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  const host = useDrawerHost();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog][aria-modal]")) {
        e.stopPropagation();
        close.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const panel = (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="detail"
          role="complementary"
          aria-label={label}
          initial={{ x: 24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 24, opacity: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className={cn(
            "flex flex-col border-l border-line-2 bg-ink-1 shadow-[-24px_0_60px_-20px_rgb(0_0_0/0.9)]",
            host ? "absolute inset-y-0 right-0" : "fixed bottom-0 right-0 top-12 z-[60]",
          )}
          style={{ width }}
        >
          <div className="flex items-start gap-3 border-b border-line px-5 pb-3.5 pt-4">
            <div className="min-w-0 flex-1">{header}</div>
            <button type="button" onClick={onClose} aria-label="Close details" className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-md text-fg-3 hover:bg-white/[0.06] hover:text-fg">
              <X className="size-4" />
            </button>
          </div>
          {tabs && <div className="border-b border-line px-5">{tabs}</div>}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {/* Bottom padding keeps the buttons clear of the launcher's status tray. */}
          {footer && <div className="flex items-center gap-2 border-t border-line px-5 pb-[60px] pt-3">{footer}</div>}
        </motion.aside>
      )}
    </AnimatePresence>
  );
  return host ? createPortal(panel, host) : panel;
}

/** Entity header for drawers and detail pages: lead visual, name, id, status, actions. */
export function EntityHeader({ lead, title, id, status, sub, actions, size = "md" }: { lead?: ReactNode; title: ReactNode; id?: string; status?: ReactNode; sub?: ReactNode; actions?: ReactNode; size?: "md" | "lg" }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      {lead}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className={cn("truncate font-semibold tracking-[-0.01em] text-fg", size === "lg" ? "text-[18px]" : "text-[15px]")}>{title}</h2>
          {status}
        </div>
        {(sub || id) && (
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 text-[12px] text-fg-3">
            {sub}
            {id && <CopyId id={id} />}
          </div>
        )}
        {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/** Key–value list: label column on the left, values on the right, ruled rows. */
export function PropertyList({ items, className, labelWidth = 140 }: { items: ([string, ReactNode] | false | null | undefined)[]; className?: string; labelWidth?: number }) {
  const rows = items.filter((x): x is [string, ReactNode] => !!x);
  return (
    <dl className={cn("divide-y divide-line text-[12.5px]", className)}>
      {rows.map(([k, v]) => (
        <div key={k} className="grid items-center gap-3 py-2" style={{ gridTemplateColumns: `${labelWidth}px minmax(0, 1fr)` }}>
          <dt className="truncate text-fg-3">{k}</dt>
          <dd className="min-w-0 truncate text-fg">{v === "" || v === null || v === undefined ? <span className="text-fg-4">—</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Small heading inside a drawer or panel. */
export function SubHeading({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2 mt-5 flex items-center justify-between gap-3 first:mt-0", className)}>
      <h3 className="text-[12.5px] font-semibold text-fg">{children}</h3>
      {right}
    </div>
  );
}
