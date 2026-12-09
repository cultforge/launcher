/**
 * Building blocks for the admin console: page header, tables with
 * loading/empty/error states, raw JSON toggles, the capability badge and the
 * confirm dialog every mutation goes through.
 */
import { useCallback, useState, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Braces, ChevronRight, Copy, KeyRound, RefreshCw, ShieldCheck, TriangleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sparkline } from "@/components/ui/Charts";
import { Card, Chip, Empty } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { Tooltip } from "@/components/ui/Tooltip";
import { copy } from "@/lib/actions";
import { capabilityBadge, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { message, useCapability, type Tone } from "./hooks";
import { toast } from "@/stores/ui";

/* ------------------------------------------------------------------ layout */

export function AdminPage({ title, hint, actions, children }: { title: string; hint?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="pb-24">
      <div className="mb-5 flex items-end justify-between gap-6">
        <div className="min-w-0">
          <h2 className="text-[20px] font-semibold tracking-tight text-fg">{title}</h2>
          {hint && <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-fg-3">{hint}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, hint, action, className, children }: { title?: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Card className={cn("p-4", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <div className="text-[13px] font-semibold text-fg">{title}</div>}
            {hint && <div className="mt-0.5 text-[12px] text-fg-3">{hint}</div>}
          </div>
          {action}
        </div>
      )}
      {children}
    </Card>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-3 flex flex-wrap items-center gap-2", className)}>{children}</div>;
}

export function ReloadButton({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  return (
    <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={onClick} disabled={loading}>
      Refresh
    </Button>
  );
}

export function StatusChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <Chip tone={tone} className="h-5 px-1.5 text-[11px]">
      {children}
    </Chip>
  );
}

export function StatTile({ label, value, sub, spark, tone = "accent" }: { label: string; value: ReactNode; sub?: ReactNode; spark?: number[]; tone?: "accent" | "ok" | "warn" | "bad" | "info" | "fg" }) {
  return (
    <Card className="flex min-w-0 flex-col justify-between p-4">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-fg-3">{label}</div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[22px] font-semibold tracking-tight text-fg tabular">{value}</div>
          <div className="mt-0.5 truncate text-[11.5px] text-fg-3">{sub ?? "\u00a0"}</div>
        </div>
        {spark && spark.length > 1 && <Sparkline data={spark} width={96} height={30} tone={tone} className="shrink-0" />}
      </div>
    </Card>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border border-bad/25 bg-bad/[0.06] px-3.5 py-2.5 text-[12.5px] text-fg-2">
      <TriangleExclamationPoint className="size-4 shrink-0 text-bad" />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <Button size="xs" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function KeyVals({ items, className }: { items: [string, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3", className)}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[11px] text-fg-3">{k}</dt>
          <dd className="mt-0.5 truncate text-[12.5px] text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("selectable font-mono text-[11.5px] text-fg-2", className)}>{children}</span>;
}

export function CopyId({ id, label = "Copy id" }: { id: string; label?: string }) {
  if (!id) return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Mono>{id}</Mono>
      <Tooltip label={label}>
        <button type="button" aria-label={label} className="grid size-5 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg" onClick={() => copy(id, "Id copied")}>
          <Copy className="size-3" />
        </button>
      </Tooltip>
    </span>
  );
}

/** Collapsible raw response, for whatever the parsers didn't show. */
export function RawJson({ value, title = "Raw JSON", defaultOpen = false }: { value: unknown; title?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const text = (() => {
    try {
      return JSON.stringify(value ?? null, null, 2);
    } catch {
      return String(value);
    }
  })();
  return (
    <div className="rounded-xl border border-line bg-ink-2">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[12px] font-medium text-fg-2 hover:text-fg">
          <ChevronRight className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} />
          <Braces className="size-3.5 text-fg-3" />
          {title}
        </button>
        {open && (
          <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(text, "JSON copied")}>
            Copy
          </Button>
        )}
      </div>
      {open && <pre className="selectable max-h-[360px] overflow-auto border-t border-line px-3 py-2.5 font-mono text-[11px] leading-relaxed text-fg-2">{text}</pre>}
    </div>
  );
}

/* ------------------------------------------------------------------ fields */

const fieldCls = "w-full rounded-[10px] border border-line bg-ink-2 px-3 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-4 focus:border-accent/60 focus:bg-ink-1";

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    // A div, not a label: kit Input already renders its own <label>.
    <div role="group" aria-label={label} className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-[11.5px] font-medium text-fg-2">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-fg-3">{hint}</span>}
    </div>
  );
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea spellCheck={false} className={cn(fieldCls, "min-h-[84px] resize-y py-2 leading-relaxed", className)} {...rest} />;
}

export function SelectField({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldCls, "h-9 cursor-pointer pr-8", className)} {...rest}>
      {children}
    </select>
  );
}

/* ------------------------------------------------------------------- table */

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T extends Rec>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  empty = "Nothing here",
  onRowClick,
  selected,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, i: number) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: string;
  onRowClick?: (row: T) => void;
  selected?: string | null;
}) {
  return (
    <>
      {error && <ErrorNote message={error} onRetry={onRetry} />}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-line bg-ink-2/60">
                {columns.map((c) => (
                  <th key={c.key} className={cn("whitespace-nowrap px-3.5 py-2.5 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-3", c.className)}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && !rows.length
                ? Array.from({ length: 5 }, (_, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      {columns.map((c) => (
                        <td key={c.key} className="px-3.5 py-3">
                          <span className="block h-3 w-3/4 animate-pulse rounded bg-white/[0.06]" />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row, i) => {
                    const k = rowKey(row, i);
                    return (
                      <tr
                        key={k}
                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                        className={cn(
                          "border-b border-line transition-colors last:border-0",
                          onRowClick && "cursor-pointer hover:bg-white/[0.03]",
                          selected === k && "bg-white/[0.05]",
                        )}
                      >
                        {columns.map((c) => (
                          <td key={c.key} className={cn("px-3.5 py-2.5 align-middle text-fg-2", c.className)}>
                            {c.render(row)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
        {!loading && !rows.length && <Empty title={error ? "Couldn't load" : empty} className="py-10" />}
      </Card>
    </>
  );
}

/* -------------------------------------------------------------- capability */

const BADGE: Record<ReturnType<typeof capabilityBadge>, { tone: Tone; label: string }> = {
  active: { tone: "ok", label: "Step-up active" },
  "needs-step-up": { tone: "warn", label: "Needs step-up" },
  expired: { tone: "warn", label: "Step-up expired" },
  relogin: { tone: "bad", label: "Sign in again" },
};

export function CapabilityBadge() {
  const { state, left } = useCapability();
  const b = BADGE[state];
  return (
    <Chip tone={b.tone} icon={state === "active" ? <ShieldCheck className="size-3.5" /> : <KeyRound className="size-3.5" />}>
      {b.label}
      {left !== null && <span className="text-fg-3 tabular">· {left}m left</span>}
    </Chip>
  );
}

export function StepUpButton({ size = "sm" }: { size?: "xs" | "sm" | "md" }) {
  const stepping = useAdmin((s) => s.stepping);
  const stepUp = useAdmin((s) => s.stepUp);
  const { state } = useCapability();
  if (state === "active") return null;
  return (
    <Button size={size} variant="primary" icon={<KeyRound className="size-3.5" />} loading={stepping} onClick={() => void stepUp()}>
      Step up
    </Button>
  );
}

/* ----------------------------------------------------------------- confirm */

export interface ConfirmSpec {
  title: string;
  /** Who or what this acts on, shown prominently. */
  target: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** The user has to type this exactly (grant/revoke admin). */
  typeToConfirm?: string;
  reason?: { label: string; placeholder?: string };
  run: (reason: string) => Promise<unknown>;
  success: string;
  after?: () => void;
}

/** Every admin mutation: names the target, needs a live capability, optional typed confirmation. */
export function useAdminConfirm() {
  const [spec, setSpec] = useState<ConfirmSpec | null>(null);
  const ask = useCallback((s: ConfirmSpec) => setSpec(s), []);
  const dialog = <ConfirmDialog spec={spec} onClose={() => setSpec(null)} />;
  return { ask, dialog };
}

function ConfirmDialog({ spec, onClose }: { spec: ConfirmSpec | null; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<ConfirmSpec | null>(null);
  const { live, state } = useCapability();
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
      s.after?.();
    } catch (e) {
      setBusy(false);
      setError(message(e, "Action failed"));
    }
  };
  return (
    <Modal open={!!spec} onClose={close} label={s?.title ?? "Confirm"} className="max-w-md">
      {s && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          <ModalHeader title={s.title} onClose={close} />
          <div className="space-y-4 px-6 pb-2 pt-1">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-ink-2 px-3 py-2.5">
              <span className="text-[11.5px] text-fg-3">Target</span>
              <span className="selectable min-w-0 truncate text-[13px] font-semibold text-fg">{s.target}</span>
            </div>
            {s.body && <div className="text-[12.5px] leading-relaxed text-fg-2">{s.body}</div>}
            {s.reason && (
              <Field label={s.reason.label}>
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={s.reason.placeholder} className={cn(fieldCls, "h-9")} />
              </Field>
            )}
            {s.typeToConfirm && (
              <Field label={`Type ${s.typeToConfirm} to confirm`}>
                <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={s.typeToConfirm} spellCheck={false} className={cn(fieldCls, "h-9 font-mono text-[12.5px]")} />
              </Field>
            )}
            {!live && (
              <div className="flex items-center gap-3 rounded-xl border border-warn/25 bg-warn/[0.06] px-3 py-2.5">
                <KeyRound className="size-4 shrink-0 text-warn" />
                <div className="min-w-0 flex-1 text-[12px] text-fg-2">
                  {state === "relogin" ? "Your sign-in is too old to step up. Sign out and in again first." : "Admin actions need a step-up first."}
                </div>
                <StepUpButton size="xs" />
              </div>
            )}
            {error && <div className="rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">{error}</div>}
          </div>
          <div className="flex justify-end gap-2 px-6 pb-5 pt-4">
            <Button variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant={s.danger ? "danger" : "primary"} loading={busy} disabled={!live || !typedOk}>
              {s.confirmLabel}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
