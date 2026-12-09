import { create } from "zustand";
import { native } from "@/backend/tauri";
import { hours } from "@/lib/format";
import { useApp } from "./app";
import * as desk from "./native";
import { toast, useUi } from "./ui";

export type Phase = "idle" | "launching" | "running" | "stopping";

export interface LogLine {
  id: number;
  t: number;
  level: "INFO" | "WARN" | "ERROR";
  thread: string;
  msg: string;
}

export const LAUNCH_STEPS = ["Verifying files", "Preparing Java", "Starting Minecraft"];

const CHATTER: [LogLine["level"], string, string][] = [
  ["INFO", "Server thread", "Saving chunks for level 'ServerLevel[world]'/minecraft:overworld"],
  ["INFO", "Render thread", "Reloading ResourceManager: vanilla, fabric, mod_resources"],
  ["INFO", "Server thread", "Nova has made the advancement [Hot Stuff]"],
  ["WARN", "Render thread", "Missing sound for event: minecraft:item.goat_horn.play"],
  ["INFO", "Render thread", "Loaded 2048 recipes"],
  ["INFO", "Server thread", "Autosave complete in 184 ms"],
  ["INFO", "Render thread", "[Sodium] Chunk build pool resized to 6 threads"],
  ["WARN", "Server thread", "Can't keep up! Is the server overloaded? Running 2104ms or 42 ticks behind"],
  ["INFO", "Render thread", "Connecting to smp.ashenorder.gg, 25565"],
  ["INFO", "Server thread", "Preparing spawn area: 84%"],
];

let lineId = 0;
const line = (level: LogLine["level"], thread: string, msg: string): LogLine => ({ id: ++lineId, t: Date.now(), level, thread, msg });

interface SessionState {
  phase: Phase;
  buildId: string | null;
  server: string | null;
  startedAt: number;
  step: number;
  stepT: number;
  logs: LogLine[];
  mem: number[];
  fps: number;
  logsOpen: boolean;
  /** RAM/FPS are only simulated; the real game doesn't report them yet. */
  stats: boolean;
  /** `address` (host:port) connects straight to that server once the game is up. */
  launch: (buildId: string, server?: string, address?: string) => boolean;
  stop: () => void;
  tick: (dt: number) => void;
  toggleLogs: () => void;
}

export const useSession = create<SessionState>()((set, get) => ({
  phase: "idle",
  buildId: null,
  server: null,
  startedAt: 0,
  step: 0,
  stepT: 0,
  logs: [],
  mem: [],
  fps: 0,
  logsOpen: false,
  stats: !native,

  launch: (buildId, server, address) => {
    const s = get();
    const build = useApp.getState().builds.find((b) => b.id === buildId);
    if (!build) return false;
    if (s.phase !== "idle") {
      const running = useApp.getState().builds.find((b) => b.id === s.buildId);
      toast({ title: `${running?.name ?? "Minecraft"} is still running`, body: "Stop it from the session bar first.", tone: "warn" });
      return false;
    }
    if (build.status === "installing" || build.status === "syncing") {
      toast({
        title: `${build.name} is still ${build.status === "syncing" ? "syncing" : "installing"}`,
        body: "It will be ready to play when the download finishes.",
        tone: "warn",
        action: { label: "Show progress", run: () => useUi.getState().openPanel("activity") },
      });
      return false;
    }
    useApp.getState().select(buildId);
    set({
      phase: "launching",
      buildId,
      server: server ?? null,
      step: 0,
      stepT: 0,
      mem: [],
      fps: 0,
      logs: [
        line("INFO", "main", `Launching ${build.name} · Minecraft ${build.mc} · Java ${build.java}`),
        line("INFO", "main", `Memory ${build.memoryMB / 1024} GB · ${build.jvmArgs || "default JVM arguments"}`),
      ],
    });
    if (native) void desk.launch(buildId, address);
    return true;
  },

  stop: () => {
    const s = get();
    if (s.phase !== "running" && s.phase !== "launching") return;
    if (native) return void desk.stop();
    const buildId = s.buildId;
    const minutes = s.phase === "running" ? Math.max(1, Math.round((Date.now() - s.startedAt) / 60_000)) : 0;
    set({ phase: "stopping", logs: [...s.logs, line("INFO", "Render thread", "Stopping!")] });
    window.setTimeout(() => {
      set({ phase: "idle", buildId: null, server: null, logsOpen: false });
      if (buildId && minutes > 0) {
        useApp.getState().addSession(buildId, minutes, s.server ?? undefined);
        toast({ title: `Session saved · ${hours(minutes)}`, tone: "ok" });
      }
    }, 650);
  },

  tick: (dt) => {
    if (native) return;
    const s = get();
    if (s.phase === "launching") {
      const stepT = s.stepT + dt;
      if (stepT < 0.95) {
        set({ stepT });
        return;
      }
      const step = s.step + 1;
      const msgs = ["Verified 1,204 files against their hashes", "Using managed Java runtime", "Setting user: Nova"];
      const logs = [...s.logs, line("INFO", "main", msgs[s.step] ?? "")];
      if (step >= LAUNCH_STEPS.length) {
        set({ phase: "running", step, stepT: 0, startedAt: Date.now(), logs: [...logs, line("INFO", "Render thread", "Backend library: LWJGL version 3.3.3")] });
        const build = useApp.getState().builds.find((b) => b.id === s.buildId);
        const after = build?.afterLaunch ?? useUi.getState().prefs.afterLaunch;
        if (after !== "keep") {
          toast({ title: "Minecraft is running", body: after === "hide" ? "CultForge will sit in the tray until you close the game." : "CultForge minimized itself." });
        }
      } else {
        set({ step, stepT: 0, logs });
      }
      return;
    }
    if (s.phase === "running") {
      const build = useApp.getState().builds.find((b) => b.id === s.buildId);
      const cap = (build?.memoryMB ?? 6144) / 1024;
      const prev = s.mem[s.mem.length - 1] ?? cap * 0.35;
      const nextMem = Math.min(cap * 0.95, Math.max(cap * 0.2, prev + (Math.random() - 0.46) * cap * 0.05));
      const mem = [...s.mem, nextMem].slice(-48);
      const fps = Math.round(110 + Math.random() * 70);
      let logs = s.logs;
      if (Math.random() < 0.22) {
        const [level, thread, msg] = CHATTER[Math.floor(Math.random() * CHATTER.length)];
        logs = [...logs, line(level, thread, msg)].slice(-400);
      }
      set({ mem, fps, logs });
    }
  },

  toggleLogs: () => set((s) => ({ logsOpen: !s.logsOpen })),
}));

export const launch = (buildId: string, server?: string, address?: string) => useSession.getState().launch(buildId, server, address);
