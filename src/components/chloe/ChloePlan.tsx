import type { ReactNode } from "react";
import { motion } from "motion/react";
import {
  Ban,
  Check,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  Hourglass,
  ListChecks,
  LoaderCircle,
  SkipForward,
  X,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import {
  confirmAction,
  denyAction,
  sendToChloe,
  useChloe,
  type ChloePlan,
  type ChloeStepStatus,
} from "@/stores/chloe";

const STEP: Record<
  ChloeStepStatus,
  { icon: ReactNode; text: string; tone: string }
> = {
  done: {
    icon: <CircleCheck className="size-3.5" />,
    text: "done",
    tone: "text-ok",
  },
  running: {
    icon: <LoaderCircle className="size-3.5 animate-spin" />,
    text: "running",
    tone: "text-accent",
  },
  waiting: {
    icon: <Hourglass className="size-3.5" />,
    text: "waiting for your OK",
    tone: "text-warn",
  },
  input: {
    icon: <CircleDot className="size-3.5" />,
    text: "waiting for your answer",
    tone: "text-accent",
  },
  pending: {
    icon: <CircleDashed className="size-3.5" />,
    text: "to do",
    tone: "text-fg-4",
  },
  skipped: {
    icon: <SkipForward className="size-3.5" />,
    text: "skipped",
    tone: "text-fg-4",
  },
  failed: {
    icon: <CircleX className="size-3.5" />,
    text: "failed",
    tone: "text-bad",
  },
  denied: {
    icon: <Ban className="size-3.5" />,
    text: "you said no",
    tone: "text-fg-4",
  },
};

const PLAN_STATUS: Record<string, string> = {
  done: "Finished",
  failed: "Stopped",
  cancelled: "Cancelled",
  waiting: "Needs your OK",
  input: "Needs your answer",
  running: "Working",
};

/** A multi-step plan: each step with its status. */
export function PlanCard({ plan }: { plan: ChloePlan }) {
  const done = plan.steps.filter(
    (s) =>
      s.status === "done" || s.status === "skipped" || s.status === "denied",
  ).length;
  const total = plan.steps.length || 1;
  return (
    <div
      className="mt-2 rounded-xl border border-line bg-black/40 p-2.5"
      aria-label={`Plan: ${plan.title}`}
    >
      <div className="flex items-center gap-2 text-[11.5px]">
        <ListChecks className="size-3.5 text-fg-3" />
        <span className="min-w-0 flex-1 truncate font-medium text-fg-2">
          {plan.title}
        </span>
        <span className="text-fg-4">
          {PLAN_STATUS[plan.status] ?? plan.status}
        </span>
      </div>
      <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="h-full rounded-full bg-accent"
          initial={false}
          animate={{ width: `${Math.round((done / total) * 100)}%` }}
          transition={{ duration: 0.35, ease: "easeOut" }}
        />
      </div>
      <ol className="mt-2 space-y-1">
        {plan.steps.map((s, i) => {
          const st = STEP[s.status];
          const live =
            s.status === "waiting" ||
            s.status === "input" ||
            s.status === "running";
          return (
            <li key={s.id || i} className="flex items-start gap-2 text-[12px]">
              <span className={cn("mt-[1px] shrink-0", st.tone)}>
                {st.icon}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1",
                  s.status === "pending" ||
                    s.status === "skipped" ||
                    s.status === "denied"
                    ? "text-fg-3"
                    : "text-fg-2",
                  live && "text-fg",
                )}
              >
                {s.label}
                {s.note ? <span className="text-fg-4"> · {s.note}</span> : null}
              </span>
              <span
                className={cn(
                  "shrink-0 text-[10.5px]",
                  live ? st.tone : "text-fg-4",
                )}
              >
                {st.text}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Confirm/deny right in the chat while the action still waits in the inbox. */
export function InlineConfirm({ actionId }: { actionId: string }) {
  const waiting = useChloe((s) => s.actions.some((a) => a.id === actionId));
  const risk = useChloe(
    (s) => s.actions.find((a) => a.id === actionId)?.risk ?? "",
  );
  const busy = useChloe((s) => s.busy.includes(actionId));
  if (!waiting) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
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
        onClick={() => void confirmAction(actionId)}
      >
        {risk === "launcher" ? "Do it on this PC" : "Do it"}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        icon={<X className="size-3.5" />}
        disabled={busy}
        onClick={() => void denyAction(actionId)}
      >
        No thanks
      </Button>
    </div>
  );
}

/** Quick replies under Chloe's latest message. */
export function QuickReplies({ items }: { items: string[] }) {
  const sending = useChloe((s) => s.sending);
  if (!items.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5 pl-[34px]">
      {items.map((s) => (
        <button
          key={s}
          type="button"
          disabled={sending}
          onClick={() => void sendToChloe(s)}
          className="rounded-full border border-line-2 px-2.5 py-1 text-[11.5px] text-fg-2 transition-colors hover:border-accent/40 hover:text-fg disabled:opacity-50"
        >
          {s}
        </button>
      ))}
    </div>
  );
}
