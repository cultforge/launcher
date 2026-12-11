/**
 * Settings and forms: labelled sections (description left, controls right),
 * fields with inline validation, a sticky "Unsaved changes" bar and the
 * danger zone.
 */
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

export const inputCls =
  "w-full rounded-md border border-line bg-ink-2 px-2.5 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-4 focus:border-accent/60 disabled:opacity-50";

export function TextInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input spellCheck={false} autoComplete="off" aria-invalid={invalid || undefined} className={cn(inputCls, "h-8", invalid && "border-bad/60", className)} {...rest} />;
}

export function TextArea({ className, invalid, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea spellCheck={false} aria-invalid={invalid || undefined} className={cn(inputCls, "min-h-[76px] resize-y py-2 leading-relaxed", invalid && "border-bad/60", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(inputCls, "h-8 cursor-pointer pr-7", className)} {...rest}>
      {children}
    </select>
  );
}

/** One labelled control with hint and inline error. */
export function Field({ label, hint, error, children, className, aside }: { label: ReactNode; hint?: ReactNode; error?: string | false | null; children: ReactNode; className?: string; /** Right of the label (counter, link). */ aside?: ReactNode }) {
  return (
    <div role="group" className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] font-medium text-fg-2">{label}</span>
        {aside && <span className="text-[11px] text-fg-4 tabular">{aside}</span>}
      </div>
      {children}
      {error ? <div className="mt-1 text-[11.5px] text-bad">{error}</div> : hint ? <div className="mt-1 text-[11.5px] leading-relaxed text-fg-3">{hint}</div> : null}
    </div>
  );
}

/** A settings group: title and description on the left, controls on the right. */
export function SettingsSection({ title, desc, children, className }: { title: ReactNode; desc?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-x-10 gap-y-3 border-b border-line py-6 first:pt-1 last:border-0 min-[1200px]:grid-cols-[280px_minmax(0,640px)]", className)}>
      <div>
        <h2 className="text-[13.5px] font-semibold text-fg">{title}</h2>
        {desc && <p className="mt-1 text-[12px] leading-relaxed text-fg-3">{desc}</p>}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

/** Switch-style row: label + hint left, control right. */
export function ToggleRow({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 rounded-md border border-line bg-ink-1 px-3.5 py-3">
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-fg">{label}</div>
        {hint && <div className="mt-0.5 text-[11.5px] leading-relaxed text-fg-3">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

/** Sticky "Unsaved changes" bar at the bottom of a settings page (above the launcher's status tray). */
export function SaveBar({ dirty, saving, onDiscard, onSave, blocked, label = "Unsaved changes" }: { dirty: boolean; saving?: boolean; onDiscard: () => void; onSave: () => void; /** Why saving is blocked (validation). */ blocked?: string | null; label?: ReactNode }) {
  return (
    <AnimatePresence>
      {dirty && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.15 }}
          className="sticky bottom-16 z-20 mx-auto mt-6 flex max-w-[920px] items-center gap-3 rounded-lg border border-line-2 bg-ink-3 py-2 pl-4 pr-2 shadow-[0_16px_48px_-12px_rgb(0_0_0/0.9)]"
          role="status"
        >
          <span className="size-1.5 shrink-0 rounded-full bg-warn" />
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">
            {label}
            {blocked && <span className="ml-2 text-bad">{blocked}</span>}
          </span>
          <Button size="sm" variant="ghost" onClick={onDiscard} disabled={saving}>
            Discard
          </Button>
          <Button size="sm" variant="primary" onClick={onSave} loading={saving} disabled={!!blocked}>
            Save changes
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Destructive actions, fenced off at the bottom of a page or drawer. */
export function DangerZone({ children, title = "Danger zone", className }: { children: ReactNode; title?: string; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-bad/30", className)}>
      <h3 className="border-b border-bad/20 px-4 py-2.5 text-[12.5px] font-semibold text-bad">{title}</h3>
      <div className="divide-y divide-bad/15">{children}</div>
    </section>
  );
}

export function DangerRow({ title, desc, action }: { title: ReactNode; desc: ReactNode; action: ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium text-fg">{title}</div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-fg-3">{desc}</div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}
