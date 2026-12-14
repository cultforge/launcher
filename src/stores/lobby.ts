/**
 * LAN lobby: other CultForge launchers on this network, their faces, what
 * they play and whether they can be reached. Opt-in (`enabled`, persisted):
 * going visible broadcasts your name, face, what you play and any world you
 * host to the local network.
 *
 * Desktop: lan_lobby.rs does discovery and reachability; this store sends our
 * profile (debounced when it changes) and mirrors the `lan-lobby` event.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { lb, type LobbyPeer, type LobbyProfile } from "@/backend/lobby";
import { native } from "@/backend/tauri";
import type { Build, Loader } from "@/data/types";
import { faceFromHue } from "@/lib/face";
import { LOADER_LABEL } from "@/lib/format";
import { notifyViewers, setViewerSource } from "@/stores/spaceViews";
import { useApp } from "./app";
import { useHost } from "./host";
import { launch, useSession } from "./session";
import { useSocial } from "./social";
import { toast, useUi } from "./ui";

interface LobbyStore {
  /** Visible on the LAN (persisted, off by default). */
  enabled: boolean;
  /** Stable lobby id for this install. */
  id: string;
  /** Face override (e.g. from the real skin); null draws one from your hue. */
  face: string | null;
  /** Lobby size, you included (2–16). Launchers past it wait in line. */
  maxPlayers: number;
  setMaxPlayers: (n: number) => void;
  /** Lobby id of the peer whose space is open here (they see a pair of eyes). */
  viewing: string | null;
  running: boolean;
  starting: boolean;
  error: string | null;
  peers: LobbyPeer[];
  /** What we broadcast (also drives your own slot). */
  me: LobbyProfile;
  init: () => void;
  setEnabled: (on: boolean) => Promise<void>;
  setFace: (face: string | null) => void;
  setViewing: (id: string | null) => void;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const newId = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}${Math.random()}`).replace(/[^0-9a-f]/gi, "").slice(0, 12);

/** Our profile from the account, the running game and hosted worlds. */
function currentProfile(id: string, face: string | null, viewing: string | null = useLobby.getState().viewing): LobbyProfile {
  const me = useSocial.getState().me;
  const builds = useApp.getState().builds;
  const session = useSession.getState();
  const host = Object.values(useHost.getState().hosts).find((h) => h.state === "running");
  const hostBuild = host && builds.find((b) => b.id === host.buildId);
  // "Share what you are playing" off: the beacon says idle while you play.
  const share = useUi.getState().prefs.shareActivity;
  const playBuild = share && session.phase !== "idle" && session.buildId ? builds.find((b) => b.id === session.buildId) : undefined;
  const hosting = host && hostBuild ? { world: host.worldName, port: host.port, mc: hostBuild.mc, loader: hostBuild.loader, build: hostBuild.name } : undefined;
  const playing = playBuild ? { build: playBuild.name, mc: playBuild.mc, loader: playBuild.loader } : undefined;
  const name = me.name && me.name !== "You" ? me.name : "CultForge player";
  return {
    id,
    name,
    face: face ?? faceFromHue(me.hue, me.id || me.handle || name),
    status: hosting ? "hosting" : playing ? "playing" : "idle",
    ...(playing ? { playing } : {}),
    ...(hosting ? { hosting } : {}),
    ...(viewing ? { viewing } : {}),
  };
}

/* ------------------------------------------------------------------- store */

let initialised = false;
let pushTimer = 0;
let lastSent = "";

/** Recompute our profile; push it to Rust when it changed (debounced). */
function scheduleProfile() {
  if (pushTimer) return;
  pushTimer = window.setTimeout(() => {
    pushTimer = 0;
    const s = useLobby.getState();
    const me = currentProfile(s.id, s.face);
    const key = JSON.stringify(me);
    if (key === lastSent) return;
    lastSent = key;
    useLobby.setState({ me });
    if (native && s.running) lb.update(me).catch(() => {});
  }, 600);
}

export const useLobby = create<LobbyStore>()(
  persist(
    (set, get) => ({
      enabled: false,
      id: newId(),
      face: null,
      maxPlayers: 8,
      setMaxPlayers: (n) => set({ maxPlayers: clampMax(n) }),
      viewing: null,
      running: false,
      starting: false,
      error: null,
      peers: [],
      me: { name: "", face: "", status: "idle" },

      init: () => {
        if (initialised) return;
        initialised = true;
        useHost.getState().init();
        const me = currentProfile(get().id, get().face);
        lastSent = JSON.stringify(me);
        set({ me });
        useSocial.subscribe(scheduleProfile);
        useSession.subscribe((s, p) => {
          if (s.phase !== p.phase || s.buildId !== p.buildId) scheduleProfile();
        });
        useHost.subscribe((s, p) => {
          if (s.hosts !== p.hosts) scheduleProfile();
        });
        useApp.subscribe((s, p) => {
          if (s.builds !== p.builds) scheduleProfile();
        });
        useUi.subscribe((s, p) => {
          if (s.prefs.shareActivity !== p.prefs.shareActivity) scheduleProfile();
        });

        setViewerSource(() =>
          useLobby
            .getState()
            .peers.filter((x) => x.viewing === useLobby.getState().id && x.state !== "unreachable")
            .map((x) => ({ id: x.id, name: x.name })),
        );
        useLobby.subscribe((st, prev) => {
          if (st.peers !== prev.peers) notifyViewers();
        });

        if (!native) return;
        void lb.onPeers((peers) => set({ peers }));
        void lb
          .status()
          .then(async (st) => {
            if (st.running) {
              set({ running: true, error: null });
              if (!get().enabled) return void get().setEnabled(false);
              await lb.update(get().me).catch(() => {});
              set({ peers: await lb.peers().catch(() => []) });
            } else if (get().enabled) {
              await get().setEnabled(true);
            }
          })
          .catch(() => {});
      },

      setEnabled: async (on) => {
        set({ enabled: on });
        if (!on) {
          set({ running: false, peers: [], starting: false });
          await lb.stop().catch(() => {});
          return;
        }
        set({ starting: true, error: null });
        const me = currentProfile(get().id, get().face);
        lastSent = JSON.stringify(me);
        try {
          const st = await lb.start(me);
          if (!get().enabled) return void lb.stop().catch(() => {});
          set({ me, running: st.running, error: st.error ?? null, starting: false });
          set({ peers: await lb.peers().catch(() => []) });
        } catch (e) {
          set({ running: false, starting: false, error: errMsg(e) });
          toast({ title: "Couldn't open the LAN lobby", body: errMsg(e), tone: "bad" });
        }
      },

      setFace: (face) => {
        set({ face });
        scheduleProfile();
      },

      setViewing: (viewing) => {
        set({ viewing });
        scheduleProfile();
      },
    }),
    { name: "cf-gen3-lobby", version: 1, partialize: (s) => ({ enabled: s.enabled, id: s.id, maxPlayers: s.maxPlayers }) },
  ),
);

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;
const clampMax = (n: number) => Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.round(n) || 8));

const SEAT_ORDER: Record<string, number> = { online: 0, "one-way": 1, quiet: 2, unreachable: 3 };

/**
 * Who gets a seat: reachable launchers first (hosts before the rest), then the
 * ones with trouble, earliest found first. The rest wait until a seat frees.
 */
export function seatPeers(peers: LobbyPeer[], maxPlayers: number): { seated: LobbyPeer[]; waiting: LobbyPeer[] } {
  const ranked = [...peers].sort(
    (a, b) => (SEAT_ORDER[a.state] ?? 9) - (SEAT_ORDER[b.state] ?? 9) || Number(!!b.hosting) - Number(!!a.hosting) || a.firstSeenMs - b.firstSeenMs,
  );
  const seats = Math.max(0, clampMax(maxPlayers) - 1);
  return { seated: ranked.slice(0, seats), waiting: ranked.slice(seats) };
}

/** Peers whose beacons arrive right now (online, or online but not hearing us). */
export function useLobbyCount(): number {
  const init = useLobby((s) => s.init);
  useEffect(() => init(), [init]);
  return useLobby((s) => (s.running ? s.peers.filter((p) => p.state === "online" || p.state === "one-way").length : 0));
}

/* -------------------------------------------------------------------- join */

/** A local build that can join this hosted world: same Minecraft + loader, same name preferred. */
export function buildFor(peer: LobbyPeer, builds: Build[]): Build | undefined {
  const h = peer.hosting;
  if (!h) return undefined;
  const fits = builds.filter((b) => b.mc === h.mc && b.loader === h.loader.toLowerCase());
  return fits.find((b) => b.name === h.build) ?? fits.find((b) => b.status === "ready") ?? fits[0];
}

export function joinPeer(peer: LobbyPeer): boolean {
  const h = peer.hosting;
  if (!h) return false;
  const build = buildFor(peer, useApp.getState().builds);
  if (!build) {
    const loader = LOADER_LABEL[h.loader.toLowerCase() as Loader] ?? h.loader;
    toast({
      title: `You need a Minecraft ${h.mc} ${loader} build`,
      body: `${peer.name}'s world runs on "${h.build}". Make a build with the same version, loader and mods, then join.`,
      tone: "warn",
      action: { label: "New build", run: () => useUi.getState().openModal("new-build") },
    });
    return false;
  }
  return launch(build.id, `${h.world} (LAN)`, `${peer.addr}:${h.port}`);
}
