/**
 * Typed wrappers for world hosting (src-tauri/src/world_host.rs): run a
 * build's world as a local dedicated server. Arguments are camelCase.
 */
import { call, on } from "./tauri";

export type HostState = "preparing" | "starting" | "running" | "stopping" | "stopped" | "crashed";
export type HostLevel = "INFO" | "WARN" | "ERROR" | "CMD";

export interface HostStatus {
  buildId: string;
  worldName: string;
  port: number;
  pid: number | null;
  startedMs: number;
  state: HostState;
  players: string[];
  gui: boolean;
  message: string | null;
  serverDir: string;
}

export interface HostLogEvent {
  buildId: string;
  line: string;
  level: HostLevel;
}

export interface HostProgress {
  buildId: string;
  phase: "java" | "download" | "install" | "ready" | "error";
  downloadedBytes: number;
  totalBytes: number;
  message: string;
}

export interface LanAddress {
  ip: string;
  iface: "LAN" | "Tailscale" | "Public" | string;
}

export interface HostMod {
  fileName: string;
  name: string;
  clientOnly: boolean;
  reason: string | null;
}

export interface HostPrepareArgs {
  buildId: string;
  mc: string;
  /** "vanilla" | "fabric" | "forge" | "neoforge" ("quilt" is refused). */
  loader: string;
  loaderVersion: string;
  javaHint: string;
}

export interface HostStartArgs {
  buildId: string;
  instanceDir: string;
  worldName: string;
  port: number;
  maxPlayers: number;
  motd: string;
  onlineMode: boolean;
  pvp: boolean;
  difficulty: "peaceful" | "easy" | "normal" | "hard";
  gamemode: "survival" | "creative" | "adventure" | "spectator";
  gui: boolean;
  memoryMb: number;
  javaHint: string;
  eulaAccepted: boolean;
  excludeMods: string[];
  mc?: string;
  loader?: string;
  loaderVersion?: string;
  allowFlight?: boolean;
  viewDistance?: number;
  simulationDistance?: number;
  whiteList?: boolean;
  commandBlocks?: boolean;
  jvmArgs?: string[];
  /** Players to op once the server is up. */
  ops?: string[];
}

export const hb = {
  prepare: (args: HostPrepareArgs) => call<{ runtimeDir: string; ready: boolean }>("host_prepare", { args }),
  mods: (instanceDir: string) => call<HostMod[]>("host_mods", { instanceDir }),
  start: (args: HostStartArgs) => call<HostStatus>("host_start", { args }),
  send: (buildId: string, command: string) => call<void>("host_send_command", { buildId, command }),
  stop: (buildId: string) => call<void>("host_stop", { buildId }),
  status: () => call<HostStatus[]>("host_status"),
  logs: (buildId: string) => call<HostLogEvent[]>("host_logs", { buildId }),
  freePort: (start?: number) => call<number>("host_free_port", { start: start ?? null }),
  lanAddresses: () => call<LanAddress[]>("host_lan_addresses"),

  onState: (fn: (s: HostStatus) => void) => on<HostStatus>("host-state", fn),
  onLog: (fn: (e: HostLogEvent) => void) => on<HostLogEvent>("host-log", fn),
  onProgress: (fn: (p: HostProgress) => void) => on<HostProgress>("host-progress", fn),
};
