/**
 * The join address of a server hosted by CultAgent: the agent reports it (its
 * playit tunnel), so it is shown read-only, with which node and when.
 */
import { useEffect } from "react";
import { Cpu } from "lucide-react";
import { native } from "@/backend/tauri";
import { Mono, RelTime } from "@/components/adminkit/bits";
import { loadNodes, useAgents } from "@/stores/agentsLive";

export function AgentAddress({ nodeId, address, tunnel, at, fallback }: { nodeId?: string; address: string; tunnel: boolean; at?: number; fallback: boolean }) {
  const name = useAgents((s) => s.nodes.find((n) => n.id === nodeId)?.name) ?? "its CultAgent node";
  useEffect(() => {
    const s = useAgents.getState();
    if (native && !s.loaded && !s.loading) void loadNodes();
  }, []);
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-line bg-ink-2/60 px-3 py-2 text-[12px]">
      <Cpu className="mt-0.5 size-3.5 shrink-0 text-info" />
      {tunnel ? (
        <div className="min-w-0">
          <Mono className="block truncate text-[12.5px] text-fg">{address}</Mono>
          <div className="text-fg-3">
            From CultAgent {name}, updated <RelTime at={at} />
          </div>
        </div>
      ) : (
        <div className="text-fg-3">
          Waiting for {name} to report its address. {fallback ? "Until then players use the fallback address." : "Players can't join until then."}
        </div>
      )}
    </div>
  );
}
