import { useEffect } from "react";
import { isLive, useHost } from "@/stores/host";

/** Number of worlds hosted from this PC right now. */
export function useHosting(): number {
  const init = useHost((s) => s.init);
  useEffect(() => init(), [init]);
  return useHost((s) => Object.values(s.hosts).filter((h) => isLive(h.state)).length);
}
