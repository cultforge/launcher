import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/cn";
import { Portal, useFloating } from "./Float";

export interface Suggestion {
  value: string;
  label?: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  group?: string;
}

/**
 * Text input with a suggestions list. The list is portalled and positioned
 * against the field, so it always sits on top of dialogs, labels and cards
 * (the browser's own autofill list is switched off: it drew behind the
 * frameless window's layers).
 */
export function Combobox({
  value,
  onChange,
  onPick,
  suggestions,
  placeholder,
  icon,
  autoFocus,
  className,
  inputClassName,
  emptyHint,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick?: (s: Suggestion) => void;
  suggestions: Suggestion[];
  placeholder?: string;
  icon?: ReactNode;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
  emptyHint?: ReactNode;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLLabelElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const q = value.trim().toLowerCase();
  const shown = suggestions.filter((s) => !q || s.value.toLowerCase().includes(q) || String(s.label ?? "").toLowerCase().includes(q)).slice(0, 8);
  const visible = open && (shown.length > 0 || !!emptyHint);
  const { style } = useFloating(visible, wrap, list, { side: "bottom", align: "start", matchWidth: true });

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (s: Suggestion) => {
    onChange(s.value);
    onPick?.(s);
    setOpen(false);
  };

  return (
    <>
      <label
        ref={wrap}
        className={cn(
          "flex h-9 items-center gap-2 rounded-[10px] border border-line bg-ink-2 px-3 transition-colors focus-within:border-accent/60 focus-within:bg-ink-1",
          className,
        )}
      >
        {icon && <span className="shrink-0 text-fg-3">{icon}</span>}
        <input
          value={value}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          aria-label={ariaLabel}
          aria-expanded={visible}
          role="combobox"
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!visible) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(shown.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && shown[active] && shown[active].value !== value) {
              e.preventDefault();
              pick(shown[active]);
            } else if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          className={cn("min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-4", inputClassName)}
        />
      </label>
      <Portal>
        <AnimatePresence>
          {visible && (
            <motion.div
              ref={list}
              role="listbox"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12 }}
              style={style}
              className="z-[200] max-h-72 overflow-y-auto rounded-xl border border-line-2 bg-ink-2/95 p-1 shadow-[0_20px_60px_-10px_rgb(0_0_0/0.95)] backdrop-blur-xl"
            >
              {shown.map((s, i) => (
                <div key={s.value}>
                  {s.group && s.group !== shown[i - 1]?.group && <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">{s.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(s)}
                    className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px]", i === active ? "bg-white/[0.07] text-fg" : "text-fg-2")}
                  >
                    {s.icon && <span className="shrink-0 text-fg-3 [&>svg]:size-3.5">{s.icon}</span>}
                    <span className="min-w-0 flex-1 truncate">{s.label ?? s.value}</span>
                    {s.hint && <span className="shrink-0 text-[11px] text-fg-4">{s.hint}</span>}
                  </button>
                </div>
              ))}
              {!shown.length && emptyHint && <div className="px-2.5 py-2 text-[12px] text-fg-3">{emptyHint}</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </Portal>
    </>
  );
}
