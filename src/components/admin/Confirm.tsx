/**
 * The confirm dialog every admin change goes through: names the target, says
 * what will happen and how to undo it, needs a live step-up, and gets more
 * deliberate with risk (hold to confirm for high, type the handle for
 * critical).
 */
import { useState } from "react";
import { CircleExclamationPoint, KeyRound, OctagonExclamationPoint, ShieldExclamationPoint, Undo2 } from "lucide-react";
import { Button, HoldButton } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { toast } from "@/stores/ui";
import { closeConfirm, RISK_META, useConfirm, type ConfirmSpec } from "./confirmStore";
import { message, useCapability } from "./hooks";
import { invalidate } from "./resource";
import { Field, fieldCls, StepUpButton } from "./ui";

export function ConfirmHost() {
  const spec = useConfirm((s) => s.spec);
  return <ConfirmDialog spec={spec} onClose={closeConfirm} />;
}

const RISK_ICON = { low: CircleExclamationPoint, medium: CircleExclamationPoint, high: OctagonExclamationPoint, critical: ShieldExclamationPoint };

function ConfirmDialog({ spec, onClose }: { spec: ConfirmSpec | null; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<ConfirmSpec | null>(null);
  const { live, state } = useCapability(5_000);
  // Reset the inputs whenever a new action is asked for.
  if (spec && spec !== shown) {
    setShown(spec);
    setTyped("");
    setReason("");
    setError(null);
    setBusy(false);
  }
  const s = spec ?? shown;
  const typedOk = !s?.typeToConfirm || typed.trim().replace(/^@/, "").toLowerCase() === s.typeToConfirm.replace(/^@/, "").toLowerCase();
  const close = () => {
    if (!busy) onClose();
  };
  const confirm = async () => {
    if (!s || !live || !typedOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await s.run(reason.trim());
      toast({ title: s.success, body: s.target, tone: "ok" });
      setBusy(false);
      onClose();
      if (s.invalidates?.length) invalidate(...s.invalidates, "audit");
      s.after?.();
    } catch (e) {
      setBusy(false);
      setError(message(e, "Action failed"));
    }
  };
  const meta = s ? RISK_META[s.risk] : null;
  const Icon = s ? RISK_ICON[s.risk] : CircleExclamationPoint;
  const hold = s?.risk === "high" || s?.risk === "critical";
  const severe = s?.risk === "high" || s?.risk === "critical";

  return (
    <Modal open={!!spec} onClose={close} label={s?.title ?? "Confirm"} className="max-w-[460px]">
      {s && meta && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!hold) void confirm();
          }}
        >
          <div className={cn("h-[3px]", severe ? "bg-bad" : s.risk === "medium" ? "bg-warn" : "bg-info")} />
          <div className="flex items-start gap-3.5 px-6 pb-1 pt-5">
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl border", severe ? "border-bad/25 bg-bad/10 text-bad" : s.risk === "medium" ? "border-warn/25 bg-warn/10 text-warn" : "border-info/25 bg-info/10 text-info")}>
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-semibold tracking-tight text-fg">{s.title}</h2>
              <p className="mt-0.5 text-[12px] text-fg-3">
                <span className={cn("font-semibold", severe ? "text-bad" : s.risk === "medium" ? "text-warn" : "text-info")}>{meta.label}</span> · {meta.line}
              </p>
            </div>
          </div>

          <div className="space-y-4 px-6 pb-2 pt-4">
            <div className="rounded-xl border border-line bg-ink-2 px-3.5 py-2.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-3">Target</div>
              <div className="selectable mt-0.5 truncate text-[14px] font-semibold text-fg">{s.target}</div>
              {s.targetSub && <div className="selectable truncate font-mono text-[11px] text-fg-3">{s.targetSub}</div>}
            </div>

            {s.effects && s.effects.length > 0 && (
              <ul className="space-y-1.5">
                {s.effects.map((e) => (
                  <li key={e} className="flex gap-2.5 text-[12.5px] leading-relaxed text-fg-2">
                    <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", severe ? "bg-bad" : "bg-fg-3")} />
                    {e}
                  </li>
                ))}
              </ul>
            )}
            {s.body && <div className="text-[12.5px] leading-relaxed text-fg-2">{s.body}</div>}
            {s.undo && (
              <div className="flex items-center gap-2 text-[11.5px] text-fg-3">
                <Undo2 className="size-3.5 shrink-0" />
                {s.undo}
              </div>
            )}

            {s.reason && (
              <Field label={s.reason.label}>
                <input autoFocus={!s.typeToConfirm} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={s.reason.placeholder} className={cn(fieldCls, "h-9")} />
              </Field>
            )}
            {s.typeToConfirm && (
              <Field label={`Type ${s.typeToConfirm} to confirm`}>
                <input
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={s.typeToConfirm}
                  spellCheck={false}
                  className={cn(fieldCls, "h-9 font-mono text-[12.5px]", typed && !typedOk && "border-bad/50")}
                />
              </Field>
            )}
            {!live && (
              <div className="flex items-center gap-3 rounded-xl border border-warn/25 bg-warn/[0.06] px-3 py-2.5">
                <KeyRound className="size-4 shrink-0 text-warn" />
                <div className="min-w-0 flex-1 text-[12px] text-fg-2">
                  {state === "relogin" ? "Your sign-in is too old to step up. Sign out and in again first." : "You're in read-only mode. Step up to make this change."}
                </div>
                <StepUpButton size="xs" />
              </div>
            )}
            {error && <div className="rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">{error}</div>}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-line bg-ink-2/40 px-6 py-3.5 mt-3">
            {hold && <span className="mr-auto text-[11px] text-fg-3">Press and hold to confirm</span>}
            <Button variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            {hold ? (
              <HoldButton onConfirm={() => void confirm()} disabled={!live || !typedOk || busy} duration={1100} title={`Hold to ${s.confirmLabel.toLowerCase()}`}>
                {busy ? "Working…" : s.confirmLabel}
              </HoldButton>
            ) : (
              <Button type="submit" variant="primary" loading={busy} disabled={!live || !typedOk}>
                {s.confirmLabel}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
