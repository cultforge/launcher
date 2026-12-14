import { useEffect } from "react";
import { Power } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import type { Server } from "@/data/types";
import { cn } from "@/lib/cn";
import { loadPower, startGuildServer, useGuildPower } from "@/stores/guildPower";
import { useServers } from "@/stores/servers";

/**
 * Start for a guild server a CultAgent hosts, or why it can't be started right now.
 * Renders nothing when there's nothing for this user to do (no agent host, or running and
 * Start isn't theirs).
 */
export function GuildStart({ server, className }: { server: Server; className?: string }) {
  const p = useGuildPower((s) => s.power[server.id]);
  const busy = useGuildPower((s) => !!s.busy[server.id]);
  const sid = server.id;
  const status = server.status;
  useEffect(() => {
    const s = useServers.getState().servers.find((x) => x.id === sid);
    if (s) void loadPower(s);
  }, [sid, status]);
  if (!p || p.reason === "no_host") return null;
  const note = (tone: "fg" | "warn" | "ok", text: string) => <span className={cn("text-[11.5px]", tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "text-fg-3", className)}>{text}</span>;
  if (p.canStart) {
    return (
      <Button size="sm" variant="secondary" loading={busy} icon={<Power className="size-3.5" />} onClick={() => void startGuildServer(server)} className={className}>
        Start server
      </Button>
    );
  }
  switch (p.reason) {
    case "starting":
      return (
        <span className={cn("flex items-center gap-1.5 text-[11.5px] text-warn", className)}>
          <Spinner className="size-3.5" /> Starting…
        </span>
      );
    case "running":
      return status === "offline" ? note("ok", "Running, still coming online") : null;
    case "node_offline":
      return note("fg", "Host PC is offline");
    case "eula_required":
      return note("warn", p.canControl ? "Accept the Minecraft EULA in the agent panel to start it" : "Needs the Minecraft EULA accepted. Ask the guild owner.");
    case "disabled":
      return status === "offline" ? note("fg", "The guild turned off Start for members") : null;
    default:
      return null;
  }
}
