import { ArrowDownToLine, Lock, Play, Shield, Square } from "lucide-react";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { updateReason, useGuildUpdate } from "@/lib/guildBuild";
import { useApp } from "@/stores/app";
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
    <Tooltip label="Managed by the guild: its mods are added and removed by the guild">
      <Chip className={className} icon={<Shield className="size-3" />}>
        From {guild?.name ?? "your guild"} <Lock className="size-2.5 opacity-70" />
      </Chip>
    </Tooltip>
  );
}

/** "Update" chip for guild builds that are behind their release or missing files. */
export function GuildUpdateChip({ build, className }: { build: Build; className?: string }) {
  const u = useGuildUpdate(build);
  if (!u.needed || build.status === "syncing" || build.status === "installing") return null;
  return (
    <Tooltip label={updateReason(u)}>
      <Chip tone="info" className={className} icon={<ArrowDownToLine className="size-3" />}>
        {u.behind && u.release ? `Update ${u.release.version}` : "Update"}
      </Chip>
    </Tooltip>
  );
}

/** Fetch the guild release (a new version, or files missing on this PC). */
export function GuildUpdateButton({ build, size = "xl", className }: { build: Build; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const u = useGuildUpdate(build);
  const sync = useApp((s) => s.syncBuild);
  if (!u.needed) return null;
  const label = u.behind && u.release ? `Update to ${u.release.version}` : u.missing ? `Get ${u.missing} missing ${u.missing === 1 ? "file" : "files"}` : "Repair files";
  return (
    <Button size={size} variant="primary" className={cn("min-w-[200px]", className)} icon={<ArrowDownToLine className="size-4" />} onClick={() => sync(build.id)} title={updateReason(u)}>
      {label}
    </Button>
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
  const update = useGuildUpdate(build);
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
  if (update.needed && !other) {
    // Guild changed the build (new release) or files are missing here: update first.
    return (
      <div className={cn("flex items-center gap-2", className)}>
        <GuildUpdateButton build={build} size={size} className="min-w-[200px] flex-1" />
        <IconButton label="Play without updating" side="top" onClick={() => launch(build.id)}>
          <Play className="size-4" />
        </IconButton>
      </div>
    );
  }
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
