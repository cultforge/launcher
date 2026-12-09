import { Lock, Play, Shield, Square } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Chip, Dot, Progress } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { clock } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { useSession } from "@/stores/session";

export function StatusChip({ build }: { build: Build }) {
  const job = useBuildJob(build.id);
  switch (build.status) {
    case "ready":
      return (
        <Chip tone="ok" icon={<Dot tone="ok" />}>
          Ready
        </Chip>
      );
    case "update":
      return <Chip tone="info">Updates available</Chip>;
    case "drift":
      return <Chip tone="warn">Needs repair</Chip>;
    case "syncing":
      return (
        <Chip tone="accent" icon={<Spinner className="size-3" />}>
          Syncing {job ? `${Math.round(job.progress * 100)}%` : ""}
        </Chip>
      );
    case "installing":
      return (
        <Chip tone="accent" icon={<Spinner className="size-3" />}>
          Installing {job ? `${Math.round(job.progress * 100)}%` : ""}
        </Chip>
      );
  }
}

export function GuildBadge({ build, className }: { build: Build; className?: string }) {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === build.guildId));
  if (build.kind !== "guild") return null;
  return (
    <Chip className={className} icon={<Shield className="size-3" />}>
      {guild?.name ?? "Guild"}
    </Chip>
  );
}

/** The one Play button. Knows about running sessions, syncs and installs. */
export function PlayButton({ build, size = "xl", className }: { build: Build; size?: "lg" | "xl"; className?: string }) {
  const phase = useSession((s) => s.phase);
  const runningId = useSession((s) => s.buildId);
  const startedAt = useSession((s) => s.startedAt);
  const launch = useSession((s) => s.launch);
  const stop = useSession((s) => s.stop);
  const job = useBuildJob(build.id);
  const now = useNow(1000);
  const isThis = runningId === build.id && phase !== "idle";
  const busy = build.status === "installing" || build.status === "syncing";

  if (isThis) {
    return (
      <Button
        size={size}
        variant="secondary"
        className={cn("min-w-[200px] border-ok/30 bg-ok/10 text-ok hover:bg-ok/15", className)}
        icon={phase === "running" ? <Square className="size-4 fill-current" /> : <Spinner className="size-4" />}
        onClick={phase === "running" ? stop : undefined}
      >
        {phase === "running" ? `Playing · ${clock(now - startedAt)}` : phase === "launching" ? "Launching…" : "Stopping…"}
      </Button>
    );
  }
  if (busy) {
    return (
      <div className={cn("min-w-[220px]", className)}>
        <Button size={size} variant="secondary" disabled className="w-full" icon={<Spinner className="size-4" />}>
          {build.status === "syncing" ? "Syncing" : "Installing"} {job ? `${Math.round(job.progress * 100)}%` : ""}
        </Button>
        <Progress value={job?.progress ?? 0} className="mt-2 h-1" />
      </div>
    );
  }
  const other = phase !== "idle";
  return (
    <Button
      size={size}
      variant="primary"
      disabled={other}
      className={cn("min-w-[200px]", className)}
      icon={other ? <Lock className="size-4" /> : <Play className="size-5 fill-current" />}
      iconRight={!other && size === "xl" ? <Kbd className="ml-1 border-black/15 bg-black/10 text-accent-ink/70">Ctrl ↵</Kbd> : undefined}
      onClick={() => launch(build.id)}
      title={other ? "Another game is running" : undefined}
    >
      {other ? "Game running" : build.status === "drift" ? "Repair & play" : "Play"}
    </Button>
  );
}
