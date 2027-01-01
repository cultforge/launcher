import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { originFor, Portal, useFloating } from "./Float";
import { Kbd } from "./Tooltip";

function useEscape(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        ref.current();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);
}

export function Modal({
  open,
  onClose,
  children,
  className,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label: string;
}) {
  useEscape(open, onClose);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] grid place-items-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <div className="absolute inset-0 bg-black/75 backdrop-blur-[3px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal
            aria-label={label}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: "spring", bounce: 0.12, duration: 0.38 }}
            className={cn(
              "relative w-full max-w-lg overflow-hidden rounded-2xl border border-line-2 bg-ink-1 shadow-[0_40px_120px_-20px_rgb(0_0_0/0.95)]",
              className,
            )}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ModalHeader({ title, sub, onClose }: { title: ReactNode; sub?: ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
      <div>
        <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
        {sub && <p className="mt-1 text-[12.5px] text-fg-3">{sub}</p>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
        <X className="size-4" />
      </button>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  children,
  width = 400,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  label: string;
}) {
  useEscape(open, onClose);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="scrim"
            className="fixed inset-x-0 bottom-0 top-12 z-[55] bg-black/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            key="panel"
            role="dialog"
            aria-label={label}
            initial={{ x: width + 24, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: width + 24, opacity: 0.6 }}
            transition={{ type: "spring", bounce: 0.08, duration: 0.42 }}
            className="fixed bottom-2 right-2 top-14 z-[60] flex flex-col overflow-hidden rounded-2xl border border-line-2 bg-ink-1 shadow-[0_30px_100px_-10px_rgb(0_0_0/0.95)]"
            style={{ width }}
          >
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export type MenuItem =
  | { label: string; icon?: ReactNode; kbd?: string; danger?: boolean; disabled?: boolean; hint?: string; onSelect: () => void }
  | "sep";

/**
 * Dropdown menu. The list renders in a portal at fixed coordinates, so it is
 * never clipped by the card or cover it sits in, and flips upward near the
 * bottom of the window. Arrow keys move, Enter picks, Esc closes.
 */
export function Menu({
  trigger,
  items,
  align = "end",
  className,
  width = 220,
  defaultOpen = false,
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  className?: string;
  width?: number;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [focus, setFocus] = useState(-1);
  const anchor = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { style, side } = useFloating(open, anchor, list, { side: "bottom", align });
  const actionable = items.map((it, i) => (it !== "sep" && !it.disabled ? i : -1)).filter((i) => i >= 0);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!anchor.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocus((f) => {
          const at = actionable.indexOf(f);
          const next = e.key === "ArrowDown" ? actionable[(at + 1) % actionable.length] : actionable[(at - 1 + actionable.length) % actionable.length];
          return next ?? -1;
        });
      } else if (e.key === "Enter" && focus >= 0) {
        e.preventDefault();
        const it = items[focus];
        if (it !== "sep") {
          setOpen(false);
          it.onSelect();
        }
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, focus, items, actionable]);

  return (
    <div ref={anchor} className={cn("relative inline-flex", className)} data-open={open}>
      {trigger({
        open,
        toggle: () =>
          setOpen((o) => {
            setFocus(-1);
            return !o;
          }),
      })}
      <Portal>
        <AnimatePresence>
          {open && (
            <motion.div
              ref={list}
              role="menu"
              initial={{ opacity: 0, y: side === "top" ? 4 : -4, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: side === "top" ? 4 : -4, scale: 0.97 }}
              transition={{ duration: 0.12 }}
              className="z-[200] rounded-xl border border-line-2 bg-ink-2/95 p-1 shadow-[0_20px_60px_-10px_rgb(0_0_0/0.95)] glass"
              style={{ ...style, width, transformOrigin: originFor(side, align) }}
            >
              {items.map((it, i) =>
                it === "sep" ? (
                  <div key={`sep-${i}`} className="my-1 h-px bg-line" />
                ) : (
                  <button
                    key={it.label}
                    type="button"
                    role="menuitem"
                    disabled={it.disabled}
                    onMouseEnter={() => setFocus(i)}
                    onClick={() => {
                      setOpen(false);
                      it.onSelect();
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors disabled:opacity-40",
                      it.danger ? "text-bad hover:bg-bad/10" : "text-fg-2 hover:bg-white/[0.06] hover:text-fg",
                      focus === i && (it.danger ? "bg-bad/10" : "bg-white/[0.06] text-fg"),
                    )}
                  >
                    <span className="grid size-4 shrink-0 place-items-center opacity-90 [&>svg]:size-[15px]">{it.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{it.label}</span>
                      {it.hint && <span className="block truncate text-[11px] text-fg-3">{it.hint}</span>}
                    </span>
                    {it.kbd && <Kbd>{it.kbd}</Kbd>}
                  </button>
                ),
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </Portal>
    </div>
  );
}

/** Right-click (or Menu key / Shift+F10) anywhere on the children opens the menu at the pointer. */
export function ContextMenu({ items, width, className, children }: { items: MenuItem[]; width?: number; className?: string; children: ReactNode }) {
  const [at, setAt] = useState<{ x: number; y: number; n: number } | null>(null);
  const open = (e: ReactMouseEvent) => {
    // Text fields keep the system menu (paste, spelling).
    if (!items.length || (e.target as HTMLElement).closest("input, textarea, [role=menu]")) return;
    e.preventDefault();
    e.stopPropagation();
    setAt((prev) => ({ x: e.clientX, y: e.clientY, n: (prev?.n ?? 0) + 1 }));
  };
  return (
    <div className={className} onContextMenu={open}>
      {children}
      {at && (
        <Portal>
          <div className="fixed" style={{ left: at.x, top: at.y }}>
            <Menu key={at.n} defaultOpen align="start" width={width} items={items} trigger={() => null} />
          </div>
        </Portal>
      )}
    </div>
  );
}
