import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ExternalLink, Gamepad2, Headphones, MicOff, RefreshCw, Volume2 } from "lucide-react";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { Button } from "@/components/ui/Button";
import { CountUp } from "@/components/ui/fx";
import { Avatar, Card, Input } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { parseDiscordSource, useDiscordWidget, type DiscordMember } from "@/stores/discord";

const STATUS_DOT: Record<DiscordMember["status"], string> = {
  online: "bg-[#23a55a]",
  idle: "bg-[#f0b232]",
  dnd: "bg-[#f23f43]",
  offline: "bg-fg-4",
};

export function DiscordMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.7.1 18.2a19.8 19.8 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2-1l.5-.4a14.1 14.1 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.7 19.7 0 0 0 6-3c.5-5.2-.8-9.8-3.6-13.8ZM8 15.5c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.7 8 10.7s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}

function openUrl(url: string) {
  if (native) void sc.openExternal(url).catch(() => window.open(url, "_blank"));
  else window.open(url, "_blank", "noopener");
}

function Member({ m, size = 28 }: { m: DiscordMember; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" title={`${m.username}${m.game ? ` · ${m.game}` : ""}`}>
      <Avatar name={m.username} hue={(m.username.charCodeAt(0) * 37) % 360} src={m.avatar} size={size} />
      <span className={cn("absolute -bottom-px -right-px size-2.5 rounded-full ring-2 ring-ink-1", STATUS_DOT[m.status])} />
    </span>
  );
}

/**
 * Rich view of a Discord server: who's online, who's playing what (Minecraft
 * first), who's hanging out in voice, and a Join button. `onSource` lets the
 * empty state connect a server.
 */
export function DiscordWidget({
  source,
  onSource,
  title,
  className,
  variant = "card",
}: {
  source?: string;
  onSource?: (s: string) => void;
  title?: string;
  className?: string;
  variant?: "card" | "page";
}) {
  const w = useDiscordWidget(source);
  const now = useNow(30_000);
  const [draft, setDraft] = useState("");
  const draftOk = parseDiscordSource(draft)?.ok;

  const groups = useMemo(() => {
    if (w.status !== "ready") return null;
    const members = w.data.members;
    const games = new Map<string, DiscordMember[]>();
    for (const m of members) if (m.game) games.set(m.game, [...(games.get(m.game) ?? []), m]);
    const playing = [...games.entries()].sort((a, b) => Number(/minecraft/i.test(b[0])) - Number(/minecraft/i.test(a[0])) || b[1].length - a[1].length);
    const voice = w.data.channels.map((c) => ({ ...c, members: members.filter((m) => m.channelId === c.id) })).filter((c) => c.members.length);
    return { playing, voice, members };
  }, [w]);

  const shell = (body: React.ReactNode) => (
    <Card className={cn("relative flex flex-col overflow-hidden", className)}>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(80%_100%_at_20%_0%,rgb(88_101_242/0.28),transparent_70%)]" />
      <div className="relative flex items-center gap-2 px-5 pt-5">
        <span className="grid size-7 place-items-center rounded-lg bg-[#5865f2] text-white">
          <DiscordMark className="size-4" />
        </span>
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">{title ?? "Discord"}</span>
        <div className="flex-1" />
        {w.status === "ready" && (
          <button type="button" onClick={w.refresh} className="flex items-center gap-1 text-[11px] text-fg-4 hover:text-fg-2" title="Refresh">
            <RefreshCw className="size-3" /> {ago(w.at, now)}
          </button>
        )}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col px-5 pb-5 pt-3">{body}</div>
    </Card>
  );

  if (w.status === "empty" || w.status === "invalid") {
    return shell(
      <>
        <p className="text-[12.5px] leading-relaxed text-fg-3">See who's online, who's playing and who's in voice on your Discord server, right here.</p>
        {onSource ? (
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (draftOk) onSource(draft.trim());
            }}
          >
            <Input placeholder="Server ID or widget link" value={draft} onChange={(e) => setDraft(e.target.value)} wrapClassName="flex-1 h-8" className="font-mono text-[12px]" />
            <Button size="sm" variant="primary" type="submit" disabled={!draftOk}>
              Connect
            </Button>
          </form>
        ) : null}
        <p className="mt-2 text-[11.5px] text-fg-4">{w.status === "invalid" ? w.error : "The server needs its widget turned on: Server Settings → Widget → Enable Server Widget."}</p>
      </>,
    );
  }
  if (w.status === "loading") {
    return shell(
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-white/[0.04]" />
        ))}
      </div>,
    );
  }
  if (w.status === "error") {
    return shell(
      <>
        <p className="text-[12.5px] text-fg-2">{w.error}</p>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={w.refresh}>
            Try again
          </Button>
          {onSource && (
            <Button size="sm" variant="ghost" onClick={() => onSource("")}>
              Change server
            </Button>
          )}
        </div>
      </>,
    );
  }

  const d = w.data;
  const g = groups!;
  return shell(
    <>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold">{d.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-fg-3">
            <span className="size-2 rounded-full bg-[#23a55a]" />
            <CountUp value={d.online} className="font-semibold text-fg tabular" /> online
            {g.voice.length > 0 && (
              <>
                <span className="text-fg-4">·</span>
                <Volume2 className="size-3" /> {g.voice.reduce((a, c) => a + c.members.length, 0)} in voice
              </>
            )}
          </div>
        </div>
        {d.invite ? (
          <Button size="sm" className="bg-[#5865f2] text-white hover:bg-[#4752c4]" iconRight={<ExternalLink className="size-3" />} onClick={() => openUrl(d.invite!)}>
            Join
          </Button>
        ) : null}
      </div>

      {g.playing.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">Playing now</div>
          <div className="space-y-1.5">
            {g.playing.slice(0, variant === "page" ? 8 : 3).map(([game, ms]) => (
              <div key={game} className={cn("flex items-center gap-2.5 rounded-xl border px-2.5 py-2", /minecraft/i.test(game) ? "border-ok/25 bg-ok/[0.06]" : "border-line bg-ink-2/50")}>
                <Gamepad2 className={cn("size-3.5 shrink-0", /minecraft/i.test(game) ? "text-ok" : "text-fg-3")} />
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{game}</span>
                <div className="flex -space-x-1.5">
                  {ms.slice(0, 5).map((m) => (
                    <Member key={m.id} m={m} size={20} />
                  ))}
                </div>
                <span className="w-5 text-right text-[11px] text-fg-3 tabular">{ms.length}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {g.voice.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">Voice</div>
          <div className="space-y-2">
            {g.voice.map((c) => (
              <div key={c.id}>
                <div className="flex items-center gap-1.5 text-[12px] text-fg-2">
                  <Volume2 className="size-3.5 text-fg-3" /> {c.name}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 pl-5">
                  {c.members.map((m) => (
                    <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ink-2/60 py-0.5 pl-0.5 pr-2 text-[11.5px] text-fg-2">
                      <Member m={m} size={18} />
                      {m.username}
                      {m.deaf ? <Headphones className="size-3 text-bad" /> : m.mute ? <MicOff className="size-3 text-bad" /> : null}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4">
        <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">Online</div>
        <div className="flex flex-wrap gap-1.5">
          <AnimatePresence initial={false}>
            {g.members.slice(0, variant === "page" ? 60 : 18).map((m) => (
              <motion.span key={m.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
                <Member m={m} size={variant === "page" ? 32 : 26} />
              </motion.span>
            ))}
          </AnimatePresence>
          {g.members.length > (variant === "page" ? 60 : 18) && (
            <span className="grid h-[26px] place-items-center rounded-full bg-ink-3 px-2 text-[10.5px] font-semibold text-fg-3">+{g.members.length - (variant === "page" ? 60 : 18)}</span>
          )}
        </div>
        <p className="mt-2 text-[10.5px] text-fg-4">Discord's widget lists up to 100 online members.</p>
      </div>
    </>,
  );
}
