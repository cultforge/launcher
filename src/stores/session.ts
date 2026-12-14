import { create } from "zustand";
import { native } from "@/backend/tauri";
import { desktopOnly } from "@/lib/instanceActions";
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
  /** RAM/FPS: the game doesn't report them yet, so the dock hides them. */
  stats: boolean;
  /** `address` (host:port) connects straight to that server once the game is up. */
  launch: (buildId: string, server?: string, address?: string) => boolean;
  stop: () => void;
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
  stats: false,

  launch: (buildId, server, address) => {
    if (!native) {
      desktopOnly("Playing");
      return false;
    }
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
    void desk.launch(buildId, address);
    return true;
  },

  stop: () => {
    const s = get();
    if (s.phase !== "running" && s.phase !== "launching") return;
    void desk.stop();
  },

  toggleLogs: () => set((s) => ({ logsOpen: !s.logsOpen })),
}));

export const launch = (buildId: string, server?: string, address?: string) => useSession.getState().launch(buildId, server, address);
