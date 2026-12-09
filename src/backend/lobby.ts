/**
 * Typed wrappers for the LAN lobby (src-tauri/src/lan_lobby.rs): launchers on
 * the same network broadcast a small beacon on UDP 47657 and report who they
 * hear. Arguments are camelCase.
 */
import { call, on } from "./tauri";

export type LobbyStatusKind = "idle" | "playing" | "hosting";
/** online: beacons arrive · quiet: they stopped, one ping is out · one-way: they don't hear us · unreachable: no answer. */
export type PeerState = "online" | "quiet" | "one-way" | "unreachable";

export interface LobbyPlaying {
  build: string;
  mc: string;
  loader: string;
}

export interface LobbyHosting {
  world: string;
  port: number;
  mc: string;
  loader: string;
  build: string;
}

export interface LobbyProfile {
  /** Stable per install; Rust picks a random one when missing. */
  id?: string;
  name: string;
  /** 8x8 face as 64 six-digit hex colours (384 chars), or "". */
  face: string;
  status: LobbyStatusKind;
  playing?: LobbyPlaying;
  hosting?: LobbyHosting;
  /** Lobby id of the peer whose space this launcher is showing. */
  viewing?: string;
}

export interface LobbyPeer {
  id: string;
  name: string;
  face: string;
  status: LobbyStatusKind;
  playing?: LobbyPlaying;
  hosting?: LobbyHosting;
  /** Lobby id of the peer whose space this launcher is showing. */
  viewing?: string;
  /** IPv4 the beacons come from. */
  addr: string;
  state: PeerState;
  rttMs?: number;
  lastSeenMs: number;
  firstSeenMs: number;
  /** Their launcher version. */
  app: string;
}

export interface LobbyStatus {
  running: boolean;
  port: number;
  id: string;
  error?: string;
}

export const lb = {
  start: (profile: LobbyProfile) => call<LobbyStatus>("lobby_start", { profile }),
  update: (profile: LobbyProfile) => call<void>("lobby_update", { profile }),
  stop: () => call<void>("lobby_stop"),
  peers: () => call<LobbyPeer[]>("lobby_peers"),
  status: () => call<LobbyStatus>("lobby_status"),
  /** The full peer list whenever something visible changes (at most ~2/s). */
  onPeers: (fn: (peers: LobbyPeer[]) => void) => on<LobbyPeer[]>("lan-lobby", fn),
};
