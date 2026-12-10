/** Find a person by name, handle, email or id (server search) instead of pasting raw ids. */
import { useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Avatar } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { cn } from "@/lib/cn";
import { pickAdminString, rowId, userDisplayName, userHandle } from "@/lib/adminParse";
import { isBanned, useUsers } from "./feeds";
import { useDebounced } from "./hooks";
import type { Recipient } from "./intent";
import { userTarget } from "./actions";

export function UserPicker({ onPick, placeholder = "Find a person", exclude, className, autoFocus }: { onPick: (r: Recipient) => void; placeholder?: string; exclude?: string[]; className?: string; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const dq = useDebounced(q.trim(), 220);
  const users = useUsers(dq, "all", dq.length >= 1);
  const input = useRef<HTMLInputElement>(null);
  const hits = (users.data?.rows ?? []).filter((u) => !exclude?.includes(rowId(u, "user_id"))).slice(0, 6);
  const active = Math.min(cursor, Math.max(0, hits.length - 1));
  // Raw ids still work: "usr_…" with no match can be picked as typed.
  const rawId = /^[a-z]{2,5}_[\w-]+$/i.test(q.trim()) && !hits.some((u) => rowId(u, "user_id") === q.trim()) ? q.trim() : null;

  const pick = (r: { id: string; label: string }) => {
    onPick(r);
    setQ("");
    setOpen(false);
    input.current?.focus();
  };

  return (
    <div className={cn("relative", className)}>
      <label className="flex h-9 items-center gap-2 rounded-[10px] border border-line bg-ink-2 px-3 transition-colors focus-within:border-accent/60 focus-within:bg-ink-1">
        <Search className="size-4 shrink-0 text-fg-3" />
        <input
          ref={input}
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setCursor(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor(Math.min(hits.length - 1, active + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor(Math.max(0, active - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const u = hits[active];
              if (u) pick({ id: rowId(u, "user_id"), label: userTarget(u) });
              else if (rawId) pick({ id: rawId, label: rawId });
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-4"
        />
        {q && (
          <button type="button" aria-label="Clear" className="text-fg-3 hover:text-fg" onClick={() => setQ("")}>
            <X className="size-3.5" />
          </button>
        )}
      </label>
      {open && dq && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-line-2 bg-ink-3 p-1 shadow-[0_20px_60px_-10px_rgb(0_0_0/0.9)]">
          {users.loading && !hits.length && <div className="px-3 py-2 text-[12px] text-fg-3">Searching…</div>}
          {!users.loading && !hits.length && !rawId && <div className="px-3 py-2 text-[12px] text-fg-3">No one matches "{dq}"</div>}
          {hits.map((u, i) => {
            const name = userDisplayName(u);
            return (
              <button
                key={rowId(u, "user_id")}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setCursor(i)}
                onClick={() => pick({ id: rowId(u, "user_id"), label: userTarget(u) })}
                className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", i === active && "bg-white/[0.07]")}
              >
                <Avatar name={name} hue={hueFor(name)} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] text-fg">{name}</span>
                  <span className="block truncate text-[11px] text-fg-3">{[userHandle(u) && `@${userHandle(u)}`, pickAdminString(u, ["email"], "")].filter(Boolean).join(" · ")}</span>
                </span>
                {isBanned(u) && <span className="text-[10.5px] font-medium text-bad">Banned</span>}
              </button>
            );
          })}
          {rawId && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick({ id: rawId, label: rawId })} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-fg-2 hover:bg-white/[0.07]">
              Use id <span className="font-mono text-fg">{rawId}</span> as typed
            </button>
          )}
        </div>
      )}
    </div>
  );
}
