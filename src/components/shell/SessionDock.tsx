import { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Copy, Square, Terminal } from "lucide-react";
import { Cover } from "@/components/ui/Art";
import { Button, HoldButton, Spinner } from "@/components/ui/Button";
import { Sparkline } from "@/components/ui/Charts";
import { Chip, Segmented } from "@/components/ui/kit";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { clock, timeOfDay } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { LAUNCH_STEPS, useSession, type LogLine } from "@/stores/session";
import { useUi } from "@/stores/ui";

const LEVEL_TONE: Record<LogLine["level"], string> = { INFO: "text-fg-3", WARN: "text-warn", ERROR: "text-bad" };

function LogConsole() {
  const logs = useSession((s) => s.logs);
  const level = useUi((s) => s.prefs.consoleLevel);
  const setLevel = (v: "all" | "warn") => useUi.getState().setPref("consoleLevel", v);
  const ref = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => (level === "all" ? logs : logs.filter((l) => l.level !== "INFO")), [logs, level]);
  useEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight;
  }, [shown]);
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 260, opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-b border-line">
      <div className="flex h-10 items-center gap-2 px-3">
        <Terminal className="size-3.5 text-fg-3" />
        <span className="text-[12px] font-medium">Game log</span>
        <span className="text-[11px] text-fg-4">latest.log</span>
        <div className="flex-1" />
        <Segmented
          size="sm"
          value={level}
          onChange={setLevel}
          options={[
            { value: "all", label: "All" },
            { value: "warn", label: "Warnings", count: logs.filter((l) => l.level !== "INFO").length },
          ]}
        />
        <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(logs.map((l) => `[${timeOfDay(l.t)}] [${l.thread}/${l.level}] ${l.msg}`).join("\n"), "Log copied")}>
          Copy
        </Button>
      </div>
      <div ref={ref} className="selectable h-[218px] overflow-y-auto px-3 pb-3 font-mono text-[11.5px] leading-[1.7]">
        {shown.map((l) => (
          <div key={l.id} className="flex gap-3 whitespace-pre-wrap">
            <span className="shrink-0 text-fg-4 tabular">{timeOfDay(l.t)}</span>
            <span className={cn("w-11 shrink-0", LEVEL_TONE[l.level])}>{l.level}</span>
            <span className="text-fg-2">
              <span className="text-fg-4">[{l.thread}] </span>
              {l.msg}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export function SessionDock() {
  const s = useSession();
  const build = useApp((st) => st.builds.find((b) => b.id === s.buildId));
  const now = useNow(1000);
  const visible = s.phase !== "idle" && !!build;
  const memNow = s.mem[s.mem.length - 1] ?? 0;
  const cap = (build?.memoryMB ?? 6144) / 1024;

  return (
    <AnimatePresence>
      {visible && build && (
        <motion.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}
          className="absolute bottom-5 left-1/2 z-40 w-[min(820px,calc(100%-48px))] -translate-x-1/2"
        >
          <div className="relative overflow-hidden rounded-2xl border border-line-2 bg-ink-1/95 shadow-[0_30px_80px_-10px_rgb(0_0_0/0.95),0_0_0_1px_rgb(0_0_0)] glass">
            <AnimatePresence initial={false}>{s.logsOpen && <LogConsole />}</AnimatePresence>
            <div className="flex items-center gap-4 p-2.5 pr-3">
              <Cover hues={build.hues} seed={build.id} className="size-12 shrink-0 rounded-xl" markClassName="h-[90%] right-[-4%]" fade={false} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13.5px] font-semibold">{build.name}</span>
                  {s.phase === "running" && (
                    <Chip tone="ok" className="h-5">
                      <span className="size-1.5 rounded-full bg-ok animate-breathe" /> Running
                    </Chip>
                  )}
                  {s.phase === "launching" && <Chip tone="accent" className="h-5">Launching</Chip>}
                  {s.phase === "stopping" && <Chip className="h-5">Stopping</Chip>}
                </div>
                {s.phase === "launching" ? (
                  <div className="mt-1 flex items-center gap-3 text-[12px]">
                    {LAUNCH_STEPS.map((st, i) => (
                      <span key={st} className={cn("flex items-center gap-1.5", i < s.step ? "text-ok" : i === s.step ? "text-fg" : "text-fg-4")}>
                        {i < s.step ? <Check className="size-3" /> : i === s.step ? <Spinner className="size-3" /> : <span className="size-1 rounded-full bg-current" />}
                        {st}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="mt-0.5 flex items-center gap-2 text-[12px] text-fg-3 tabular">
                    <span className="font-medium text-fg-2">{s.phase === "running" ? clock(now - s.startedAt) : "--:--"}</span>
                    <span>·</span>
                    <span>{s.server ?? "Singleplayer"}</span>
                    <span>·</span>
                    {s.stats ? (
                      <>
                        <span>
                          {memNow.toFixed(1)} / {cap} GB
                        </span>
                        <span>·</span>
                        <span>{s.fps} FPS</span>
                      </>
                    ) : (
                      <span>{cap} GB max</span>
                    )}
                  </div>
                )}
              </div>
              {s.phase === "running" && s.stats && <Sparkline data={s.mem} max={cap} width={120} height={32} className="hidden md:block" />}
              <Button
                size="sm"
                variant={s.logsOpen ? "secondary" : "ghost"}
                icon={s.logsOpen ? <ChevronDown className="size-3.5" /> : <Terminal className="size-3.5" />}
                onClick={s.toggleLogs}
              >
                Logs
              </Button>
              <HoldButton size="sm" icon={<Square className="size-3 fill-current" />} onConfirm={s.stop} disabled={s.phase === "stopping"} title="Hold to stop the game">
                Hold to stop
              </HoldButton>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
