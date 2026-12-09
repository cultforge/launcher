/**
 * Home card for the LAN lobby: faces with state dots, a count, "Open lobby".
 * The status tray count is `useLobbyCount()` in `@/stores/lobby` (launchers
 * whose beacons arrive right now), next to `useHosting` in stores/hostingTray.
 */
import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, Eye, Users } from "lucide-react";
import { Widget } from "@/components/home/Widgets";
import { Button } from "@/components/ui/Button";
import { Dot } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useLobby } from "@/stores/lobby";
import { go } from "@/stores/nav";
import { FaceTile } from "./FaceTile";
import { PEER_STATE } from "./peerState";

const MAX_FACES = 7;

export function LobbyWidget({ className }: { className?: string }) {
  const init = useLobby((s) => s.init);
  useEffect(() => init(), [init]);
  const enabled = useLobby((s) => s.enabled);
  const running = useLobby((s) => s.running);
  const peers = useLobby((s) => s.peers);
  const setEnabled = useLobby((s) => s.setEnabled);
  const open = () => go({ to: "servers", tab: "lobby" });

  const visible = enabled && running;
  const here = visible ? peers.filter((p) => p.state === "online" || p.state === "one-way").length : 0;
  const trouble = visible ? peers.filter((p) => p.state === "one-way" || p.state === "unreachable").length : 0;
  const hosting = visible ? peers.filter((p) => p.hosting && p.state !== "unreachable").length : 0;
  const shown = visible ? peers.slice(0, MAX_FACES) : [];

  return (
    <Widget
      title="LAN lobby"
      icon={<Users className="size-3.5" />}
      className={className}
      action={
        visible ? (
          <span className="text-[12px] text-fg-3 tabular">{here} nearby</span>
        ) : (
          <span className="text-[12px] text-fg-4">Hidden</span>
        )
      }
    >
      {visible ? (
        <>
          <div className="flex min-h-[44px] items-center gap-2">
            <AnimatePresence initial={false}>
              {shown.map((p) => (
                <motion.span key={p.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  <Tooltip label={`${p.name} · ${PEER_STATE[p.state].label}${p.hosting ? ` · hosting ${p.hosting.world}` : ""}`} side="top">
                    <span className="relative inline-block">
                      <FaceTile face={p.face} size={40} dim={p.state === "unreachable" || p.state === "quiet"} />
                      <span className="absolute -bottom-1 -right-1 grid size-3.5 place-items-center rounded-full bg-ink-1">
                        <Dot tone={PEER_STATE[p.state].tone} />
                      </span>
                    </span>
                  </Tooltip>
                </motion.span>
              ))}
            </AnimatePresence>
            {peers.length > MAX_FACES && <span className="text-[12px] text-fg-3 tabular">+{peers.length - MAX_FACES}</span>}
            {!peers.length && (
              <span className="flex items-center gap-2 text-[12.5px] text-fg-3">
                <Dot tone="accent" className="animate-breathe" />
                Looking for launchers…
              </span>
            )}
          </div>
          <div className={cn("mt-3 text-[12px] text-fg-3", !peers.length && "invisible")}>
            {hosting ? `${hosting} hosting a world` : "Nobody is hosting"}
            {trouble ? <span className="text-warn"> · {trouble} with connection trouble</span> : null}
          </div>
          <div className="mt-auto pt-4">
            <Button size="sm" variant="secondary" iconRight={<ChevronRight className="size-3.5" />} onClick={open}>
              Open lobby
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[12.5px] leading-relaxed text-fg-3">See who else runs CultForge on your network, who you can reach, and join their worlds.</p>
          <div className="mt-auto flex items-center gap-2 pt-4">
            <Button size="sm" variant="primary" icon={<Eye className="size-3.5" />} onClick={() => void setEnabled(true)}>
              Go visible
            </Button>
            <Button size="sm" variant="ghost" onClick={open}>
              Open lobby
            </Button>
          </div>
        </>
      )}
    </Widget>
  );
}
