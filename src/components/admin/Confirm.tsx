/**
 * The confirm dialog every admin change goes through: names the target, says
 * what will happen and how to undo it, needs a live step-up, and gets more
 * deliberate with risk (hold to confirm for high, type the handle for
 * critical). The look is the shared adminkit ConfirmDialog.
 */
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "@/stores/ui";
import { ConfirmDialog } from "@/components/adminkit/confirm";
import { Field, TextInput } from "@/components/adminkit/forms";
import { closeConfirm, RISK_META, useConfirm, type ConfirmSpec } from "./confirmStore";
import { message, useCapability } from "./hooks";
import { invalidate } from "./resource";
import { StepUpButton } from "./ui";

export function ConfirmHost() {
  const spec = useConfirm((s) => s.spec);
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
  if (!s) return null;
  const typedOk = !s.typeToConfirm || typed.trim().replace(/^@/, "").toLowerCase() === s.typeToConfirm.replace(/^@/, "").toLowerCase();
  const confirm = async () => {
    if (!live || !typedOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await s.run(reason.trim());
      toast({ title: s.success, body: s.target, tone: "ok" });
      setBusy(false);
      closeConfirm();
      if (s.invalidates?.length) invalidate(...s.invalidates, "audit");
      s.after?.();
    } catch (e) {
      setBusy(false);
      setError(message(e, "Action failed"));
    }
  };
  const meta = RISK_META[s.risk];
  const hold = s.risk === "high" || s.risk === "critical";

  return (
    <ConfirmDialog
      open={!!spec}
      onClose={() => !busy && closeConfirm()}
      title={s.title}
      target={s.target}
      targetSub={s.targetSub}
      tone={s.risk === "critical" ? "critical" : s.risk === "high" ? "bad" : s.risk === "medium" ? "warn" : "info"}
      risk={{ label: meta.label, line: meta.line }}
      effects={s.effects}
      undo={s.undo}
      body={s.body}
      confirmLabel={s.confirmLabel}
      hold={hold}
      disabled={!live || !typedOk}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
    >
      {s.reason && (
        <Field label={s.reason.label}>
          <TextInput autoFocus={!s.typeToConfirm} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={s.reason.placeholder} />
        </Field>
      )}
      {s.typeToConfirm && (
        <Field label={`Type ${s.typeToConfirm} to confirm`} error={typed && !typedOk ? "Doesn't match yet" : null}>
          <TextInput autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={s.typeToConfirm} invalid={!!typed && !typedOk} className="font-mono text-[12.5px]" />
        </Field>
      )}
      {!live && (
        <div className="flex items-center gap-3 rounded-md border border-warn/25 bg-warn/[0.05] px-3 py-2">
          <KeyRound className="size-4 shrink-0 text-warn" />
          <div className="min-w-0 flex-1 text-[12px] text-fg-2">{state === "relogin" ? "Your sign-in is too old to step up. Sign out and in again first." : "You're in read-only mode. Step up to make this change."}</div>
          <StepUpButton size="xs" />
        </div>
      )}
    </ConfirmDialog>
  );
}
