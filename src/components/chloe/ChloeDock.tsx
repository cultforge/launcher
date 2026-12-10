import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Globe, Inbox, Send, Sparkles, X } from "lucide-react";
import { RichText } from "@/components/guilds/RichText";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Chip, Empty, Segmented } from "@/components/ui/kit";
import { Drawer } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { ago, until } from "@/lib/format";
import { useHotkey, useNow } from "@/lib/hooks";
import { useAccount } from "@/stores/account";
import {
  confirmAction,
  denyAction,
  sendToChloe,
  useChloe,
  type ChloeAction,
  type ChloeMsg,
} from "@/stores/chloe";
import { useSocial } from "@/stores/social";
import { InlineConfirm, PlanCard, QuickReplies } from "./ChloePlan";

/** Chloe's mark: a small accent orb. */
function Orb({ size = 28, busy }: { size?: number; busy?: boolean }) {
  return (
    <span
      className="relative inline-grid shrink-0 place-items-center rounded-full"
      style={{
        width: size,
        height: size,
        background:
          "radial-gradient(circle at 35% 30%, color-mix(in oklab, var(--a) 90%, white), color-mix(in oklab, var(--a) 55%, black))",
      }}
    >
      <Sparkles
        className="text-black/70"
        style={{ width: size * 0.48, height: size * 0.48 }}
        strokeWidth={2.4}
      />
      {busy && (
        <span className="absolute inset-0 animate-ping rounded-full bg-accent/40" />
      )}
    </span>
  );
}

const SUGGESTIONS = [
  "Who are you?",
  "What can you do?",
  "Do I have Sodium?",
  "My game crashed",
  "What's new in Minecraft?",
];
const YES_NO = /^(yes|no)\b/i;

function Bubble({ m, last }: { m: ChloeMsg; last?: boolean }) {
  const mine = m.from === "me";
  const me = useSocial((s) => s.me.handle);
  // The action this reply waits on: its own, or the plan step waiting for an OK.
  const confirmId =
    m.actionId ?? m.plan?.steps.find((st) => st.status === "waiting")?.actionId;
  const chips =
    last && !m.pending
      ? (m.suggestions ?? []).filter((x) => !(confirmId && YES_NO.test(x)))
      : [];
  return (
    <div>
      <div className={cn("flex gap-2.5", mine && "flex-row-reverse")}>
        {!mine && <Orb size={24} />}
        <div
          className={cn(
            "max-w-[82%] rounded-2xl px-3 py-2",
            mine
              ? "bg-accent/15 text-fg"
              : m.error
                ? "border border-bad/30 bg-bad/[0.06]"
                : "border border-line bg-ink-2",
          )}
        >
          {m.pending ? (
            <span
              className="flex items-center gap-1 py-1"
              aria-label="Chloe is typing"
            >
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="size-1.5 rounded-full bg-fg-3"
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{
                    duration: 1,
                    repeat: Infinity,
                    delay: i * 0.15,
                  }}
                />
              ))}
            </span>
          ) : (
            <RichText text={m.text} me={me} className="text-[13px]" />
          )}
          {m.plan && <PlanCard plan={m.plan} />}
          {confirmId && <InlineConfirm actionId={confirmId} />}
          {m.usedWeb && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Chip icon={<Globe className="size-3" />} className="h-5">
                Searched the web
              </Chip>
            </div>
          )}
          {!!m.sources?.length && (
            <div className="mt-1.5 space-y-0.5">
              {m.sources.slice(0, 3).map((s) => (
                <div key={s} className="truncate text-[10.5px] text-fg-4">
                  {s}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {chips.length > 0 && <QuickReplies items={chips} />}
    </div>
  );
}

function ActionCard({ a }: { a: ChloeAction }) {
  const busy = useChloe((s) => s.busy.includes(a.id));
  const now = useNow(30_000);
  return (
    <div className="rounded-xl border border-line bg-ink-2 p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium">{a.summary}</div>
          <div className="mt-0.5 text-[11px] text-fg-4">
            {a.tool.replace(/_/g, " ")}
            {a.source ? ` · from ${a.source}` : ""} · {ago(a.at, now)}
            {a.expiresAt ? ` · expires ${until(a.expiresAt, now)}` : ""}
          </div>
        </div>
        <Chip
          tone={
            a.risk === "launcher" ? "info" : a.risk === "safe" ? "ok" : "warn"
          }
          className="h-5 shrink-0"
        >
          {a.risk === "launcher" ? "On this PC" : a.risk}
        </Chip>
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          variant="primary"
          icon={
            busy ? (
              <Spinner className="size-3.5" />
            ) : (
              <Check className="size-3.5" />
            )
          }
          disabled={busy}
          onClick={() => void confirmAction(a.id)}
        >
          Do it
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<X className="size-3.5" />}
          disabled={busy}
          onClick={() => void denyAction(a.id)}
        >
          Deny
        </Button>
      </div>
    </div>
  );
}

function ChloePanel() {
  const open = useChloe((s) => s.open);
  const setOpen = useChloe((s) => s.setOpen);
  const messages = useChloe((s) => s.messages);
  const sending = useChloe((s) => s.sending);
  const quota = useChloe((s) => s.quota);
  const actions = useChloe((s) => s.actions);
  const tab = useChloe((s) => s.tab);
  const setTab = useChloe((s) => s.setTab);
  const lastId = messages.length ? messages[messages.length - 1].id : "";
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  // Scroll the list itself (never scrollIntoView: it moves the whole window).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open, tab]);
  const send = () => {
    if (!draft.trim() || sending) return;
    void sendToChloe(draft);
    setDraft("");
  };
  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      width={420}
      label="Chloe"
    >
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Orb size={32} busy={sending} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold">Chloe</div>
          <div className="truncate text-[11px] text-fg-4">
            {quota
              ? quota.unlimited
                ? "Web search: unlimited"
                : quota.remaining != null
                  ? `Web searches left today: ${quota.remaining}${quota.dailyLimit != null ? ` of ${quota.dailyLimit}` : ""}`
                  : `${quota.usedToday} web searches today`
              : "CultForge's assistant"}
          </div>
        </div>
        <IconButton label="Close" size="sm" onClick={() => setOpen(false)}>
          <X className="size-4" />
        </IconButton>
      </div>
      <div className="px-4 pt-3">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "chat", label: "Chat" },
            { value: "actions", label: "Actions", count: actions.length },
          ]}
        />
      </div>
      {tab === "chat" ? (
        <>
          <div
            ref={listRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            {messages.length ? (
              messages.map((m) => (
                <Bubble key={m.id} m={m} last={m.id === lastId} />
              ))
            ) : (
              <div className="pt-6 text-center">
                <Orb size={44} />
                <div className="mt-3 text-[14px] font-semibold">Ask Chloe</div>
                <p className="mx-auto mt-1 max-w-[30ch] text-[12.5px] text-fg-3">
                  Builds, mods, crashes, guilds or Minecraft news. Anything she
                  does on your PC or account waits for your OK.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void sendToChloe(s)}
                      className="rounded-full border border-line-2 px-2.5 py-1 text-[11.5px] text-fg-2 hover:border-white/25 hover:text-fg"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <form
            className="flex items-end gap-2 border-t border-line p-3 pb-14"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              value={draft}
              maxLength={2000}
              rows={1}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Message Chloe"
              aria-label="Message Chloe"
              className="max-h-28 min-h-9 flex-1 resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60"
            />
            <IconButton
              label="Send"
              type="submit"
              disabled={!draft.trim() || sending}
            >
              <Send className="size-4" />
            </IconButton>
          </form>
        </>
      ) : (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4 pb-14">
          {actions.length ? (
            actions.map((a) => <ActionCard key={a.id} a={a} />)
          ) : (
            <Empty
              icon={<Inbox className="size-5" />}
              title="Nothing waiting"
              body="When Chloe offers to do something, from here or from Discord, it waits here for your OK."
            />
          )}
        </div>
      )}
    </Drawer>
  );
}

/** Floating Chloe button (Ctrl/⌘+I) and her panel. Shown once you're signed in. */
export function ChloeDock() {
  const status = useAccount((s) => s.status);
  const open = useChloe((s) => s.open);
  const pending = useChloe((s) => s.actions.length);
  const available = status === "signed-in" || status === "preview";
  useHotkey(
    "mod+i",
    () => useChloe.getState().setOpen(!useChloe.getState().open),
    { enabled: available, allowInInput: true },
  );
  if (!available) return null;
  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            onClick={() => useChloe.getState().setOpen(true)}
            title="Chloe (Ctrl+I)"
            aria-label="Open Chloe"
            className="group fixed bottom-4 left-[80px] z-[45] flex h-10 items-center rounded-full border border-line-2 bg-ink-1 p-1 text-[12.5px] font-medium text-fg-2 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.9)] transition-colors hover:border-white/20 hover:text-fg"
          >
            <Orb size={30} />
            <span className="max-w-0 overflow-hidden whitespace-nowrap transition-[max-width,padding] duration-200 group-hover:max-w-[80px] group-hover:px-2">
              Ask Chloe
            </span>
            {pending > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink ring-2 ring-black">
                {pending}
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>
      <ChloePanel />
    </>
  );
}
