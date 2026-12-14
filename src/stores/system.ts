import { useEffect, useState } from "react";
import { call, native } from "@/backend/tauri";
import { skipWhileBusy } from "@/lib/timeout";

export interface SystemStats {
  totalMemoryMb: number;
  availableMemoryMb: number;
  cpuThreads: number;
  cpuBrand: string;
  diskFreeMb: number;
  diskTotalMb: number;
  diskMount: string;
  os: string;
  osVersion: string;
  arch: string;
}

let last: SystemStats | null = null;
const subs = new Set<(s: SystemStats) => void>();
let timer = 0;

const poll = skipWhileBusy(async () => {
  try {
    last = await call<SystemStats>("system_stats");
    subs.forEach((f) => f(last!));
  } catch {
    /* stats are decorative; keep the last reading */
  }
});

/** Machine stats, refreshed every 15 s while something is watching. */
export function useSystemStats(): SystemStats | null {
  const [s, setS] = useState(last);
  useEffect(() => {
    if (!native) return;
    subs.add(setS);
    if (subs.size === 1) {
      void poll();
      timer = window.setInterval(() => {
        if (!document.hidden) void poll();
      }, 15_000);
    }
    return () => {
      subs.delete(setS);
      if (!subs.size) window.clearInterval(timer);
    };
  }, []);
  return s;
}
