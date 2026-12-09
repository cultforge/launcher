/**
 * Who is looking at your space right now, for the "watching eyes" in its
 * corner. On the desktop this comes from the LAN lobby: a launcher that
 * opens your space says so in its beacon. The browser preview simulates a
 * visitor or two dropping by.
 */
import { useEffect, useState } from "react";
import { native } from "@/backend/tauri";
import { useSocial } from "@/stores/social";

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
  const friends = useSocial((s) => s.friends);
  const [, bump] = useState(0);
  const [mock, setMock] = useState<Viewer[]>([]);

  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);

  useEffect(() => {
    if (native || !active) return;
    const online = friends.filter((f) => f.presence !== "offline");
    if (!online.length) return;
    let i = 0;
    const tick = () => {
      i++;
      // Someone drops in after a few seconds; a second visitor comes and goes.
      const n = i === 1 ? 1 : i % 3 === 0 ? 2 : 1;
      setMock(online.slice(i % online.length, (i % online.length) + n).map((f) => ({ id: f.id, name: f.name })));
    };
    const first = window.setTimeout(tick, 3500);
    const loop = window.setInterval(tick, 18_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(loop);
    };
  }, [active, friends]);

  if (!active) return [];
  return native ? (lanSource?.() ?? []) : mock;
}
