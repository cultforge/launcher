import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { Portal, useFloating, type Side } from "./Float";

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Shortcut label for this platform: "Ctrl K" reads "⌘ K" on macOS. */
export function keyLabel(k: string): string {
  if (!IS_MAC) return k;
  return k.replace(/\bCtrl\b/g, "⌘").replace(/\bAlt\b/g, "⌥").replace(/\bShift\b/g, "⇧");
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line-2 bg-ink-3 px-1.5 font-mono text-[10.5px] font-medium text-fg-3",
        className,
      )}
    >
      {typeof children === "string" ? keyLabel(children) : children}
    </kbd>
  );
}

/**
 * Hover/focus label. Rendered in a portal so cards with `overflow: hidden`
 * and the window edge never cut it off.
 */
export function Tooltip({
  label,
  kbd,
  side = "bottom",
  children,
  className,
}: {
  label: ReactNode;
  kbd?: string;
  side?: Side;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const { style } = useFloating(open, anchor, tip, { side, align: "center", offset: side === "right" ? 10 : 8 });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), 320);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };
  return (
    <span ref={anchor} className={cn("relative inline-flex", className)} onPointerEnter={show} onPointerLeave={hide} onPointerDown={hide} onFocus={show} onBlur={hide}>
      {children}
      <Portal>
        <AnimatePresence>
          {open && (
            <motion.span
              ref={tip}
              role="tooltip"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.12 }}
              style={style}
              className="pointer-events-none z-[210] flex items-center gap-2 whitespace-nowrap rounded-lg border border-line-2 bg-ink-3 px-2 py-1 text-[11.5px] font-medium text-fg shadow-2xl"
            >
              {label}
              {kbd && <Kbd>{kbd}</Kbd>}
            </motion.span>
          )}
        </AnimatePresence>
      </Portal>
    </span>
  );
}
