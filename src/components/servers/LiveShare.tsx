import { Activity, Gauge, Globe2, Users } from "lucide-react";
import { Chip, Dot } from "@/components/ui/kit";
import type { Server } from "@/data/types";
import { rawServerId } from "@/lib/apiRows";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { usePersonal, usePersonalLive, type LiveSnap } from "@/stores/personalServers";

type Tone = "neutral" | "ok" | "warn" | "bad" | "info";
const liveTone = (s?: string): Tone => (!s ? "neutral" : /run|online/.test(s) ? "ok" : /start|stop(p)?ing|restart/.test(s) ? "warn" : /crash|error|fail/.test(s) ? "bad" : "neutral");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1).replace(/_/g, " ");

export function LiveStats({ snap }: { snap: LiveSnap }) {
  const now = useNow(10_000);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-fg-2">
      <Chip tone={liveTone(snap.state)} icon={<Dot tone={liveTone(snap.state)} pulse={liveTone(snap.state) === "ok"} />} className="h-5">
        {snap.state ? cap(snap.state) : "Live"}
      </Chip>
      <span className="flex items-center gap-1.5 tabular">
        <Users className="size-3.5 text-fg-4" />
        {snap.players}
        {snap.max ? <span className="text-fg-4">/ {snap.max}</span> : null}
      </span>
      {snap.tps !== undefined && (
        <span className={cn("flex items-center gap-1.5 tabular", snap.tps < 15 ? "text-warn" : "")}>
          <Gauge className="size-3.5 text-fg-4" />
          {snap.tps.toFixed(1)} TPS{snap.mspt !== undefined && <span className="text-fg-4"> · {snap.mspt.toFixed(0)} ms</span>}
        </span>
      )}
      {snap.version && <span className="text-fg-3">Minecraft {snap.version}</span>}
      {snap.world && (
        <span className="flex items-center gap-1.5 text-fg-3">
          <Globe2 className="size-3.5 text-fg-4" />
          {snap.world}
        </span>
      )}
      {snap.recordedAt && <span className="text-[11px] text-fg-4">updated {ago(snap.recordedAt, now)}</span>}
    </div>
  );
}

export function EventFeed({ snap, max = 4 }: { snap: LiveSnap; max?: number }) {
  const now = useNow(30_000);
  if (!snap.events.length) return null;
  return (
    <div className="space-y-1">
      {snap.events.slice(0, max).map((e) => (
        <div key={e.id} className="flex items-center gap-2 text-[12px]">
          <Activity className="size-3 shrink-0 text-fg-4" />
          <span className="min-w-0 flex-1 truncate text-fg-2">{e.text}</span>
          <span className="shrink-0 text-[11px] text-fg-4 tabular">{ago(e.at, now)}</span>
        </div>
      ))}
    </div>
  );
}

/** Live share of a personal server in its expanded row (owner: full view; others: the public one). */
export function LiveStrip({ server, owner }: { server: Server; owner: boolean }) {
  const id = rawServerId(server.id);
  usePersonalLive(server.id, owner);
  const snap = usePersonal((s) => s.live[id]);
  if (snap === undefined) return <div className="h-10 animate-pulse rounded-xl bg-ink-2/60" />;
  if (!snap)
    return (
      <div className="text-[12px] text-fg-3">
        {owner ? "No live status yet. Bind the server to a CultAgent node (Servers → Nodes) and it shares who's on, TPS and events here." : "This server doesn't share its live status."}
      </div>
    );
  return (
    <div className="space-y-3">
      <LiveStats snap={snap} />
      {snap.roster.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {snap.roster.slice(0, 12).map((p) => (
            <Chip key={p.key} className="h-5">
              {p.name}
            </Chip>
          ))}
          {snap.roster.length > 12 && <Chip className="h-5">+{snap.roster.length - 12}</Chip>}
        </div>
      )}
      <EventFeed snap={snap} max={3} />
    </div>
  );
}
