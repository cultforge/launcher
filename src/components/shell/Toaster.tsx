import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSession } from "@/stores/session";
import { useUi, type Toast } from "@/stores/ui";

const ICON: Record<NonNullable<Toast["tone"]>, ReactNode> = {
  default: <Info className="size-4 text-fg-2" />,
  ok: <CircleCheck className="size-4 text-ok" />,
  warn: <TriangleExclamationPoint className="size-4 text-warn" />,
  bad: <CircleExclamationPoint className="size-4 text-bad" />,
};

function ToastIcon({ toast }: { toast: Toast }) {
  const [broken, setBroken] = useState(false);
  if (toast.image && !broken) {
    return (
      <span className="relative mt-px size-8 shrink-0 overflow-hidden rounded-lg bg-ink-3 ring-1 ring-white/10">
        <img src={toast.image} alt="" draggable={false} onError={() => setBroken(true)} className="size-full object-cover" />
        <span className="absolute -bottom-px -right-px grid size-3.5 place-items-center rounded-full bg-ink-2 [&_svg]:size-3">{ICON[toast.tone ?? "default"]}</span>
      </span>
    );
  }
  return <span className="mt-px">{ICON[toast.tone ?? "default"]}</span>;
}

function ToastButton({ toast, act, primary, onDone }: { toast: Toast; act?: Toast["action"]; primary?: boolean; onDone: (id: string) => void }) {
  if (!act) return null;
  return (
    <button
      type="button"
      onClick={() => {
        act.run();
        onDone(toast.id);
      }}
      className={cn("shrink-0 rounded-lg px-2 py-1 text-[12px]", primary ? "font-semibold text-accent hover:bg-accent/10" : "font-medium text-fg-3 hover:bg-white/[0.06] hover:text-fg-2")}
    >
      {act.label}
    </button>
  );
}

export function Toaster() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  // Sit above the session dock while a game is launching or running, so Hold to stop stays reachable.
  const docked = useSession((s) => s.phase !== "idle");
  const tray = useUi((s) => s.prefs.tray);
  return (
    <div
      className={cn("pointer-events-none fixed right-5 z-[90] flex w-[360px] flex-col items-end gap-2 transition-[bottom] duration-300", docked ? "bottom-[104px]" : tray ? "bottom-14" : "bottom-5")}
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, transition: { duration: 0.15 } }}
            transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
            className={cn(
              "pointer-events-auto flex w-full items-start gap-3 rounded-xl border bg-ink-2 py-3 pl-3.5 pr-2 shadow-[0_20px_60px_-10px_rgb(0_0_0/0.95)]",
              t.tone === "bad" ? "border-bad/30" : "border-line-2",
            )}
          >
            <ToastIcon toast={t} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-fg">{t.title}</div>
              {t.body && <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{t.body}</div>}
              {/* Two choices sit under the text; a single action stays on the right. */}
              {t.secondary && (
                <div className="-ml-2 mt-1.5 flex items-center gap-1">
                  <ToastButton toast={t} act={t.action} primary onDone={dismiss} />
                  <ToastButton toast={t} act={t.secondary} onDone={dismiss} />
                </div>
              )}
            </div>
            {!t.secondary && <ToastButton toast={t} act={t.action} primary onDone={dismiss} />}
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="grid size-6 shrink-0 place-items-center rounded-md text-fg-4 hover:bg-white/[0.06] hover:text-fg-2">
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
