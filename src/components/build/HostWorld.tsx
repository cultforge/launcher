/**
 * Host a build's world as a local dedicated server: the "Host" button on a
 * world card, its modal (settings → live console) and a compact live badge.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip, Dot } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import type { Build, World } from "@/data/types";
import { plural } from "@/lib/format";
import { isLive, useHost, worldFolder } from "@/stores/host";
import { HostConsole } from "./host/HostConsole";
import { HostSetup } from "./host/HostSetup";

function useHostInit() {
  const init = useHost((s) => s.init);
  useEffect(() => init(), [init]);
}

/** Small world-card button: opens the host modal; shows a live dot while hosted. */
export function HostWorldButton({ build, world }: { build: Build; world: World }) {
  useHostInit();
  const [open, setOpen] = useState(false);
  const host = useHost((s) => s.hosts[build.id]);
  const live = !!host && isLive(host.state) && host.worldName === worldFolder(world);
  return (
    <>
      <Button
        size="xs"
        variant="ghost"
        className={live ? "text-accent hover:text-accent" : undefined}
        icon={live ? <Dot tone="accent" pulse className="mx-0.5" /> : <Radio className="size-3" />}
        onClick={() => setOpen(true)}
        title={live ? `Hosting on port ${host.port}` : "Run this world as a server for friends"}
      >
        {live ? (host.state === "running" ? `Hosting · ${host.players.length}` : "Hosting") : "Host"}
      </Button>
      <HostWorldModal open={open} onClose={() => setOpen(false)} build={build} world={world} />
    </>
  );
}

export function HostWorldModal({ open, onClose, build, world }: { open: boolean; onClose: () => void; build: Build; world: World }) {
  const host = useHost((s) => s.hosts[build.id]);
  const folder = worldFolder(world);
  const mine = !!host && host.worldName === folder;
  // Show the console while this world is hosted, or after it stopped until the user goes back.
  const [editing, setEditing] = useState(false);
  const showConsole = mine && (isLive(host.state) || !editing);
  const other = host && !mine && isLive(host.state) ? host.worldName : null;

  return (
    <Modal open={open} onClose={onClose} label={`Host ${world.name}`} className="max-w-[880px]">
      <ModalHeader
        title={
          <span className="flex items-center gap-2">
            <Radio className="size-4 text-fg-3" />
            Host {world.name}
          </span>
        }
        sub={showConsole ? `${build.name} · Minecraft ${build.mc}` : "Run this world as a server so friends can join. It stays on your PC and runs in place."}
        onClose={onClose}
      />
      <AnimatePresence mode="wait" initial={false}>
        {showConsole ? (
          <motion.div key="console" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }}>
            <HostConsole build={build} world={world} host={host} onEdit={() => setEditing(true)} />
          </motion.div>
        ) : (
          <motion.div key="setup" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.18 }}>
            <HostSetup build={build} world={world} busyWith={other} onStarted={() => setEditing(false)} onCancel={onClose} />
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}

/** Compact live indicator for a build: state and player count. Renders nothing when idle. */
export function HostedBadge({ buildId, className }: { buildId: string; className?: string }) {
  useHostInit();
  const host = useHost((s) => s.hosts[buildId]);
  if (!host || !isLive(host.state)) return null;
  const label =
    host.state === "running" ? `Hosting · ${plural(host.players.length, "player")}` : host.state === "stopping" ? "Stopping server" : "Starting server";
  return (
    <span title={`${host.worldName} · port ${host.port}`} className={className}>
      <Chip tone={host.state === "running" ? "accent" : "warn"} icon={<Dot tone={host.state === "running" ? "accent" : "warn"} pulse={host.state === "running"} />}>
        {label}
      </Chip>
    </span>
  );
}
