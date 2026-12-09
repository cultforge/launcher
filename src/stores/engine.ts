import { useJobs } from "./jobs";
import { useServers } from "./servers";
import { useSession } from "./session";

/**
 * Drives the simulated backend: job progress, the game session and server
 * pings. Replace with sidecar events when the native layer is wired up.
 */
export function startEngine(): () => void {
  let last = performance.now();
  let acc = 0;
  const id = window.setInterval(() => {
    const now = performance.now();
    const dt = Math.min(1, (now - last) / 1000);
    last = now;
    useJobs.getState().tick(dt);
    useSession.getState().tick(dt);
    acc += dt;
    if (acc > 3) {
      acc = 0;
      useServers.getState().jitter();
    }
  }, 200);
  return () => window.clearInterval(id);
}
