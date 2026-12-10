import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  ChevronLeft,
  Coffee,
  Hammer,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, Empty, Progress, Segmented } from "@/components/ui/kit";
import { Drawer } from "@/components/ui/Overlay";
import type { Job, JobKind, Notice } from "@/data/types";
import { runNoticeCta } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, size, timeOfDay } from "@/lib/format";
import { isActive, useJobs } from "@/stores/jobs";
import { go } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/* ------------------------------------------------------------------ shared */

function PanelHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  const close = useUi((s) => s.closePanel);
  return (
    <div className="flex items-start gap-3 border-b border-line px-5 pb-4 pt-4">
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {sub && <div className="mt-0.5 text-[12px] text-fg-3">{sub}</div>}
      </div>
      {actions}
      <IconButton label="Close" kbd="Esc" size="sm" onClick={close}>
        <X className="size-4" />
      </IconButton>
    </div>
  );
}

/* ---------------------------------------------------------------- activity */

const JOB_ICON: Record<JobKind, ReactNode> = {
  install: <ArrowDownToLine className="size-4" />,
  update: <RefreshCw className="size-4" />,
  sync: <Shield className="size-4" />,
  java: <Coffee className="size-4" />,
  backup: <Archive className="size-4" />,
  restore: <RotateCcw className="size-4" />,
  create: <Hammer className="size-4" />,
  launcher: <Sparkles className="size-4" />,
  publish: <ArrowUpFromLine className="size-4" />,
};

function JobRow({ job }: { job: Job }) {
  const { pause, resume, cancel, retry } = useJobs.getState();
  const running = job.state === "running";
  const etaS = running && job.rate > 0 ? Math.max(1, Math.round((1 - job.progress) / job.rate)) : 0;
  const speed = job.rate * job.totalMB;
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="group rounded-xl border border-line bg-ink-2/60 p-3">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg border",
            job.state === "failed" ? "border-bad/30 bg-bad/10 text-bad" : job.state === "done" ? "border-ok/25 bg-ok/10 text-ok" : "border-line-2 bg-ink-3 text-fg-2",
          )}
        >
          {JOB_ICON[job.kind]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-medium">{job.title}</span>
          </div>
          <div className="truncate text-[11.5px] text-fg-3">{job.detail}</div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
          {running && !job.external && (
            <IconButton label="Pause" size="sm" onClick={() => pause(job.id)}>
              <Pause className="size-3.5" />
            </IconButton>
          )}
          {job.state === "paused" && (
            <IconButton label="Resume" size="sm" onClick={() => resume(job.id)}>
              <Play className="size-3.5" />
            </IconButton>
          )}
          {job.state === "failed" && (
            <Button size="xs" variant="secondary" icon={<RotateCcw className="size-3" />} onClick={() => retry(job.id)}>
              Retry
            </Button>
          )}
          {job.state !== "done" && (
            <IconButton label={job.state === "failed" ? "Dismiss" : "Cancel"} size="sm" onClick={() => cancel(job.id)}>
              <X className="size-3.5" />
            </IconButton>
          )}
        </div>
      </div>
      {job.state !== "done" && (
        <div className="mt-3">
          <Progress value={job.progress} tone={job.state === "failed" ? "bad" : job.state === "paused" ? "neutral" : "accent"} indeterminate={job.state === "queued" || (running && !!job.indeterminate)} />
          <div className="mt-1.5 flex justify-between text-[11px] text-fg-3 tabular">
            <span>
              {job.state === "queued"
                ? "Waiting for a free slot"
                : job.state === "paused"
                  ? `Paused at ${Math.round(job.progress * 100)}%`
                  : job.state === "failed"
                    ? <span className="text-bad">{job.error ?? "Something went wrong"}</span>
                    : job.indeterminate
                      ? "Working…"
                      : `${size(job.totalMB * job.progress)} of ${size(job.totalMB)}`}
            </span>
            {running && !job.external && (
              <span>
                {speed.toFixed(1)} MB/s · {etaS < 60 ? `${etaS}s` : `${Math.ceil(etaS / 60)}m`} left
              </span>
            )}
          </div>
        </div>
      )}
      {job.state === "done" && <div className="mt-2 text-[11px] text-fg-3">Finished {ago(job.finishedAt)}</div>}
    </motion.div>
  );
}

function ActivityPanel() {
  const jobs = useJobs((s) => s.jobs);
  const clear = useJobs((s) => s.clearFinished);
  const [filter, setFilter] = useState<"all" | "active" | "failed" | "done">("all");
  const counts = {
    active: jobs.filter(isActive).length,
    failed: jobs.filter((j) => j.state === "failed").length,
    done: jobs.filter((j) => j.state === "done").length,
  };
  const shown = jobs.filter((j) => (filter === "all" ? true : filter === "active" ? isActive(j) : j.state === filter));
  return (
    <>
      <PanelHeader
        title="Activity"
        sub={counts.active ? `${counts.active} in progress${counts.failed ? ` · ${counts.failed} need attention` : ""}` : "Downloads, installs, syncs and backups"}
        actions={
          counts.done > 0 && (
            <Button size="xs" variant="ghost" onClick={clear}>
              Clear finished
            </Button>
          )
        }
      />
      <div className="px-5 pt-3">
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: jobs.length },
            { value: "active", label: "Active", count: counts.active },
            { value: "failed", label: "Failed", count: counts.failed },
            { value: "done", label: "Done", count: counts.done },
          ]}
        />
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-5 pt-3">
        <AnimatePresence initial={false}>
          {shown.map((j) => (
            <JobRow key={j.id} job={j} />
          ))}
        </AnimatePresence>
        {!shown.length && <Empty icon={<ArrowDownToLine className="size-5" />} title="Nothing here" body="Installs, syncs and backups show up here while they run." />}
      </div>
    </>
  );
}

/* ----------------------------------------------------------- notifications */

const NOTICE_ICON: Record<Notice["kind"], ReactNode> = {
  invite: <Shield className="size-4" />,
  update: <RefreshCw className="size-4" />,
  social: <Users className="size-4" />,
  system: <Bell className="size-4" />,
};

function NotificationsPanel() {
  const notices = useSocial((s) => s.notices);
  const markAllRead = useSocial((s) => s.markAllRead);
  const markRead = useSocial((s) => s.markRead);
  const dismiss = useSocial((s) => s.dismissNotice);
  const unread = notices.filter((n) => !n.read).length;
  const today = notices.filter((n) => Date.now() - n.at < 12 * 3600_000);
  const earlier = notices.filter((n) => Date.now() - n.at >= 12 * 3600_000);
  const group = (label: string, list: Notice[]) =>
    list.length > 0 && (
      <div>
        <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">{label}</div>
        <div className="space-y-1.5">
          {list.map((n) => (
            <div
              key={n.id}
              onMouseEnter={() => !n.read && markRead(n.id)}
              className={cn("group relative flex gap-3 rounded-xl border p-3 transition-colors", n.read ? "border-transparent hover:bg-white/[0.03]" : "border-line bg-ink-2/70")}
            >
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", n.read ? "bg-ink-3 text-fg-3" : "bg-accent/12 text-accent")}>{NOTICE_ICON[n.kind]}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium">{n.title}</span>
                  {!n.read && <span className="size-1.5 rounded-full bg-accent" />}
                </div>
                <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{n.body}</div>
                <div className="mt-2 flex items-center gap-2">
                  {n.cta && (
                    <Button size="xs" variant={n.read ? "secondary" : "primary"} onClick={() => runNoticeCta(n.cta!)}>
                      {n.cta.label}
                    </Button>
                  )}
                  <span className="text-[11px] text-fg-4">{ago(n.at)}</span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => dismiss(n.id)}
                className="absolute right-2 top-2 grid size-6 place-items-center rounded-md text-fg-4 opacity-0 transition-opacity hover:bg-white/[0.06] hover:text-fg-2 group-hover:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  return (
    <>
      <PanelHeader
        title="Notifications"
        sub={unread ? `${unread} unread` : "You're all caught up"}
        actions={
          unread > 0 && (
            <Button size="xs" variant="ghost" onClick={markAllRead}>
              Mark all read
            </Button>
          )
        }
      />
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {group("Today", today)}
        {group("Earlier", earlier)}
        {!notices.length && <Empty icon={<Bell className="size-5" />} title="No notifications" />}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- messages */

function Thread({ threadId, onBack }: { threadId: string; onBack: () => void }) {
  const thread = useSocial((s) => s.threads.find((t) => t.id === threadId));
  const friend = useSocial((s) => s.friends.find((f) => f.id === thread?.friendId) ?? s.peers.find((f) => f.id === thread?.friendId));
  const send = useSocial((s) => s.send);
  const readThread = useSocial((s) => s.readThread);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
    if (thread?.unread) readThread(threadId);
  }, [thread?.messages.length, thread?.typing, thread?.unread, readThread, threadId]);
  if (!thread || !friend) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-line px-3 py-2.5">
        <IconButton label="All messages" size="sm" onClick={onBack}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <Avatar name={friend.name} hue={friend.hue} src={friend.avatar} size={30} presence={friend.presence} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium">{friend.name}</div>
          <div className="truncate text-[11.5px] text-fg-3">
            {friend.presence === "playing" && friend.activity ? `Playing ${friend.activity.buildName}` : friend.presence === "offline" ? `Last seen ${ago(friend.lastSeen)}` : friend.presence === "away" ? "Away" : "Online"}
          </div>
        </div>
      </div>
      <div className="selectable flex-1 space-y-1.5 overflow-y-auto px-4 py-4">
        {thread.messages.map((m, i) => {
          const prev = thread.messages[i - 1];
          const gap = !prev || m.at - prev.at > 20 * 60_000;
          return (
            <div key={m.id}>
              {gap && <div className="py-2 text-center text-[10.5px] text-fg-4">{timeOfDay(m.at)}</div>}
              <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
                <span
                  className={cn(
                    "max-w-[78%] rounded-2xl px-3 py-2 text-[13px] leading-snug",
                    m.from === "me" ? "rounded-br-md bg-accent text-accent-ink" : "rounded-bl-md bg-ink-3 text-fg",
                    m.pending && "opacity-60",
                  )}
                >
                  {m.text}
                </span>
              </motion.div>
            </div>
          );
        })}
        {thread.typing && (
          <div className="flex">
            <span className="flex gap-1 rounded-2xl rounded-bl-md bg-ink-3 px-3 py-3">
              {[0, 1, 2].map((i) => (
                <motion.span key={i} className="size-1.5 rounded-full bg-fg-3" animate={{ y: [0, -3, 0] }} transition={{ repeat: Infinity, duration: 0.9, delay: i * 0.15 }} />
              ))}
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <form
        className="flex items-center gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(thread.id, text);
          setText("");
        }}
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Message ${friend.name}`}
          className="h-9 flex-1 rounded-[10px] border border-line bg-ink-2 px-3 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60"
        />
        <IconButton label="Send" kbd="Enter" type="submit" disabled={!text.trim()} className="bg-accent text-accent-ink hover:bg-accent hover:text-accent-ink">
          <Send className="size-4" />
        </IconButton>
      </form>
    </div>
  );
}

function MessagesPanel() {
  const threads = useSocial((s) => s.threads);
  const friends = useSocial((s) => s.friends);
  const peers = useSocial((s) => s.peers);
  const openThread = useSocial((s) => s.openThread);
  const active = useUi((s) => s.dmThread);
  const setActive = useUi((s) => s.setDmThread);
  const sorted = useMemo(
    () => [...threads].sort((a, b) => (b.messages[b.messages.length - 1]?.at ?? 0) - (a.messages[a.messages.length - 1]?.at ?? 0)),
    [threads],
  );
  if (active) return <Thread threadId={active} onBack={() => setActive(null)} />;
  const online = friends.filter((f) => f.presence !== "offline");
  return (
    <>
      <PanelHeader title="Messages" sub="Direct messages with friends" />
      <div className="border-b border-line px-5 py-3">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Online now</div>
        <div className="no-scrollbar flex gap-3 overflow-x-auto">
          {online.map((f) => (
            <button key={f.id} type="button" onClick={() => openThread(f.id)} className="flex w-12 shrink-0 flex-col items-center gap-1">
              <Avatar name={f.name} hue={f.hue} src={f.avatar} size={40} presence={f.presence} />
              <span className="w-full truncate text-center text-[10.5px] text-fg-3">{f.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {sorted.map((t) => {
          const f = friends.find((x) => x.id === t.friendId) ?? peers.find((x) => x.id === t.friendId);
          const last = t.messages[t.messages.length - 1];
          if (!f) return null;
          return (
            <button key={t.id} type="button" onClick={() => openThread(f.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/[0.04]">
              <Avatar name={f.name} hue={f.hue} src={f.avatar} size={38} presence={f.presence} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("text-[13px]", t.unread ? "font-semibold" : "font-medium")}>{f.name}</span>
                  <span className="text-[10.5px] text-fg-4">{last ? ago(last.at) : ""}</span>
                </div>
                <div className={cn("truncate text-[12px]", t.unread ? "text-fg" : "text-fg-3")}>
                  {last ? `${last.from === "me" ? "You: " : ""}${last.text}` : "Say hi"}
                </div>
              </div>
              {t.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[10.5px] font-bold text-accent-ink">{t.unread}</span>}
            </button>
          );
        })}
        <div className="px-3 pt-3">
          <Button size="sm" variant="ghost" className="w-full" icon={<Users className="size-3.5" />} onClick={() => { useUi.getState().closePanel(); go({ to: "friends" }); }}>
            All friends
          </Button>
        </div>
      </div>
    </>
  );
}

export function Panels() {
  const panel = useUi((s) => s.panel);
  const close = useUi((s) => s.closePanel);
  return (
    <Drawer open={panel !== null} onClose={close} label={panel ?? "Panel"} width={400}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={panel} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="flex min-h-0 flex-1 flex-col">
          {panel === "activity" && <ActivityPanel />}
          {panel === "notifications" && <NotificationsPanel />}
          {panel === "messages" && <MessagesPanel />}
        </motion.div>
      </AnimatePresence>
    </Drawer>
  );
}
