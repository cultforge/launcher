/**
 * Hosted worlds: a build's world running as a local dedicated server.
 * Desktop: driven by world_host.rs events. Browser preview: a simulated
 * server (startup log, "Done", a friend joining, echoing commands).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { hb, type HostLevel, type HostMod, type HostState, type HostStatus, type LanAddress } from "@/backend/host";
import { fromLoader, javaForMc } from "@/backend/native";
import { native } from "@/backend/tauri";
import type { Build, World } from "@/data/types";
import { useSocial } from "./social";
import { toast } from "./ui";

export interface HostLine {
  id: number;
  t: number;
  level: HostLevel;
  text: string;
}

export interface HostEntry {
  buildId: string;
  worldName: string;
  port: number;
  startedMs: number;
  state: HostState;
  players: string[];
  gui: boolean;
  message: string | null;
  /** While preparing: what's downloading/installing. */
  progress?: { label: string; done: number; total: number };
}

export interface HostSettings {
  port: number;
  maxPlayers: number;
  motd: string;
  gamemode: "survival" | "creative" | "adventure" | "spectator";
  difficulty: "peaceful" | "easy" | "normal" | "hard";
  pvp: boolean;
  onlineMode: boolean;
  memoryMb: number;
  gui: boolean;
  whiteList: boolean;
  opMe: boolean;
  /** Mod file names kept off the server. */
  exclude: string[];
}

export const defaultSettings = (build: Build, world: World): HostSettings => ({
  port: 25565,
  maxPlayers: 8,
  motd: `${world.name} · ${build.name}`,
  gamemode: world.mode === "Creative" ? "creative" : world.mode === "Adventure" ? "adventure" : "survival",
  difficulty: world.difficulty.toLowerCase() as HostSettings["difficulty"],
  pvp: true,
  onlineMode: true,
  memoryMb: build.loader === "vanilla" ? 2048 : 4096,
  gui: false,
  whiteList: false,
  opMe: true,
  exclude: [],
});

const LOG_MAX = 500;
let lineId = 0;
const mkLine = (level: HostLevel, text: string): HostLine => ({ id: ++lineId, t: Date.now(), level, text });
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** World folder name: desktop world ids are `${buildId}:${path}`. */
export function worldFolder(world: World): string {
  const path = world.id.slice(world.buildId.length + 1);
  return path ? (path.replace(/[/\\]+$/, "").split(/[/\\]/).pop() ?? world.name) : world.name;
}

export const isLive = (s: HostState | undefined) => s === "preparing" || s === "starting" || s === "running" || s === "stopping";

interface HostStore {
  hosts: Record<string, HostEntry>;
  logs: Record<string, HostLine[]>;
  lan: LanAddress[];
  /** Last settings per build, so the modal reopens the way it was. */
  saved: Record<string, HostSettings>;
  init: () => void;
  start: (build: Build, world: World, settings: HostSettings) => Promise<boolean>;
  send: (buildId: string, command: string) => void;
  stop: (buildId: string) => void;
  dismiss: (buildId: string) => void;
  refreshLan: () => Promise<void>;
  remember: (buildId: string, s: HostSettings) => void;
}

const appendLog = (buildId: string, lines: HostLine[]) =>
  useHost.setState((s) => ({ logs: { ...s.logs, [buildId]: [...(s.logs[buildId] ?? []), ...lines].slice(-LOG_MAX) } }));

const patchHost = (buildId: string, patch: Partial<HostEntry>) =>
  useHost.setState((s) => (s.hosts[buildId] ? { hosts: { ...s.hosts, [buildId]: { ...s.hosts[buildId], ...patch } } } : s));

const fromStatus = (st: HostStatus, prev?: HostEntry): HostEntry => ({
  buildId: st.buildId,
  worldName: st.worldName,
  port: st.port,
  startedMs: st.startedMs,
  state: st.state,
  players: st.players,
  gui: st.gui,
  message: st.message,
  progress: st.state === "preparing" ? prev?.progress : undefined,
});

/* --------------------------------------------------------- browser preview */

const sim = new Map<string, number[]>();
const simClear = (buildId: string) => {
  for (const t of sim.get(buildId) ?? []) window.clearTimeout(t);
  sim.delete(buildId);
};
const simAfter = (buildId: string, ms: number, fn: () => void) => {
  const t = window.setTimeout(fn, ms);
  sim.set(buildId, [...(sim.get(buildId) ?? []), t]);
};
const stamp = () => new Date().toTimeString().slice(0, 8);
const mc = (level: "INFO" | "WARN", msg: string) => mkLine(level, `[${stamp()}] [Server thread/${level}]: ${msg}`);

function simulateStart(build: Build, world: World, s: HostSettings) {
  const id = build.id;
  const steps = [
    [0, "Downloading the server", 0.25],
    [500, "Downloading the server", 0.7],
    [900, "Preparing Java", 1],
  ] as const;
  for (const [ms, label, f] of steps) simAfter(id, ms, () => patchHost(id, { progress: { label, done: f * 48_000_000, total: 48_000_000 } }));
  simAfter(id, 1300, () => {
    patchHost(id, { state: "starting", progress: undefined, startedMs: Date.now() });
    appendLog(id, [mkLine("INFO", `[CultForge] Starting ${world.name} on port ${s.port} · Minecraft ${build.mc} · ${s.memoryMb} MB`)]);
  });
  const boot: [number, "INFO" | "WARN", string][] = [
    [1500, "INFO", `Starting minecraft server version ${build.mc}`],
    [1700, "INFO", "Loading properties"],
    [1800, "INFO", "Default game type: " + s.gamemode.toUpperCase()],
    [1950, "INFO", `Starting Minecraft server on *:${s.port}`],
    [2100, "INFO", "Using default channel type"],
    [2300, "INFO", `Preparing level "${world.name}"`],
    [2500, "INFO", "Preparing start region for dimension minecraft:overworld"],
    [2900, "INFO", "Time elapsed: 1184 ms"],
  ];
  if (!s.onlineMode) boot.splice(4, 0, [2050, "WARN", "**** SERVER IS RUNNING IN OFFLINE/INSECURE MODE!"]);
  for (const [ms, level, msg] of boot) simAfter(id, ms, () => appendLog(id, [mc(level, msg)]));
  simAfter(id, 3100, () => {
    appendLog(id, [mc("INFO", 'Done (1.62s)! For help, type "help"')]);
    patchHost(id, { state: "running" });
    if (s.opMe) simCommand(id, `op ${useSocial.getState().me.name}`, false);
  });
  simAfter(id, 7000, () => {
    appendLog(id, [mc("INFO", "Kestrel joined the game")]);
    const h: HostEntry | undefined = useHost.getState().hosts[id];
    if (h?.state === "running" && !h.players.includes("Kestrel")) patchHost(id, { players: [...h.players, "Kestrel"] });
  });
}

function simCommand(buildId: string, raw: string, echo = true): void {
  const cmd = raw.trim().replace(/^\//, "");
  const [verb, ...rest] = cmd.split(/\s+/);
  const arg = rest.join(" ");
  const h: HostEntry | undefined = useHost.getState().hosts[buildId];
  if (!h || (h.state !== "running" && h.state !== "starting")) return;
  if (echo) appendLog(buildId, [mkLine("CMD", `> ${cmd}`)]);
  const reply = (msg: string): void => {
    window.setTimeout(() => appendLog(buildId, [mc("INFO", msg)]), 120);
  };
  switch (verb) {
    case "list":
      return reply(`There are ${h.players.length} of a max of 8 players online: ${h.players.join(", ")}`);
    case "time":
      return reply("Set the time to 1000");
    case "weather":
      return reply(`Set the weather to ${rest[0] ?? "clear"}`);
    case "save-all":
      reply("Saving the game (this may take a moment!)");
      return void window.setTimeout(() => appendLog(buildId, [mc("INFO", "Saved the game")]), 600);
    case "op":
      return reply(`Made ${arg} a server operator`);
    case "deop":
      return reply(`Made ${arg} no longer a server operator`);
    case "whitelist":
      return reply(rest[0] === "add" ? `Added ${rest[1]} to the whitelist` : "Whitelist updated");
    case "say":
      return reply(`[Server] ${arg}`);
    case "kick":
      reply(`Kicked ${rest[0]}: Kicked by an operator`);
      reply(`${rest[0]} left the game`);
      patchHost(buildId, { players: h.players.filter((p) => p !== rest[0]) });
      return;
    case "stop":
      useHost.getState().stop(buildId);
      return;
    default:
      return void window.setTimeout(() => appendLog(buildId, [mc("WARN", "Unknown or incomplete command, see below for error")]), 120);
  }
}

/* ------------------------------------------------------------------- store */

let subscribed = false;

export const useHost = create<HostStore>()(
  persist(
    (set, get) => ({
      hosts: {},
      logs: {},
      lan: native ? [] : [
        { ip: "192.168.1.24", iface: "LAN" },
        { ip: "100.84.12.7", iface: "Tailscale" },
      ],
      saved: {},

      init: () => {
        if (subscribed || !native) return;
        subscribed = true;
        void hb.onState((st) => set((s) => ({ hosts: { ...s.hosts, [st.buildId]: fromStatus(st, s.hosts[st.buildId]) } })));
        void hb.onLog((e) => appendLog(e.buildId, [mkLine(e.level, e.line)]));
        void hb.onProgress((p) => {
          const h = get().hosts[p.buildId];
          if (!h || h.state !== "preparing") return;
          patchHost(p.buildId, { progress: { label: p.message, done: p.downloadedBytes, total: p.totalBytes } });
        });
        // Servers keep running if the window reloads: pick them back up.
        void hb
          .status()
          .then(async (list) => {
            for (const st of list) {
              set((s) => ({ hosts: { ...s.hosts, [st.buildId]: fromStatus(st) } }));
              const lines = await hb.logs(st.buildId).catch(() => []);
              set((s) => ({ logs: { ...s.logs, [st.buildId]: lines.map((l) => mkLine(l.level, l.line)) } }));
            }
          })
          .catch(() => {});
        void get().refreshLan();
      },

      start: async (build, world, settings) => {
        const id = build.id;
        const prev = get().hosts[id];
        if (prev && isLive(prev.state)) {
          toast({ title: `${build.name} is already hosting ${prev.worldName}`, tone: "warn" });
          return false;
        }
        const folder = worldFolder(world);
        set((s) => ({
          hosts: { ...s.hosts, [id]: { buildId: id, worldName: folder, port: settings.port, startedMs: Date.now(), state: "preparing", players: [], gui: settings.gui, message: null, progress: { label: "Getting the server ready", done: 0, total: 0 } } },
          logs: { ...s.logs, [id]: [] },
        }));
        get().remember(id, settings);

        if (!native) {
          simClear(id);
          simulateStart(build, world, settings);
          return true;
        }

        if (!build.location) {
          patchHost(id, { state: "crashed", message: "This build has no folder yet. Play it once first.", progress: undefined });
          return false;
        }
        const javaHint = String(build.java || javaForMc(build.mc));
        const loader = fromLoader(build.loader).toLowerCase();
        try {
          await hb.prepare({ buildId: id, mc: build.mc, loader, loaderVersion: build.loaderVersion, javaHint });
          const me = useSocial.getState().me.name;
          const st = await hb.start({
            buildId: id,
            instanceDir: build.location,
            worldName: folder,
            port: settings.port,
            maxPlayers: settings.maxPlayers,
            motd: settings.motd,
            onlineMode: settings.onlineMode,
            pvp: settings.pvp,
            difficulty: settings.difficulty,
            gamemode: settings.gamemode,
            gui: settings.gui,
            memoryMb: settings.memoryMb,
            javaHint,
            eulaAccepted: true,
            excludeMods: settings.exclude,
            mc: build.mc,
            loader,
            loaderVersion: build.loaderVersion,
            whiteList: settings.whiteList,
            ops: settings.opMe && me && me !== "You" ? [me] : [],
          });
          set((s) => ({ hosts: { ...s.hosts, [id]: fromStatus(st, s.hosts[id]) } }));
          return true;
        } catch (e) {
          patchHost(id, { state: "crashed", message: errMsg(e), progress: undefined });
          return false;
        }
      },

      send: (buildId, command) => {
        if (!command.trim()) return;
        if (!native) return simCommand(buildId, command);
        hb.send(buildId, command).catch((e) => toast({ title: "Command not sent", body: errMsg(e), tone: "bad" }));
      },

      stop: (buildId) => {
        const h = get().hosts[buildId];
        if (!h || !isLive(h.state) || h.state === "stopping") return;
        patchHost(buildId, { state: "stopping" });
        if (!native) {
          simClear(buildId);
          const s = (msg: string, ms: number) => simAfter(buildId, ms, () => appendLog(buildId, [mc("INFO", msg)]));
          s("Stopping the server", 50);
          s("Stopping server", 150);
          s("Saving players", 300);
          s("Saving worlds", 450);
          s("ThreadedAnvilChunkStorage: All dimensions are saved", 900);
          simAfter(buildId, 1100, () => {
            appendLog(buildId, [mkLine("INFO", "[CultForge] Server exited (code 0)")]);
            patchHost(buildId, { state: "stopped", players: [] });
          });
          return;
        }
        hb.stop(buildId).catch((e) => toast({ title: "Couldn't stop the server", body: errMsg(e), tone: "bad" }));
      },

      dismiss: (buildId) =>
        set((s) => {
          if (isLive(s.hosts[buildId]?.state)) return s;
          const hosts = { ...s.hosts };
          delete hosts[buildId];
          return { hosts };
        }),

      refreshLan: async () => {
        if (!native) return;
        const lan = await hb.lanAddresses().catch(() => []);
        set({ lan });
      },

      remember: (buildId, settings) => set((s) => ({ saved: { ...s.saved, [buildId]: settings } })),
    }),
    { name: "cf-gen3-host", version: 1, partialize: (s) => ({ saved: s.saved }) },
  ),
);

/** Mods that would go onto the server (desktop reads the jars; preview uses the build's content). */
export async function hostMods(build: Build, previewMods: { fileName: string; name: string }[]): Promise<HostMod[]> {
  if (native && build.location) return hb.mods(build.location);
  const clientOnly = /sodium|iris|oculus|embeddium|rubidium|optifine|mod ?menu|zoomify|xaero|betterf3|entityculling|continuity|immediatelyfast/i;
  return previewMods.map((m) => {
    const hit = m.fileName.match(clientOnly) ?? m.name.match(clientOnly);
    return { fileName: m.fileName, name: m.name, clientOnly: !!hit, reason: hit ? `Client-only (${hit[0].toLowerCase()})` : null };
  });
}

export async function findFreePort(start: number): Promise<number> {
  if (native) return hb.freePort(start);
  const used = new Set(Object.values(useHost.getState().hosts).filter((h) => isLive(h.state)).map((h) => h.port));
  let p = start;
  while (used.has(p)) p++;
  return p;
}
