import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Globe, RefreshCw, Send } from "lucide-react";
import { RichText } from "@/components/guilds/RichText";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, Card, Chip, Empty } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { cn } from "@/lib/cn";
import { timeOfDay } from "@/lib/format";
import { go } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { loadGlobalChat, loadOlder, sendGlobal, useGlobalChat, type GlobalMsg } from "@/stores/globalChat";

/** Consecutive messages from one author within 5 minutes share a header. */
const grouped = (m: GlobalMsg, prev: GlobalMsg | undefined) => !!prev && prev.authorId === m.authorId && m.at - prev.at < 5 * 60_000;

/** The CultForge-wide chat room. */
export function GlobalChat({ className }: { className?: string }) {
  const messages = useGlobalChat((s) => s.messages);
  const status = useGlobalChat((s) => s.status);
  const error = useGlobalChat((s) => s.error);
  const exhausted = useGlobalChat((s) => s.exhausted);
  const loadingOlder = useGlobalChat((s) => s.loadingOlder);
  const me = useSocial((s) => s.me);
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastId = messages[messages.length - 1]?.id;

  useEffect(() => {
    useGlobalChat.getState().setVisible(true);
    if (useGlobalChat.getState().status === "idle") void loadGlobalChat();
    return () => useGlobalChat.getState().setVisible(false);
  }, []);

  // Keep the newest message in view while you're at the bottom (scroll the list, never the window).
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    if (el.scrollTop < 40 && !exhausted && !loadingOlder) {
      const before = el.scrollHeight;
      void loadOlder().then(() => requestAnimationFrame(() => (el.scrollTop += el.scrollHeight - before)));
    }
  };

  const send = () => {
    if (!draft.trim()) return;
    stick.current = true;
    void sendGlobal(draft);
    setDraft("");
  };

  return (
    <Card className={cn("flex h-[min(640px,calc(100vh-260px))] min-h-[380px] flex-col overflow-hidden", className)}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Globe className="size-4 text-accent" />
        <span className="text-[13.5px] font-semibold">Global chat</span>
        <span className="text-[12px] text-fg-4">Everyone signed in to CultForge</span>
        <div className="flex-1" />
        {status === "error" && (
          <Button size="xs" variant="ghost" icon={<RefreshCw className="size-3" />} onClick={() => void loadGlobalChat()}>
            Retry
          </Button>
        )}
      </div>
      <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {loadingOlder && <div className="pb-2 text-center text-[11px] text-fg-4">Loading older messages…</div>}
        {exhausted && messages.length > 0 && <div className="pb-3 text-center text-[11px] text-fg-4">The beginning of global chat</div>}
        {status === "loading" && !messages.length && <div className="py-10 text-center text-[12.5px] text-fg-3">Loading chat…</div>}
        {status === "error" && !messages.length && <Empty icon={<Globe className="size-5" />} title="Chat couldn't load" body={error} />}
        {status === "ready" && !messages.length && <Empty icon={<Globe className="size-5" />} title="It's quiet here" body="Say hi to everyone on CultForge." />}
        {messages.map((m, i) => {
          const g = grouped(m, messages[i - 1]);
          const mine = m.authorId === me.id;
          return (
            <div key={m.id} className={cn("group flex gap-3", g ? "mt-0.5" : "mt-3 first:mt-0", m.pending && "opacity-60")}>
              <div className="w-8 shrink-0">
                {!g && (
                  <button type="button" onClick={() => go({ to: "space", userId: mine ? undefined : m.authorId })} aria-label={`${m.name}'s profile`}>
                    <Avatar name={m.name} hue={hueFor(m.authorId || m.name)} src={m.avatar} size={32} />
                  </button>
                )}
              </div>
              <div className="min-w-0 flex-1">
                {!g && (
                  <div className="flex items-baseline gap-2">
                    <button type="button" onClick={() => go({ to: "space", userId: mine ? undefined : m.authorId })} className={cn("text-[13px] font-semibold hover:underline", mine && "text-accent")}>
                      {m.name}
                    </button>
                    {m.bot && <Chip className="h-4 px-1.5 text-[9.5px]">Bot</Chip>}
                    <span className="text-[10.5px] text-fg-4">{timeOfDay(m.at)}</span>
                  </div>
                )}
                <RichText text={m.text} me={me.handle} className="text-[13px]" />
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="flex items-end gap-2 border-t border-line p-3"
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
          placeholder="Message everyone"
          aria-label="Message global chat"
          className="max-h-28 min-h-9 flex-1 resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60"
        />
        <IconButton label="Send" type="submit" disabled={!draft.trim()}>
          <Send className="size-4" />
        </IconButton>
      </form>
    </Card>
  );
}
