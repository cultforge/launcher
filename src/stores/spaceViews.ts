/**
 * Who is looking at your space right now, for the "watching eyes" in its
 * corner. On the desktop this comes from the LAN lobby: a launcher that
 * opens your space says so in its beacon.
 */
import { useEffect, useState } from "react";

export interface Viewer {
  id: string;
  name: string;
}

type Source = () => Viewer[];
let lanSource: Source | null = null;
const listeners = new Set<() => void>();

/** The lobby registers itself here so this file doesn't depend on it. */
export function setViewerSource(src: Source | null) {
  lanSource = src;
  listeners.forEach((l) => l());
}
export function notifyViewers() {
  listeners.forEach((l) => l());
}

export function useSpaceViewers(active: boolean): Viewer[] {
  const [, bump] = useState(0);

  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);

  if (!active) return [];
  return lanSource?.() ?? [];
}
