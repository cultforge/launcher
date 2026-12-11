/**
 * Admin-only bits the shared kit (components/adminkit) does not cover:
 * raw JSON disclosure, links that open a person or guild page, and the
 * step-up button.
 */
import { useState } from "react";
import { Braces, ChevronRight, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Glyph } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { useCapability } from "./hooks";

/** Collapsible raw response, for whatever the parsers didn't show. */
export function RawJson({ value, title = "Raw response", defaultOpen = false }: { value: unknown; title?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const text = (() => {
    try {
      return JSON.stringify(value ?? null, null, 2);
    } catch {
      return String(value);
    }
  })();
  return (
    <div className="rounded-lg border border-line bg-ink-1">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[11.5px] font-medium text-fg-3 hover:text-fg">
          <ChevronRight className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} />
          <Braces className="size-3.5" />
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

/* ---------------------------------------------------------- entity links */

export function UserLink({ id, name, className }: { id: string; name: string; className?: string }) {
  const open = useAdmin((s) => s.openEntity);
  if (!id) return <span className={className}>{name}</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        open({ kind: "user", id, label: name });
      }}
      className={cn("inline-flex min-w-0 items-center gap-1.5 rounded-md text-left text-fg hover:text-accent", className)}
    >
      <Avatar name={name} hue={hueFor(name)} size={16} />
      <span className="truncate">{name}</span>
    </button>
  );
}

export function GuildLink({ id, name, className }: { id: string; name: string; className?: string }) {
  const open = useAdmin((s) => s.openEntity);
  if (!id) return <span className={className}>{name}</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        open({ kind: "guild", id, label: name });
      }}
      className={cn("inline-flex min-w-0 items-center gap-1.5 rounded-md text-left text-fg hover:text-accent", className)}
    >
      <Glyph name={name} hue={hueFor(name)} size={16} />
      <span className="truncate">{name}</span>
    </button>
  );
}

export function StepUpButton({ size = "sm" }: { size?: "xs" | "sm" | "md" }) {
  const stepping = useAdmin((s) => s.stepping);
  const stepUp = useAdmin((s) => s.stepUp);
  const { state } = useCapability();
  if (state === "active") return null;
  return (
    <Button size={size} variant="primary" icon={<KeyRound className="size-3.5" />} loading={stepping} disabled={state === "relogin"} onClick={() => void stepUp()}>
      Step up
    </Button>
  );
}
