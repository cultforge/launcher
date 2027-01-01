/**
 * Hosted worlds: a build's world running as a local dedicated server.
 * Driven by world_host.rs events (desktop only).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { hb, type HostLevel, type HostMod, type HostState, type HostStatus, type LanAddress } from "@/backend/host";
import { fromLoader, javaForMc } from "@/backend/native";
import { native } from "@/backend/tauri";
import type { Build, World } from "@/data/types";
import { useSocial } from "./social";
import { toast } from "./ui";
import { gameName } from "@/lib/gameName";
import { splitArgs } from "@/lib/options/args";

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
  viewDistance: number;
  simulationDistance: number;
  allowFlight: boolean;
  commandBlocks: boolean;
  jvmArgs: string;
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
  viewDistance: 10,
  simulationDistance: 10,
  allowFlight: build.loader !== "vanilla",
  commandBlocks: false,
  jvmArgs: "",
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

/* ------------------------------------------------------------------- store */

let subscribed = false;

export const useHost = create<HostStore>()(
  persist(
    (set, get) => ({
      hosts: {},
      logs: {},
      lan: [],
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

        if (!build.location) {
          patchHost(id, { state: "crashed", message: "This build has no folder yet. Play it once first.", progress: undefined });
          return false;
        }
        const javaHint = String(build.java || javaForMc(build.mc));
        const loader = fromLoader(build.loader).toLowerCase();
        try {
          await hb.prepare({ buildId: id, mc: build.mc, loader, loaderVersion: build.loaderVersion, javaHint });
          const me = gameName(useSocial.getState().me.handle, useSocial.getState().me.name);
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
            viewDistance: settings.viewDistance,
            simulationDistance: settings.simulationDistance,
            allowFlight: settings.allowFlight,
            commandBlocks: settings.commandBlocks,
            jvmArgs: splitArgs(settings.jvmArgs),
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
        hb.send(buildId, command).catch((e) => toast({ title: "Command not sent", body: errMsg(e), tone: "bad" }));
      },

      stop: (buildId) => {
        const h = get().hosts[buildId];
        if (!h || !isLive(h.state) || h.state === "stopping") return;
        patchHost(buildId, { state: "stopping" });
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
