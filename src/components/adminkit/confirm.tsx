/**
 * Confirm dialogs that name the target. `ConfirmDialog` is the look (the
 * staff console wraps it with its step-up rules); `confirmAction` +
 * `ConfirmRoot` are the simple version for guild
 * admin: say what happens, then run (ConfirmRoot is mounted once, in App).
 */
import { useState, type ReactNode } from "react";
import { create } from "zustand";
import { CircleExclamationPoint, OctagonExclamationPoint, ShieldExclamationPoint, Undo2 } from "lucide-react";
import { Button, HoldButton } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";

export type ConfirmTone = "info" | "warn" | "bad" | "critical";

const TONE = {
  info: { bar: "bg-info", text: "text-info", icon: CircleExclamationPoint },
  warn: { bar: "bg-warn", text: "text-warn", icon: CircleExclamationPoint },
  bad: { bar: "bg-bad", text: "text-bad", icon: OctagonExclamationPoint },
  critical: { bar: "bg-bad", text: "text-bad", icon: ShieldExclamationPoint },
};

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  target: string;
  targetSub?: string;
  tone: ConfirmTone;
  /** "High risk · Locks someone out…" line under the title. */
  risk?: { label: string; line: string };
  effects?: string[];
  undo?: string;
  body?: ReactNode;
  /** Extra fields (reason, typed handle) and notices (step-up). */
  children?: ReactNode;
  confirmLabel: string;
  /** Press and hold instead of a click. */
  hold?: boolean;
  disabled?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
}

export function ConfirmDialog({ open, onClose, title, target, targetSub, tone, risk, effects, undo, body, children, confirmLabel, hold, disabled, busy, error, onConfirm }: ConfirmDialogProps) {
  const t = TONE[tone];
  const Icon = t.icon;
  const severe = tone === "bad" || tone === "critical";
  return (
    <Modal open={open} onClose={() => !busy && onClose()} label={title} className="max-w-[460px] rounded-xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!hold && !disabled && !busy) onConfirm();
        }}
      >
        <div className={cn("h-[2px]", t.bar)} />
        <div className="flex items-start gap-3 px-5 pb-1 pt-4">
          <Icon className={cn("mt-0.5 size-5 shrink-0", t.text)} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
            {risk && (
              <p className="mt-0.5 text-[12px] text-fg-3">
                <span className={cn("font-semibold", t.text)}>{risk.label}</span> · {risk.line}
              </p>
            )}
          </div>
        </div>
        <div className="space-y-3.5 px-5 pb-1 pt-3">
          <div className="rounded-md border border-line bg-ink-2 px-3 py-2">
            <div className="text-[11px] text-fg-3">Target</div>
            <div className="selectable truncate text-[13.5px] font-semibold text-fg">{target}</div>
            {targetSub && <div className="selectable truncate font-mono text-[11px] text-fg-3">{targetSub}</div>}
          </div>
          {effects && effects.length > 0 && (
            <ul className="space-y-1">
              {effects.map((e) => (
                <li key={e} className="flex gap-2.5 text-[12.5px] leading-relaxed text-fg-2">
                  <span className={cn("mt-[7px] size-1 shrink-0 rounded-full", severe ? "bg-bad" : "bg-fg-3")} />
                  {e}
                </li>
              ))}
            </ul>
          )}
          {body && <div className="text-[12.5px] leading-relaxed text-fg-2">{body}</div>}
          {undo && (
            <div className="flex items-center gap-2 text-[11.5px] text-fg-3">
              <Undo2 className="size-3.5 shrink-0" />
              {undo}
            </div>
          )}
          {children}
          {error && <div className="rounded-md border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">{error}</div>}
        </div>
        <div className="mt-4 flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          {hold && <span className="mr-auto text-[11px] text-fg-3">Press and hold to confirm</span>}
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {hold ? (
            <HoldButton size="sm" onConfirm={onConfirm} disabled={disabled || busy} duration={1100} title={`Hold to ${confirmLabel.toLowerCase()}`}>
              {busy ? "Working…" : confirmLabel}
            </HoldButton>
          ) : (
            <Button type="submit" size="sm" variant={severe ? "danger" : "primary"} loading={busy} disabled={disabled}>
              {confirmLabel}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------ simple confirm (guild admin) */

export interface ConfirmAsk {
  title: string;
  target: string;
  targetSub?: string;
  effects?: string[];
  undo?: string;
  confirmLabel: string;
  /** Destructive: red, hold to confirm. */
  danger?: boolean;
  /** Return false to keep the dialog open (the action reported its own error). */
  run: () => Promise<unknown> | unknown;
}

const useAsk = create<{ ask: ConfirmAsk | null }>()(() => ({ ask: null }));

/** Ask before a change. Rendered by the one ConfirmRoot in App. */
export const confirmAction = (ask: ConfirmAsk) => useAsk.setState({ ask });

export function ConfirmRoot() {
  const ask = useAsk((s) => s.ask);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<ConfirmAsk | null>(null);
  if (ask && ask !== shown) {
    setShown(ask);
    setBusy(false);
  }
  const a = ask ?? shown;
  const close = () => useAsk.setState({ ask: null });
  const go = async () => {
    if (!a || busy) return;
    setBusy(true);
    const ok = await a.run();
    setBusy(false);
    if (ok !== false) close();
  };
  if (!a) return null;
  return (
    <ConfirmDialog
      open={!!ask}
      onClose={close}
      title={a.title}
      target={a.target}
      targetSub={a.targetSub}
      tone={a.danger ? "bad" : "info"}
      effects={a.effects}
      undo={a.undo}
      confirmLabel={a.confirmLabel}
      hold={a.danger}
      busy={busy}
      onConfirm={() => void go()}
    />
  );
}
