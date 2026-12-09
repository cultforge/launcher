import { useEffect, useState } from "react";
import { call, native } from "@/backend/tauri";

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

const SAMPLE: SystemStats = {
  totalMemoryMb: 32_768,
  availableMemoryMb: 18_840,
  cpuThreads: 16,
  cpuBrand: "Sample CPU",
  diskFreeMb: 412_000,
  diskTotalMb: 953_000,
  diskMount: "C:\\",
  os: "Preview",
  osVersion: "",
  arch: "x86_64",
};

let last: SystemStats | null = native ? null : SAMPLE;
const subs = new Set<(s: SystemStats) => void>();
let timer = 0;

async function poll() {
  try {
    last = await call<SystemStats>("system_stats");
    subs.forEach((f) => f(last!));
  } catch {
    /* stats are decorative; keep the last reading */
  }
}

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
