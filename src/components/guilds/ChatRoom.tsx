import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, AtSign, Copy, Hash, ImagePlay, Quote, SendHorizontal, Smile, Users } from "lucide-react";
import { Empty, Avatar } from "@/components/ui/kit";
import { IconButton } from "@/components/ui/Button";
import type { ChatMsg, Guild, GuildMember } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { timeOfDay } from "@/lib/format";
import { useGuilds } from "@/stores/guilds";
import { useSocial } from "@/stores/social";
import { EmojiPicker, GifPicker } from "./Pickers";
import { isEmojiOnly, MediaEmbeds, RichText } from "./RichText";

const DAY = 86_400_000;

function dayLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const t = new Date(d);
  t.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - t.getTime()) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

function Message({ m, grouped, me, onQuote }: { m: ChatMsg; grouped: boolean; me: string; onQuote: (m: ChatMsg) => void }) {
  const mention = !!me && new RegExp(`@${me.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(m.text);
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn("group relative flex gap-3 rounded-lg px-3 hover:bg-white/[0.025]", grouped ? "py-0.5" : "mt-2 pt-2 pb-0.5", mention && "bg-accent/[0.07] shadow-[inset_2px_0_0_var(--a)]")}
    >
      <div className="w-9 shrink-0">
        {grouped ? (
          <span className="invisible block pt-1 text-right text-[10px] text-fg-4 tabular group-hover:visible">{timeOfDay(m.at)}</span>
        ) : (
          <Avatar name={m.author} hue={m.hue} size={36} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="flex items-baseline gap-2">
            <span className="text-[13.5px] font-semibold" style={{ color: `hsl(${m.hue} 80% 74%)` }}>
              {m.author}
            </span>
            <span className="text-[11px] text-fg-4">{timeOfDay(m.at)}</span>
          </div>
        )}
        <RichText text={m.text} me={me} className={cn(m.id.startsWith("local-") && "opacity-60")} />
        {!isEmojiOnly(m.text) && <MediaEmbeds text={m.text} />}
      </div>
      <div className="absolute -top-3 right-3 hidden items-center rounded-lg border border-line-2 bg-ink-2 p-0.5 shadow-lg group-hover:flex">
        <IconButton label="Quote" size="sm" onClick={() => onQuote(m)}>
          <Quote className="size-3.5" />
        </IconButton>
        <IconButton label="Copy text" size="sm" onClick={() => copy(m.text, "Copied")}>
          <Copy className="size-3.5" />
        </IconButton>
      </div>
    </motion.div>
  );
}

function MemberList({ members }: { members: GuildMember[] }) {
  const groups: [string, GuildMember[]][] = [
    ["Leaders", members.filter((m) => m.role === "Leader" && m.presence !== "offline")],
    ["Officers", members.filter((m) => m.role === "Officer" && m.presence !== "offline")],
    ["Online", members.filter((m) => m.role === "Member" && m.presence !== "offline")],
    ["Offline", members.filter((m) => m.presence === "offline")],
  ];
  return (
    <motion.aside
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: 232, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ type: "spring", bounce: 0.1, duration: 0.35 }}
      className="shrink-0 overflow-hidden border-l border-line bg-ink-1/40"
    >
      <div className="h-full w-[232px] overflow-y-auto px-3 py-4">
        {groups
          .filter(([, list]) => list.length)
          .map(([name, list]) => (
            <div key={name} className="mb-4">
              <div className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">
                {name} — {list.length}
              </div>
              {list.slice(0, 80).map((m) => (
                <div key={m.id} className={cn("flex items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-white/[0.04]", m.presence === "offline" && "opacity-45")}>
                  <Avatar name={m.name} hue={m.hue} src={m.avatar} size={30} presence={m.presence === "offline" ? undefined : m.presence} />
                  <span className="min-w-0 flex-1 truncate text-[13px]" style={m.role !== "Member" ? { color: m.role === "Leader" ? "var(--a)" : "hsl(200 85% 72%)" } : undefined}>
                    {m.name}
                    {m.me && <span className="text-fg-4"> (you)</span>}
                  </span>
                </div>
              ))}
            </div>
          ))}
      </div>
    </motion.aside>
  );
}

/**
 * A guild text channel, Discord-style: grouped messages with day dividers,
 * markdown, @mentions, inline GIFs/images/videos, emoji and GIF pickers,
 * quote replies, jump-to-latest, and a member list.
 */
/** A guild text channel. `title` replaces "#channel" (lobby chats); `readOnly` explains why the box is off. */
export function ChatRoom({ guild, channel, title, members: showMemberList = true, readOnly }: { guild: Guild; channel: string; title?: string; members?: boolean; readOnly?: string }) {
  const chat = useGuilds((s) => s.chat);
  const send = useGuilds((s) => s.sendChat);
  const openChannel = useGuilds((s) => s.openChannel);
  const markRead = useGuilds((s) => s.markRead);
  const allMembers = useGuilds((s) => s.members);
  const me = useSocial((s) => s.me);
  const [text, setText] = useState("");
  const [showMembers, setShowMembers] = useState(showMemberList);
  const info = useGuilds((s) => s.channelInfo[`${guild.id}/${channel}`]);
  const locked = readOnly ?? (info && !info.canPost ? "You can read this channel but not post in it." : undefined);
  const label = title ?? `#${channel}`;
  const [picker, setPicker] = useState<"emoji" | "gif" | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const emojiBtn = useRef<HTMLButtonElement>(null);
  const gifBtn = useRef<HTMLButtonElement>(null);
  const members = useMemo(() => allMembers.filter((m) => m.guildId === guild.id), [allMembers, guild.id]);
  const msgs = useMemo(() => chat.filter((m) => m.guildId === guild.id && m.channel === channel).sort((a, b) => a.at - b.at), [chat, guild.id, channel]);

  useEffect(() => {
    openChannel(guild.id, channel);
    setText("");
  }, [guild.id, channel, openChannel]);

  useEffect(() => {
    markRead(guild.id, channel);
  }, [guild.id, channel, msgs.length, markRead]);

  // Stick to the newest message. Scroll the message list itself: scrollIntoView
  // also scrolls every ancestor (the page and the window), which pushed the
  // whole launcher off-screen and left a black window.
  const last = msgs[msgs.length - 1]?.id;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (atBottom || msgs[msgs.length - 1]?.mine) el.scrollTop = el.scrollHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last, channel]);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(180, el.scrollHeight)}px`;
  }, [text]);

  const submit = (body = text) => {
    if (!body.trim()) return;
    send(guild.id, channel, body);
    setText("");
    setAtBottom(true);
  };
  const insert = (s: string) => {
    const el = input.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + s + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + s.length, start + s.length);
    });
  };
  const mentionQuery = text.match(/@([\w.-]*)$/)?.[1];
  const mentionHits = mentionQuery !== undefined ? members.filter((m) => m.name.toLowerCase().startsWith(mentionQuery.toLowerCase()) && !m.me).slice(0, 6) : [];
  const topic = guild.topics?.[channel];

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-5">
          {!title && <Hash className="size-[18px] text-fg-3" />}
          <span className="text-[14.5px] font-semibold">{title ?? channel}</span>
          {topic && (
            <>
              <span className="h-4 w-px bg-line-2" />
              <span className="truncate text-[12.5px] text-fg-3">{topic}</span>
            </>
          )}
          <div className="flex-1" />
          <IconButton label={showMembers ? "Hide members" : "Show members"} active={showMembers} onClick={() => setShowMembers((v) => !v)}>
            <Users className="size-[17px]" />
          </IconButton>
        </header>

        <div className="relative min-h-0 flex-1">
          <div
            ref={scroller}
            onScroll={(e) => {
              const el = e.currentTarget;
              setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
            }}
            className="selectable absolute inset-0 overflow-y-auto pb-4 pt-2"
          >
            {msgs.length ? (
              <>
                <div className="px-5 pb-2 pt-8">
                  <div className="grid size-14 place-items-center rounded-full bg-ink-3 text-fg-2">
                    <Hash className="size-7" />
                  </div>
                  <div className="mt-3 text-[22px] font-bold tracking-tight">Welcome to {label}</div>
                  <div className="text-[13px] text-fg-3">The start of {label} in {guild.name}. Only recent messages load here.</div>
                </div>
                {msgs.map((m, i) => {
                  const prev = msgs[i - 1];
                  const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
                  const grouped = !newDay && !!prev && prev.author === m.author && m.at - prev.at < 5 * 60_000;
                  return (
                    <div key={m.id}>
                      {newDay && (
                        <div className="my-3 flex items-center gap-3 px-5">
                          <span className="h-px flex-1 bg-line" />
                          <span className="text-[11px] font-semibold text-fg-4">{dayLabel(m.at)}</span>
                          <span className="h-px flex-1 bg-line" />
                        </div>
                      )}
                      <Message m={m} grouped={grouped} me={me.name} onQuote={(q) => insert(`> ${q.text.split("\n")[0]}\n`)} />
                    </div>
                  );
                })}
              </>
            ) : (
              <Empty className="h-full" icon={<Hash className="size-5" />} title={`${label} is quiet`} body="Say something to get it going. GIFs and emoji welcome." />
            )}
          </div>
          <AnimatePresence>
            {!atBottom && (
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                onClick={() => {
                  const el = scroller.current;
                  if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
                }}
                className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line-2 bg-ink-3/95 px-3 py-1.5 text-[12px] font-medium shadow-xl glass"
              >
                <ArrowDown className="size-3.5" /> Jump to latest
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {locked ? (
          <div className="shrink-0 px-4 pb-4">
            <div className="rounded-xl border border-line bg-ink-2 px-4 py-3 text-[12.5px] text-fg-3">{locked}</div>
          </div>
        ) : (
        <form
          className="relative shrink-0 px-4 pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <AnimatePresence>
            {mentionHits.length > 0 && (
              <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} className="absolute inset-x-4 bottom-full mb-2 rounded-xl border border-line-2 bg-ink-2 p-1 shadow-2xl">
                <div className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">Members</div>
                {mentionHits.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setText((t) => t.replace(/@([\w.-]*)$/, `@${m.name} `))}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-white/[0.06]"
                  >
                    <Avatar name={m.name} hue={m.hue} src={m.avatar} size={22} /> {m.name}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
          <div className="flex items-end gap-1 rounded-xl border border-line bg-ink-2 px-2 py-1.5 transition-colors focus-within:border-accent/60">
            <IconButton label="Mention someone" onClick={() => insert("@")}>
              <AtSign className="size-[17px]" />
            </IconButton>
            <textarea
              ref={input}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !mentionHits.length) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={`Message ${label}`}
              spellCheck
              className="max-h-[180px] min-h-9 flex-1 resize-none bg-transparent px-1.5 py-2 text-[13.5px] leading-snug outline-none placeholder:text-fg-4"
            />
            <IconButton label="GIFs" active={picker === "gif"} onClick={() => setPicker((p) => (p === "gif" ? null : "gif"))} ref={gifBtn}>
              <ImagePlay className="size-[17px]" />
            </IconButton>
            <IconButton label="Emoji" active={picker === "emoji"} onClick={() => setPicker((p) => (p === "emoji" ? null : "emoji"))} ref={emojiBtn}>
              <Smile className="size-[17px]" />
            </IconButton>
            <button type="submit" aria-label="Send" disabled={!text.trim()} className="grid size-9 place-items-center rounded-lg bg-accent text-accent-ink transition-opacity disabled:opacity-25">
              <SendHorizontal className="size-4" />
            </button>
          </div>
          <div className="mt-1 px-1 text-[10.5px] text-fg-4">Enter to send · Shift+Enter for a new line · **bold**, *italic*, `code`, &gt; quote</div>
          <EmojiPicker open={picker === "emoji"} anchor={emojiBtn} onClose={() => setPicker(null)} onPick={(e) => insert(e)} />
          <GifPicker
            open={picker === "gif"}
            anchor={gifBtn}
            onClose={() => setPicker(null)}
            onPick={(g) => {
              setPicker(null);
              submit(g.url);
            }}
          />
        </form>
        )}
      </div>
      <AnimatePresence initial={false}>{showMembers && <MemberList members={members} />}</AnimatePresence>
    </div>
  );
}
