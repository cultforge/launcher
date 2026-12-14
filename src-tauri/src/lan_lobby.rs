//! LAN lobby: launchers on the same network find each other and show who is
//! around, what they play and whether they can actually be reached.
//!
//! * Discovery: every launcher with the lobby on broadcasts a small JSON
//!   beacon to UDP [`LOBBY_PORT`] every 4 s (255.255.255.255 plus each LAN
//!   interface's /24 directed broadcast) and listens on that port.
//! * Beacons go out from a second, ephemeral "talk" socket. Peers answer
//!   pings on that socket's address, so two launchers on one PC (both bound to
//!   the lobby port with SO_REUSEADDR) never steal each other's replies.
//! * Reachability without spam: a peer is `online` while beacons arrive. When
//!   they stop for 10 s it turns `quiet` and gets at most three unicast pings
//!   (5 s, then 15 s, then 45 s apart). An unanswered ping makes it
//!   `unreachable`; after 2 minutes of silence it is dropped. A peer that we
//!   hear but whose `hears` list has lacked our id for 15 s is `one-way`.
//!   One ping on first discovery measures latency; there is no periodic ping.
//! * Events: `lan-lobby` carries the full peer list whenever something
//!   visible changes, at most twice a second.
//!
//! The protocol logic ([`Engine`], [`parse_packet`], [`build_beacon`]) is pure
//! and unit-tested; [`Lobby`] wires it to sockets and threads.

use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::io::ErrorKind;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket as StdUdpSocket};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::net::UdpSocket;
use tokio::sync::oneshot;
use tokio::time::MissedTickBehavior;

/// UDP port every launcher listens on for beacons.
pub const LOBBY_PORT: u16 = 47657;
/// Beacons are kept under this size so they fit one unfragmented datagram.
pub const MAX_BEACON: usize = 1200;
const MAX_PACKET: usize = 2048;
const MAX_PEERS: usize = 64;
const MAX_HEARS: usize = 64;
const FACE_LEN: usize = 384;
const EMIT_GAP: Duration = Duration::from_millis(500);
const PONG_GAP: Duration = Duration::from_secs(1);
const TARGETS_TTL: Duration = Duration::from_secs(60);
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

/* ------------------------------------------------------------------ timings */

#[derive(Clone, Copy, Debug)]
pub struct Timings {
    /// How often our beacon goes out.
    pub beacon_every: Duration,
    /// A peer is online while its last beacon is younger than this.
    pub online_window: Duration,
    /// How long a peer may go without listing us before it counts as one-way.
    pub one_way_grace: Duration,
    /// Gaps before each probe once a peer is quiet (first gap counts from going quiet).
    pub probe_gaps: [Duration; 3],
    /// A probe without a pong after this long counts as missed.
    pub probe_timeout: Duration,
    /// Forget a peer after this much silence (no beacon, no pong).
    pub drop_after: Duration,
}

impl Default for Timings {
    fn default() -> Self {
        Timings {
            beacon_every: Duration::from_secs(4),
            online_window: Duration::from_secs(10),
            one_way_grace: Duration::from_secs(15),
            probe_gaps: [Duration::from_secs(5), Duration::from_secs(15), Duration::from_secs(45)],
            probe_timeout: Duration::from_secs(4),
            drop_after: Duration::from_secs(120),
        }
    }
}

/* -------------------------------------------------------------------- types */

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash, Default)]
pub struct Playing {
    #[serde(default)]
    pub build: String,
    #[serde(default)]
    pub mc: String,
    #[serde(default)]
    pub loader: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash, Default)]
pub struct Hosting {
    #[serde(default)]
    pub world: String,
    pub port: u16,
    #[serde(default)]
    pub mc: String,
    #[serde(default)]
    pub loader: String,
    #[serde(default)]
    pub build: String,
}

/// What the frontend tells us about ourselves.
#[derive(Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct LobbyProfile {
    /// Stable id (persisted by the frontend); a random one is used if missing.
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: String,
    /// 8x8 face: 64 six-digit hex colours (384 chars), or empty.
    #[serde(default)]
    pub face: String,
    /// "idle" | "playing" | "hosting"
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub playing: Option<Playing>,
    #[serde(default)]
    pub hosting: Option<Hosting>,
    /// Lobby id of the peer whose space this launcher is showing, if any.
    #[serde(default)]
    pub viewing: Option<String>,
}

/// The broadcast payload (`v` 1). Pings, pongs and byes carry a `t` field;
/// a packet without one is a beacon.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Beacon {
    pub v: u32,
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub face: String,
    #[serde(default)]
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playing: Option<Playing>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hosting: Option<Hosting>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub viewing: Option<String>,
    #[serde(default)]
    pub app: String,
    /// Ids of the peers this launcher currently receives beacons from.
    #[serde(default)]
    pub hears: Vec<String>,
    /// Set when `hears` was cut to fit the size limit: a missing id then proves nothing.
    #[serde(default, skip_serializing_if = "is_false")]
    pub hears_more: bool,
}

fn is_false(b: &bool) -> bool {
    !*b
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "kebab-case")]
pub enum PeerState {
    Online,
    Quiet,
    OneWay,
    Unreachable,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Peer {
    pub id: String,
    pub name: String,
    pub face: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub playing: Option<Playing>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hosting: Option<Hosting>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub viewing: Option<String>,
    pub addr: String,
    pub state: PeerState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rtt_ms: Option<u32>,
    pub last_seen_ms: u64,
    pub first_seen_ms: u64,
    pub app: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LobbyStatus {
    pub running: bool,
    pub port: u16,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum Packet {
    Beacon(Beacon),
    Ping { id: String, n: u32 },
    Pong { id: String, n: u32 },
    Bye { id: String },
}

/* ---------------------------------------------------------------- parsing */

fn clean_id(s: &str) -> Option<String> {
    let ok = (1..=40).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    ok.then(|| s.to_string())
}

fn clip(s: &str, max: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(max).collect::<String>().trim().to_string()
}

fn clean_face(s: &str) -> String {
    if s.len() == FACE_LEN && s.bytes().all(|b| b.is_ascii_hexdigit()) {
        s.to_ascii_lowercase()
    } else {
        String::new()
    }
}

fn clean_status(s: &str) -> String {
    match s {
        "playing" | "hosting" => s.to_string(),
        _ => "idle".to_string(),
    }
}

fn clean_playing(p: Option<Playing>) -> Option<Playing> {
    p.map(|p| Playing { build: clip(&p.build, 48), mc: clip(&p.mc, 24), loader: clip(&p.loader, 16) })
}

fn clean_hosting(h: Option<Hosting>) -> Option<Hosting> {
    h.filter(|h| h.port > 0).map(|h| Hosting {
        world: clip(&h.world, 48),
        port: h.port,
        mc: clip(&h.mc, 24),
        loader: clip(&h.loader, 16),
        build: clip(&h.build, 48),
    })
}

fn clean_name(s: &str) -> String {
    let n = clip(s, 32);
    if n.is_empty() {
        "Player".into()
    } else {
        n
    }
}

/// Parse one datagram. `None` for anything malformed or not protocol v1.
pub fn parse_packet(bytes: &[u8]) -> Option<Packet> {
    if bytes.len() > MAX_PACKET {
        return None;
    }
    let v: Value = serde_json::from_slice(bytes).ok()?;
    let obj = v.as_object()?;
    if obj.get("v")?.as_u64()? != 1 {
        return None;
    }
    let id = clean_id(obj.get("id")?.as_str()?)?;
    let nonce = || obj.get("n").and_then(Value::as_u64).filter(|n| *n <= u32::MAX as u64).map(|n| n as u32);
    match obj.get("t").map(|t| t.as_str()) {
        None | Some(Some("beacon")) => {
            let mut b: Beacon = serde_json::from_value(v.clone()).ok()?;
            b.id = id;
            b.name = clean_name(&b.name);
            b.face = clean_face(&b.face);
            b.status = clean_status(&b.status);
            b.playing = clean_playing(b.playing);
            b.hosting = clean_hosting(b.hosting);
            b.viewing = b.viewing.as_deref().and_then(clean_id);
            b.app = clip(&b.app, 24);
            b.hears = b.hears.iter().filter_map(|h| clean_id(h)).take(MAX_HEARS).collect();
            Some(Packet::Beacon(b))
        }
        Some(Some("ping")) => Some(Packet::Ping { id, n: nonce()? }),
        Some(Some("pong")) => Some(Packet::Pong { id, n: nonce()? }),
        Some(Some("bye")) => Some(Packet::Bye { id }),
        _ => None,
    }
}

/// A profile as it will be broadcast (trimmed, validated).
pub fn clean_profile(p: &LobbyProfile) -> LobbyProfile {
    let hosting = clean_hosting(p.hosting.clone());
    let playing = clean_playing(p.playing.clone());
    let mut status = clean_status(&p.status);
    if status == "hosting" && hosting.is_none() {
        status = if playing.is_some() { "playing".into() } else { "idle".into() };
    }
    LobbyProfile {
        id: p.id.as_deref().and_then(clean_id),
        name: clean_name(&p.name),
        face: clean_face(&p.face),
        status,
        playing,
        hosting,
        viewing: p.viewing.as_deref().and_then(clean_id),
    }
}

/// Serialise our beacon, cutting `hears` (then the face) until it fits [`MAX_BEACON`].
pub fn build_beacon(id: &str, profile: &LobbyProfile, hears: &[String]) -> Vec<u8> {
    let mut b = Beacon {
        v: 1,
        id: id.to_string(),
        name: profile.name.clone(),
        face: profile.face.clone(),
        status: profile.status.clone(),
        playing: profile.playing.clone(),
        hosting: profile.hosting.clone(),
        viewing: profile.viewing.clone(),
        app: APP_VERSION.to_string(),
        hears: hears.iter().take(MAX_HEARS).cloned().collect(),
        hears_more: hears.len() > MAX_HEARS,
    };
    loop {
        let bytes = serde_json::to_vec(&b).unwrap_or_default();
        if bytes.len() <= MAX_BEACON {
            return bytes;
        }
        if !b.hears.is_empty() {
            let keep = b.hears.len().saturating_sub(4);
            b.hears.truncate(keep);
            b.hears_more = true;
        } else if !b.face.is_empty() {
            b.face.clear();
        } else {
            b.playing = None;
            b.name = clip(&b.name, 12);
        }
    }
}

fn small_packet(t: &str, id: &str, n: Option<u32>) -> Vec<u8> {
    let v = match n {
        Some(n) => json!({ "v": 1, "t": t, "id": id, "n": n }),
        None => json!({ "v": 1, "t": t, "id": id }),
    };
    serde_json::to_vec(&v).unwrap_or_default()
}

/* ------------------------------------------------------------ state machine */

struct Entry {
    b: Beacon,
    addr: SocketAddr,
    first_seen: Instant,
    first_seen_ms: u64,
    last_beacon: Instant,
    last_beacon_ms: u64,
    last_pong: Option<Instant>,
    /// Last beacon from this peer that listed our id.
    heard_us: Option<Instant>,
    /// Probes sent since the peer went quiet, and when the last one went out.
    tries: usize,
    last_probe: Option<Instant>,
    /// The latest probe went unanswered.
    missed: bool,
    rtt_ms: Option<u32>,
    /// Latency pings sent while online (discovery + at most one retry).
    latency_pings: u8,
}

struct Pending {
    peer: String,
    sent: Instant,
    probe: bool,
}

/// Datagrams the engine wants sent.
pub type Out = Vec<(SocketAddr, Vec<u8>)>;

/// The lobby protocol without sockets: feed it packets and clock ticks, send
/// what it returns. Time is always passed in, so it is fully testable.
pub struct Engine {
    pub me: String,
    t: Timings,
    peers: HashMap<String, Entry>,
    pending: HashMap<u32, Pending>,
    nonce: u32,
    pong_log: HashMap<SocketAddr, Instant>,
}

impl Engine {
    pub fn new(me: &str, t: Timings) -> Self {
        let seed = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(7);
        Engine { me: me.to_string(), t, peers: HashMap::new(), pending: HashMap::new(), nonce: seed | 1, pong_log: HashMap::new() }
    }

    fn ping(&mut self, peer: &str, addr: SocketAddr, now: Instant, probe: bool) -> (SocketAddr, Vec<u8>) {
        self.nonce = self.nonce.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let n = self.nonce;
        self.pending.insert(n, Pending { peer: peer.to_string(), sent: now, probe });
        (addr, small_packet("ping", &self.me, Some(n)))
    }

    /// Handle one datagram from `from`.
    pub fn handle(&mut self, bytes: &[u8], from: SocketAddr, now: Instant, now_ms: u64) -> Out {
        let Some(packet) = parse_packet(bytes) else { return vec![] };
        match packet {
            Packet::Beacon(b) => {
                if b.id == self.me {
                    return vec![];
                }
                let hears_us = b.hears.iter().any(|h| *h == self.me);
                if let Some(e) = self.peers.get_mut(&b.id) {
                    e.addr = from;
                    e.last_beacon = now;
                    e.last_beacon_ms = now_ms;
                    e.tries = 0;
                    e.last_probe = None;
                    e.missed = false;
                    if hears_us {
                        e.heard_us = Some(now);
                    }
                    e.b = b;
                    // The discovery ping got lost: one more try for a latency, never more.
                    let id = e.b.id.clone();
                    let retry = e.rtt_ms.is_none() && e.latency_pings < 2 && !self.pending.values().any(|p| p.peer == id);
                    if retry {
                        e.latency_pings += 1;
                        return vec![self.ping(&id, from, now, false)];
                    }
                    return vec![];
                }
                if self.peers.len() >= MAX_PEERS {
                    return vec![];
                }
                let id = b.id.clone();
                self.peers.insert(
                    id.clone(),
                    Entry {
                        b,
                        addr: from,
                        first_seen: now,
                        first_seen_ms: now_ms,
                        last_beacon: now,
                        last_beacon_ms: now_ms,
                        last_pong: None,
                        heard_us: hears_us.then_some(now),
                        tries: 0,
                        last_probe: None,
                        missed: false,
                        rtt_ms: None,
                        latency_pings: 1,
                    },
                );
                // One ping on discovery, for latency.
                vec![self.ping(&id, from, now, false)]
            }
            Packet::Ping { id, n } => {
                if id == self.me {
                    return vec![];
                }
                if self.pong_log.get(&from).is_some_and(|t| now.duration_since(*t) < PONG_GAP) {
                    return vec![];
                }
                if self.pong_log.len() > 256 {
                    self.pong_log.retain(|_, t| now.duration_since(*t) < PONG_GAP);
                }
                self.pong_log.insert(from, now);
                vec![(from, small_packet("pong", &self.me, Some(n)))]
            }
            Packet::Pong { id, n } => {
                let Some(p) = self.pending.get(&n) else { return vec![] };
                if p.peer != id {
                    return vec![];
                }
                let p = self.pending.remove(&n).expect("checked above");
                if let Some(e) = self.peers.get_mut(&id) {
                    e.rtt_ms = Some(now.duration_since(p.sent).as_millis().min(60_000) as u32);
                    e.last_pong = Some(now);
                    e.missed = false;
                }
                vec![]
            }
            Packet::Bye { id } => {
                if self.peers.remove(&id).is_some() {
                    self.pending.retain(|_, p| p.peer != id);
                }
                vec![]
            }
        }
    }

    /// Advance the clock: time out pings, probe quiet peers, drop silent ones.
    pub fn tick(&mut self, now: Instant) -> Out {
        let timeout = self.t.probe_timeout;
        let mut missed = vec![];
        self.pending.retain(|_, p| {
            let alive = now.duration_since(p.sent) < timeout;
            if !alive && p.probe {
                missed.push(p.peer.clone());
            }
            alive
        });
        for id in missed {
            if let Some(e) = self.peers.get_mut(&id) {
                e.missed = true;
            }
        }

        let t = self.t;
        self.peers.retain(|_, e| {
            let alive = e.last_pong.map_or(e.last_beacon, |p| p.max(e.last_beacon));
            now.duration_since(alive) < t.drop_after
        });
        let live: Vec<String> = self.pending.values().map(|p| p.peer.clone()).collect();

        let mut due = vec![];
        for (id, e) in &self.peers {
            if now.duration_since(e.last_beacon) < t.online_window || e.tries >= t.probe_gaps.len() {
                continue;
            }
            // Never two probes in flight for one peer.
            if live.contains(id) {
                continue;
            }
            let from = match e.last_probe {
                Some(p) => p,
                None => e.last_beacon + t.online_window,
            };
            if now >= from + t.probe_gaps[e.tries] {
                due.push((id.clone(), e.addr));
            }
        }
        let mut out = vec![];
        for (id, addr) in due {
            out.push(self.ping(&id, addr, now, true));
            if let Some(e) = self.peers.get_mut(&id) {
                e.tries += 1;
                e.last_probe = Some(now);
            }
        }
        out
    }

    fn state(&self, e: &Entry, now: Instant) -> PeerState {
        if now.duration_since(e.last_beacon) < self.t.online_window {
            let grace = self.t.one_way_grace;
            let deaf = !e.b.hears_more
                && now.duration_since(e.first_seen) >= grace
                && e.heard_us.map_or(true, |h| now.duration_since(h) >= grace);
            if deaf {
                PeerState::OneWay
            } else {
                PeerState::Online
            }
        } else if e.missed {
            PeerState::Unreachable
        } else {
            PeerState::Quiet
        }
    }

    /// Ids we currently receive beacons from, freshest first (for our `hears`).
    pub fn hears(&self, now: Instant) -> Vec<String> {
        let mut v: Vec<&Entry> = self.peers.values().filter(|e| now.duration_since(e.last_beacon) < self.t.online_window).collect();
        v.sort_by(|a, b| b.last_beacon.cmp(&a.last_beacon));
        v.into_iter().map(|e| e.b.id.clone()).collect()
    }

    pub fn snapshot(&self, now: Instant, now_ms: u64) -> Vec<Peer> {
        let mut v: Vec<Peer> = self
            .peers
            .values()
            .map(|e| {
                let last_seen_ms = match e.last_pong {
                    Some(p) if p > e.last_beacon => now_ms.saturating_sub(now.duration_since(p).as_millis() as u64),
                    _ => e.last_beacon_ms,
                };
                Peer {
                    id: e.b.id.clone(),
                    name: e.b.name.clone(),
                    face: e.b.face.clone(),
                    status: e.b.status.clone(),
                    playing: e.b.playing.clone(),
                    hosting: e.b.hosting.clone(),
                    viewing: e.b.viewing.clone(),
                    addr: e.addr.ip().to_string(),
                    state: self.state(e, now),
                    rtt_ms: e.rtt_ms,
                    last_seen_ms,
                    first_seen_ms: e.first_seen_ms,
                    app: e.b.app.clone(),
                }
            })
            .collect();
        v.sort_by(|a, b| a.first_seen_ms.cmp(&b.first_seen_ms).then_with(|| a.id.cmp(&b.id)));
        v
    }

    /// Hash of what the UI shows (timestamps excluded), to emit only on change.
    pub fn signature(&self, now: Instant) -> u64 {
        let mut h = DefaultHasher::new();
        for p in self.snapshot(now, 0) {
            (&p.id, &p.name, &p.face, &p.status, &p.playing, &p.hosting, &p.viewing, &p.addr, p.state, p.rtt_ms, &p.app).hash(&mut h);
        }
        h.finish()
    }

    pub fn peer_addrs(&self) -> Vec<SocketAddr> {
        self.peers.values().map(|e| e.addr).collect()
    }
}

/* ------------------------------------------------------------------ runtime */

pub type Emit = Arc<dyn Fn(Vec<Peer>) + Send + Sync>;

#[derive(Clone, Debug)]
pub struct LobbyConfig {
    pub port: u16,
    /// Send beacons here instead of the broadcast addresses (tests, manual peers).
    pub targets: Option<Vec<SocketAddr>>,
    pub timings: Timings,
}

impl Default for LobbyConfig {
    fn default() -> Self {
        LobbyConfig { port: LOBBY_PORT, targets: None, timings: Timings::default() }
    }
}

/// State the lobby task shares with the command side (`update`, `peers`).
struct Shared {
    id: String,
    port: u16,
    engine: Mutex<Engine>,
    profile: Mutex<LobbyProfile>,
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// 255.255.255.255 plus a /24 directed broadcast per private LAN address
/// (reaches every adapter on multi-NIC PCs; a wrong guess is harmless).
fn broadcast_targets(port: u16) -> Vec<SocketAddr> {
    let mut out = vec![SocketAddr::from((Ipv4Addr::BROADCAST, port))];
    for a in crate::world_host::host_lan_addresses() {
        if a.iface != "LAN" {
            continue;
        }
        if let Ok(ip) = a.ip.parse::<Ipv4Addr>() {
            let o = ip.octets();
            let addr = SocketAddr::from((Ipv4Addr::new(o[0], o[1], o[2], 255), port));
            if !out.contains(&addr) {
                out.push(addr);
            }
        }
    }
    out
}

/// The beacon socket: shared with other launchers on this PC.
fn bind_listener(port: u16) -> std::io::Result<StdUdpSocket> {
    use socket2::{Domain, Protocol, Socket, Type};
    let s = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    s.set_reuse_address(true)?;
    // BSD/macOS deliver broadcasts to every socket on a port only with SO_REUSEPORT.
    #[cfg(all(unix, not(any(target_os = "linux", target_os = "android", target_os = "solaris", target_os = "illumos", target_os = "cygwin"))))]
    s.set_reuse_port(true)?;
    s.set_nonblocking(true)?;
    s.bind(&SocketAddr::from((Ipv4Addr::UNSPECIFIED, port)).into())?;
    Ok(s.into())
}

/// Windows turns an ICMP "port unreachable" (a ping to a launcher that just
/// closed) into WSAECONNRESET on the socket's next send or recv. Switch that
/// off; std already links ws2_32.
#[cfg(windows)]
fn ignore_icmp_resets(sock: &StdUdpSocket) {
    use std::os::windows::io::AsRawSocket;
    use std::ptr::null_mut;
    #[link(name = "ws2_32")]
    extern "system" {
        fn WSAIoctl(
            s: usize,
            code: u32,
            inbuf: *const std::ffi::c_void,
            inlen: u32,
            outbuf: *mut std::ffi::c_void,
            outlen: u32,
            returned: *mut u32,
            overlapped: *mut std::ffi::c_void,
            completion: *mut std::ffi::c_void,
        ) -> i32;
    }
    const SIO_UDP_CONNRESET: u32 = 0x9800_000C;
    let off: u32 = 0;
    let mut returned = 0u32;
    // SAFETY: valid socket handle, 4-byte BOOL input, no output, synchronous call.
    unsafe {
        WSAIoctl(
            sock.as_raw_socket() as usize,
            SIO_UDP_CONNRESET,
            &off as *const u32 as *const std::ffi::c_void,
            4,
            null_mut(),
            0,
            &mut returned,
            null_mut(),
            null_mut(),
        );
    }
}

#[cfg(not(windows))]
fn ignore_icmp_resets(_sock: &StdUdpSocket) {}

/// Recv errors worth ignoring (WSAECONNRESET can still slip through on Windows).
fn transient(e: &std::io::Error) -> bool {
    matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::ConnectionReset | ErrorKind::Interrupted)
}

/// A running lobby: one thread with a small tokio runtime that waits on both
/// sockets and a 200 ms timer. No blocking receive timeouts: on Windows a
/// timed-out `recvfrom` can drop the datagram that arrives at that moment.
pub struct Lobby {
    shared: Arc<Shared>,
    stop: Option<oneshot::Sender<bool>>,
    thread: Option<JoinHandle<()>>,
}

impl Lobby {
    pub fn start(cfg: LobbyConfig, id: &str, profile: &LobbyProfile, emit: Emit) -> Result<Lobby, String> {
        let listen = bind_listener(cfg.port).map_err(|e| format!("Couldn't listen on UDP port {}: {e}", cfg.port))?;
        let talk = StdUdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| format!("Couldn't open a UDP socket: {e}"))?;
        talk.set_broadcast(true).map_err(|e| e.to_string())?;
        talk.set_nonblocking(true).map_err(|e| e.to_string())?;
        ignore_icmp_resets(&talk);

        let shared = Arc::new(Shared {
            id: id.to_string(),
            port: cfg.port,
            engine: Mutex::new(Engine::new(id, cfg.timings)),
            profile: Mutex::new(clean_profile(profile)),
        });
        let (stop_tx, stop_rx) = oneshot::channel();
        let task = shared.clone();
        let thread = std::thread::Builder::new()
            .name("lan-lobby".into())
            .spawn(move || {
                let rt = match tokio::runtime::Builder::new_current_thread().enable_all().build() {
                    Ok(rt) => rt,
                    Err(e) => return eprintln!("[cultforge] lan lobby runtime: {e}"),
                };
                rt.block_on(run(task, cfg, listen, talk, emit, stop_rx));
            })
            .map_err(|e| e.to_string())?;
        Ok(Lobby { shared, stop: Some(stop_tx), thread: Some(thread) })
    }

    pub fn update(&self, profile: &LobbyProfile) {
        // The change rides the next regular beacon: never faster than the interval.
        *self.shared.profile.lock().unwrap() = clean_profile(profile);
    }

    pub fn peers(&self) -> Vec<Peer> {
        self.shared.engine.lock().unwrap().snapshot(Instant::now(), now_ms())
    }

    pub fn id(&self) -> &str {
        &self.shared.id
    }

    pub fn port(&self) -> u16 {
        self.shared.port
    }

    /// Stop. With `bye`, peers are told so they drop us at once instead of
    /// probing us into "unreachable".
    pub fn halt(mut self, bye: bool) {
        if let Some(tx) = self.stop.take() {
            let _ = tx.send(bye);
        }
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Drop for Lobby {
    fn drop(&mut self) {
        if let Some(tx) = self.stop.take() {
            let _ = tx.send(false);
        }
    }
}

async fn send_all(sock: &UdpSocket, out: Out) {
    for (to, bytes) in out {
        // A stray ICMP error reported on this send drops the datagram: retry once.
        if let Err(e) = sock.send_to(&bytes, to).await {
            if e.kind() == ErrorKind::ConnectionReset {
                let _ = sock.send_to(&bytes, to).await;
            }
        }
    }
}

async fn run(s: Arc<Shared>, cfg: LobbyConfig, listen: StdUdpSocket, talk: StdUdpSocket, emit: Emit, mut stop: oneshot::Receiver<bool>) {
    let (listen, talk) = match (UdpSocket::from_std(listen), UdpSocket::from_std(talk)) {
        (Ok(l), Ok(t)) => (l, t),
        _ => return eprintln!("[cultforge] lan lobby: couldn't register sockets"),
    };
    let t = cfg.timings;
    let mut buf_l = [0u8; MAX_PACKET];
    let mut buf_t = [0u8; MAX_PACKET];
    let mut timer = tokio::time::interval(Duration::from_millis(200));
    timer.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut targets: Option<(Instant, Vec<SocketAddr>)> = None;
    let mut targets_now = |port: u16| -> Vec<SocketAddr> {
        if let Some(fixed) = &cfg.targets {
            return fixed.clone();
        }
        match &targets {
            Some((at, list)) if at.elapsed() < TARGETS_TTL => list.clone(),
            _ => {
                let list = broadcast_targets(port);
                targets = Some((Instant::now(), list.clone()));
                list
            }
        }
    };
    let handle = |bytes: &[u8], from: SocketAddr| s.engine.lock().unwrap().handle(bytes, from, Instant::now(), now_ms());
    let mut next_beacon = Instant::now();
    let mut last_sig = Engine::new("", t).signature(Instant::now());
    let mut last_emit: Option<Instant> = None;
    let mut backoff = false;

    let bye = loop {
        if backoff {
            backoff = false;
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        let out = tokio::select! {
            r = &mut stop => break r.unwrap_or(false),
            r = listen.recv_from(&mut buf_l) => match r {
                Ok((n, from)) => handle(&buf_l[..n], from),
                Err(e) => { backoff = !transient(&e); vec![] }
            },
            r = talk.recv_from(&mut buf_t) => match r {
                Ok((n, from)) => handle(&buf_t[..n], from),
                Err(e) => { backoff = !transient(&e); vec![] }
            },
            _ = timer.tick() => {
                let now = Instant::now();
                let mut out = vec![];
                if now >= next_beacon {
                    next_beacon = now + t.beacon_every;
                    let hears = s.engine.lock().unwrap().hears(now);
                    let pkt = build_beacon(&s.id, &s.profile.lock().unwrap(), &hears);
                    out.extend(targets_now(s.port).into_iter().map(|a| (a, pkt.clone())));
                }
                let (probes, sig) = {
                    let mut e = s.engine.lock().unwrap();
                    let probes = e.tick(now);
                    (probes, e.signature(now))
                };
                out.extend(probes);
                // Coalesce: at most one event per EMIT_GAP, only when something visible changed.
                if sig != last_sig && last_emit.map_or(true, |at| now.duration_since(at) >= EMIT_GAP) {
                    last_sig = sig;
                    last_emit = Some(now);
                    let peers = s.engine.lock().unwrap().snapshot(now, now_ms());
                    emit(peers);
                }
                out
            }
        };
        send_all(&talk, out).await;
    };

    if bye {
        let pkt = small_packet("bye", &s.id, None);
        let mut to = targets_now(s.port);
        to.extend(s.engine.lock().unwrap().peer_addrs());
        send_all(&talk, to.into_iter().map(|a| (a, pkt.clone())).collect()).await;
    }
}

/* ----------------------------------------------------------- Tauri commands */

static LOBBY: Lazy<Mutex<Option<Lobby>>> = Lazy::new(|| Mutex::new(None));
static LAST_ERROR: Lazy<Mutex<Option<String>>> = Lazy::new(|| Mutex::new(None));
static FALLBACK_ID: Lazy<String> = Lazy::new(|| uuid::Uuid::new_v4().simple().to_string()[..12].to_string());

fn status_of(lobby: &Option<Lobby>) -> LobbyStatus {
    LobbyStatus {
        running: lobby.is_some(),
        port: lobby.as_ref().map_or(LOBBY_PORT, |l| l.port()),
        id: lobby.as_ref().map_or_else(|| FALLBACK_ID.clone(), |l| l.id().to_string()),
        error: LAST_ERROR.lock().unwrap().clone(),
    }
}

/// Start broadcasting (or just update the profile if already running).
#[tauri::command]
pub async fn lobby_start(app: AppHandle, profile: LobbyProfile) -> Result<LobbyStatus, String> {
    let mut guard = LOBBY.lock().unwrap();
    if let Some(l) = guard.as_ref() {
        l.update(&profile);
        return Ok(status_of(&guard));
    }
    let id = profile.id.as_deref().and_then(clean_id).unwrap_or_else(|| FALLBACK_ID.clone());
    let emit: Emit = Arc::new(move |peers: Vec<Peer>| {
        let _ = app.emit("lan-lobby", peers);
    });
    match Lobby::start(LobbyConfig::default(), &id, &profile, emit) {
        Ok(l) => {
            *LAST_ERROR.lock().unwrap() = None;
            *guard = Some(l);
            Ok(status_of(&guard))
        }
        Err(e) => {
            *LAST_ERROR.lock().unwrap() = Some(e.clone());
            Err(e)
        }
    }
}

/// Change name/face/status/hosting without restarting.
#[tauri::command(async)]
pub fn lobby_update(profile: LobbyProfile) -> Result<(), String> {
    match LOBBY.lock().unwrap().as_ref() {
        Some(l) => {
            l.update(&profile);
            Ok(())
        }
        None => Err("The LAN lobby isn't running.".into()),
    }
}

#[tauri::command]
pub async fn lobby_stop() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(stop_lobby).await.map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn lobby_peers() -> Vec<Peer> {
    LOBBY.lock().unwrap().as_ref().map(|l| l.peers()).unwrap_or_default()
}

#[tauri::command(async)]
pub fn lobby_status() -> LobbyStatus {
    status_of(&LOBBY.lock().unwrap())
}

/// Stop the lobby and say goodbye (app exit, `lobby_stop`).
pub fn stop_lobby() {
    let lobby = LOBBY.lock().map(|mut g| g.take()).unwrap_or(None);
    if let Some(l) = lobby {
        l.halt(true);
    }
}

/* -------------------------------------------------------------------- tests */

#[cfg(test)]
mod tests {
    use super::*;

    const ME: &str = "me0000000001";
    const PEER: &str = "peer00000001";

    fn addr(port: u16) -> SocketAddr {
        SocketAddr::from(([192, 168, 1, 20], port))
    }

    fn secs(n: u64) -> Duration {
        Duration::from_secs(n)
    }

    fn profile(name: &str) -> LobbyProfile {
        LobbyProfile { id: None, name: name.into(), face: "ab12cd".repeat(64), status: "idle".into(), playing: None, hosting: None, viewing: None }
    }

    fn beacon(id: &str, hears: &[&str]) -> Vec<u8> {
        build_beacon(id, &clean_profile(&profile("Kestrel")), &hears.iter().map(|s| s.to_string()).collect::<Vec<_>>())
    }

    fn state(e: &Engine, now: Instant) -> Option<PeerState> {
        e.snapshot(now, 0).into_iter().find(|p| p.id == PEER).map(|p| p.state)
    }

    fn nonce_of(pkt: &[u8]) -> u32 {
        match parse_packet(pkt) {
            Some(Packet::Ping { n, .. }) => n,
            other => panic!("expected a ping, got {other:?}"),
        }
    }

    #[test]
    fn beacon_roundtrip() {
        let mut p = profile("  Nova  ");
        p.status = "hosting".into();
        p.hosting = Some(Hosting { world: "Skyblock".into(), port: 25565, mc: "1.21.4".into(), loader: "fabric".into(), build: "Sky".into() });
        let bytes = build_beacon(PEER, &clean_profile(&p), &[ME.to_string()]);
        assert!(bytes.len() <= MAX_BEACON);
        let Some(Packet::Beacon(b)) = parse_packet(&bytes) else { panic!("not a beacon") };
        assert_eq!(b.v, 1);
        assert_eq!(b.id, PEER);
        assert_eq!(b.name, "Nova");
        assert_eq!(b.face.len(), FACE_LEN);
        assert_eq!(b.status, "hosting");
        assert_eq!(b.hosting.as_ref().map(|h| h.port), Some(25565));
        assert_eq!(b.hears, vec![ME.to_string()]);
        assert_eq!(b.app, APP_VERSION);
    }

    #[test]
    fn rejects_malformed() {
        assert_eq!(parse_packet(b"hello"), None);
        assert_eq!(parse_packet(b"[1,2,3]"), None);
        assert_eq!(parse_packet(br#"{"v":2,"id":"abc"}"#), None);
        assert_eq!(parse_packet(br#"{"id":"abc"}"#), None);
        assert_eq!(parse_packet(br#"{"v":1}"#), None);
        assert_eq!(parse_packet(br#"{"v":1,"id":"bad id!"}"#), None);
        assert_eq!(parse_packet(br#"{"v":1,"id":"abc","t":"nope"}"#), None);
        assert_eq!(parse_packet(br#"{"v":1,"id":"abc","t":"ping"}"#), None);
        assert_eq!(parse_packet(br#"{"v":1,"id":"abc","hosting":{"port":"x"}}"#), None);
        assert_eq!(parse_packet(&vec![b' '; MAX_PACKET + 1]), None);
        assert_eq!(parse_packet(br#"{"v":1,"id":"abc","t":"ping","n":7}"#), Some(Packet::Ping { id: "abc".into(), n: 7 }));
        assert_eq!(parse_packet(br#"{"v":1,"id":"abc","t":"bye"}"#), Some(Packet::Bye { id: "abc".into() }));
    }

    #[test]
    fn sanitises_fields() {
        let raw = format!(
            r#"{{"v":1,"id":"abc","name":"{}","face":"{}","status":"dancing","hosting":{{"port":0}},"hears":["ok","no way"]}}"#,
            "N".repeat(80),
            "AB12CD".repeat(64)
        );
        let Some(Packet::Beacon(b)) = parse_packet(raw.as_bytes()) else { panic!() };
        assert_eq!(b.name.len(), 32);
        assert_eq!(b.face, "ab12cd".repeat(64));
        assert_eq!(b.status, "idle");
        assert_eq!(b.hosting, None);
        assert_eq!(b.hears, vec!["ok".to_string()]);
        let Some(Packet::Beacon(b)) = parse_packet(br#"{"v":1,"id":"abc","face":"123","name":"  "}"#) else { panic!() };
        assert_eq!(b.face, "");
        assert_eq!(b.name, "Player");
        // "hosting" without a world falls back.
        let mut p = profile("x");
        p.status = "hosting".into();
        assert_eq!(clean_profile(&p).status, "idle");
    }

    #[test]
    fn beacon_fits_with_many_peers() {
        let hears: Vec<String> = (0..200).map(|i| format!("peer-{i:035}")).collect();
        let mut p = profile(&"W".repeat(32));
        p.playing = Some(Playing { build: "B".repeat(48), mc: "1.21.4".into(), loader: "neoforge".into() });
        let bytes = build_beacon(ME, &clean_profile(&p), &hears);
        assert!(bytes.len() <= MAX_BEACON, "{}", bytes.len());
        let Some(Packet::Beacon(b)) = parse_packet(&bytes) else { panic!() };
        assert!(b.hears_more);
        assert!(!b.hears.is_empty());
        assert_eq!(b.face.len(), FACE_LEN);
    }

    #[test]
    fn ignores_own_beacons() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        assert!(e.handle(&beacon(ME, &[]), addr(5000), t0, 0).is_empty());
        assert!(e.snapshot(t0, 0).is_empty());
    }

    #[test]
    fn quiet_probe_backoff_unreachable_drop() {
        let t = Timings::default();
        let mut e = Engine::new(ME, t);
        let t0 = Instant::now();
        // Discovery: exactly one ping, answered for latency.
        let out = e.handle(&beacon(PEER, &[ME]), addr(5000), t0, 1_000);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].0, addr(5000));
        let n = nonce_of(&out[0].1);
        e.handle(&small_packet("pong", PEER, Some(n)), addr(5000), t0 + Duration::from_millis(3), 1_003);
        let p = &e.snapshot(t0 + secs(1), 2_000)[0];
        assert_eq!(p.rtt_ms, Some(3));
        assert_eq!(p.state, PeerState::Online);
        assert_eq!(p.addr, "192.168.1.20");

        // Beacons stop: quiet at 10 s, no probe until 15 s.
        for s in 1..15 {
            assert!(e.tick(t0 + secs(s)).is_empty(), "probe too early at {s}s");
        }
        assert_eq!(state(&e, t0 + secs(10)), Some(PeerState::Quiet));
        let probe = e.tick(t0 + secs(15));
        assert_eq!(probe.len(), 1);
        assert!(e.tick(t0 + secs(16)).is_empty(), "one probe per step");
        // Unanswered after the timeout: unreachable.
        assert!(e.tick(t0 + secs(19)).is_empty());
        assert_eq!(state(&e, t0 + secs(19)), Some(PeerState::Unreachable));
        // Second probe 15 s after the first, third 45 s after that, then nothing.
        assert!(e.tick(t0 + secs(29)).is_empty());
        assert_eq!(e.tick(t0 + secs(30)).len(), 1);
        assert!(e.tick(t0 + secs(74)).is_empty());
        assert_eq!(e.tick(t0 + secs(75)).len(), 1);
        let mut later = 0;
        for s in 76..120 {
            later += e.tick(t0 + secs(s)).len();
        }
        assert_eq!(later, 0, "max three probes");
        assert_eq!(state(&e, t0 + secs(119)), Some(PeerState::Unreachable));
        e.tick(t0 + secs(121));
        assert_eq!(state(&e, t0 + secs(121)), None, "dropped after 2 min of silence");
    }

    #[test]
    fn pong_and_beacon_recover() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        e.handle(&beacon(PEER, &[ME]), addr(5000), t0, 0);
        e.tick(t0 + secs(5)); // discovery ping times out (not a probe)
        assert_eq!(state(&e, t0 + secs(5)), Some(PeerState::Online));
        let probe = e.tick(t0 + secs(15));
        let n = nonce_of(&probe[0].1);
        // A pong from someone else's id is ignored.
        e.handle(&small_packet("pong", "intruder", Some(n)), addr(5000), t0 + secs(16), 0);
        e.tick(t0 + secs(19));
        assert_eq!(state(&e, t0 + secs(19)), Some(PeerState::Unreachable));
        let probe = e.tick(t0 + secs(30));
        let n = nonce_of(&probe[0].1);
        e.handle(&small_packet("pong", PEER, Some(n)), addr(5000), t0 + secs(30) + Duration::from_millis(40), 0);
        assert_eq!(state(&e, t0 + secs(31)), Some(PeerState::Quiet));
        assert_eq!(e.snapshot(t0 + secs(31), 0)[0].rtt_ms, Some(40));
        // Beacons come back: online, probe schedule reset.
        e.handle(&beacon(PEER, &[ME]), addr(5001), t0 + secs(40), 0);
        assert_eq!(state(&e, t0 + secs(40)), Some(PeerState::Online));
        assert_eq!(e.peer_addrs(), vec![addr(5001)]);
        assert!(e.tick(t0 + secs(54)).is_empty());
        assert_eq!(e.tick(t0 + secs(55)).len(), 1);
    }

    #[test]
    fn one_way_detection() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        let mut at = 0;
        while at <= 20 {
            e.handle(&beacon(PEER, &[]), addr(5000), t0 + secs(at), 0);
            at += 4;
        }
        assert_eq!(state(&e, t0 + secs(14)), Some(PeerState::Online), "grace period");
        assert_eq!(state(&e, t0 + secs(20)), Some(PeerState::OneWay));
        // They start hearing us.
        e.handle(&beacon(PEER, &["x", ME]), addr(5000), t0 + secs(24), 0);
        assert_eq!(state(&e, t0 + secs(24)), Some(PeerState::Online));
        // ...and stop again for 15 s.
        for s in [28, 32, 36, 39] {
            e.handle(&beacon(PEER, &["x"]), addr(5000), t0 + secs(s), 0);
        }
        assert_eq!(state(&e, t0 + secs(38)), Some(PeerState::Online));
        assert_eq!(state(&e, t0 + secs(39)), Some(PeerState::OneWay));
        // A truncated hears list proves nothing.
        let mut b: Value = serde_json::from_slice(&beacon(PEER, &["x"])).unwrap();
        b["hearsMore"] = json!(true);
        e.handle(&serde_json::to_vec(&b).unwrap(), addr(5000), t0 + secs(40), 0);
        assert_eq!(state(&e, t0 + secs(40)), Some(PeerState::Online));
    }

    #[test]
    fn retries_a_lost_latency_ping_once() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        assert_eq!(e.handle(&beacon(PEER, &[ME]), addr(5000), t0, 0).len(), 1);
        // Still waiting for that pong: no second ping.
        assert!(e.handle(&beacon(PEER, &[ME]), addr(5000), t0 + secs(2), 0).is_empty());
        e.tick(t0 + secs(5)); // the discovery ping times out
        let retry = e.handle(&beacon(PEER, &[ME]), addr(5000), t0 + secs(6), 0);
        assert_eq!(retry.len(), 1);
        e.tick(t0 + secs(11));
        for s in [12, 16, 20, 24] {
            assert!(e.handle(&beacon(PEER, &[ME]), addr(5000), t0 + secs(s), 0).is_empty(), "no periodic pings");
        }
        assert_eq!(e.snapshot(t0 + secs(24), 0)[0].rtt_ms, None);
    }

    #[test]
    fn hears_lists_fresh_peers_only() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        e.handle(&beacon("old", &[]), addr(1), t0, 0);
        e.handle(&beacon("new", &[]), addr(2), t0 + secs(8), 0);
        assert_eq!(e.hears(t0 + secs(9)), vec!["new".to_string(), "old".to_string()]);
        assert_eq!(e.hears(t0 + secs(11)), vec!["new".to_string()]);
    }

    #[test]
    fn answers_pings_without_flooding() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        let ping = small_packet("ping", PEER, Some(42));
        let out = e.handle(&ping, addr(9), t0, 0);
        assert_eq!(out.len(), 1);
        assert_eq!(parse_packet(&out[0].1), Some(Packet::Pong { id: ME.into(), n: 42 }));
        assert!(e.handle(&ping, addr(9), t0 + Duration::from_millis(300), 0).is_empty());
        assert_eq!(e.handle(&ping, addr(9), t0 + secs(2), 0).len(), 1);
        assert!(e.handle(&small_packet("ping", ME, Some(1)), addr(9), t0 + secs(5), 0).is_empty());
        // A pong nobody asked for does nothing.
        assert!(e.handle(&small_packet("pong", PEER, Some(1)), addr(9), t0, 0).is_empty());
    }

    #[test]
    fn bye_removes_peer() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        e.handle(&beacon(PEER, &[]), addr(5000), t0, 0);
        let sig = e.signature(t0);
        e.handle(&small_packet("bye", PEER, None), addr(5000), t0 + secs(1), 0);
        assert!(e.snapshot(t0, 0).is_empty());
        assert_ne!(sig, e.signature(t0));
    }

    #[test]
    fn signature_ignores_time_only_changes() {
        let mut e = Engine::new(ME, Timings::default());
        let t0 = Instant::now();
        e.handle(&beacon(PEER, &[ME]), addr(5000), t0, 0);
        let a = e.signature(t0);
        e.handle(&beacon(PEER, &[ME]), addr(5000), t0 + secs(4), 4_000);
        assert_eq!(a, e.signature(t0 + secs(4)));
    }

    /* ------------------------------------------------ real sockets (ignored) */

    fn fast() -> Timings {
        Timings {
            beacon_every: Duration::from_millis(250),
            online_window: Duration::from_millis(900),
            one_way_grace: Duration::from_millis(1500),
            probe_gaps: [Duration::from_millis(300), Duration::from_millis(600), Duration::from_millis(1200)],
            probe_timeout: Duration::from_millis(400),
            drop_after: Duration::from_secs(6),
        }
    }

    fn wait_for(what: &str, secs: u64, mut f: impl FnMut() -> bool) {
        let end = Instant::now() + Duration::from_secs(secs);
        while Instant::now() < end {
            if f() {
                println!("ok: {what}");
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        panic!("timed out waiting for: {what}");
    }

    fn counter() -> (Emit, Arc<Mutex<usize>>) {
        let n = Arc::new(Mutex::new(0usize));
        let c = n.clone();
        (Arc::new(move |_| *c.lock().unwrap() += 1), n)
    }

    /// Two lobbies on loopback, beacons sent straight to each other's port.
    /// `cargo test --lib lan_lobby -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn smoke_two_lobbies_loopback() {
        let lo = |p: u16| SocketAddr::from((Ipv4Addr::LOCALHOST, p));
        let cfg = |port: u16, to: u16| LobbyConfig { port, targets: Some(vec![lo(to)]), timings: fast() };
        let (ea, emits_a) = counter();
        let (eb, _) = counter();
        let mut pa = profile("Alpha");
        pa.status = "hosting".into();
        pa.hosting = Some(Hosting { world: "Spawn".into(), port: 25565, mc: "1.21.4".into(), loader: "fabric".into(), build: "Sky".into() });
        let a = Lobby::start(cfg(47911, 47912), "alpha", &pa, ea).unwrap();
        let b = Lobby::start(cfg(47912, 47911), "bravo", &profile("Bravo"), eb).unwrap();

        let online = |l: &Lobby, id: &str| l.peers().iter().any(|p| p.id == id && p.state == PeerState::Online && p.rtt_ms.is_some());
        let brief = |l: &Lobby| l.peers().iter().map(|p| format!("{} {:?} rtt={:?}", p.id, p.state, p.rtt_ms)).collect::<Vec<_>>();
        let end = Instant::now() + Duration::from_secs(5);
        while !online(&a, "bravo") && Instant::now() < end {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(online(&a, "bravo"), "a: {:?} b: {:?}", brief(&a), brief(&b));
        wait_for("b sees a online with latency", 5, || online(&b, "alpha"));
        let pb = b.peers().into_iter().find(|p| p.id == "alpha").unwrap();
        println!("b sees {pb:?}");
        assert_eq!(pb.hosting.as_ref().map(|h| h.world.as_str()), Some("Spawn"));
        assert_eq!(pb.addr, "127.0.0.1");
        // After the one-way grace both still hear each other.
        std::thread::sleep(Duration::from_millis(1800));
        assert!(online(&a, "bravo") && online(&b, "alpha"), "a: {:?} b: {:?}", a.peers(), b.peers());

        // Profile changes ride the next beacon.
        let mut pb2 = profile("Bravo");
        pb2.status = "playing".into();
        pb2.playing = Some(Playing { build: "Vanilla".into(), mc: "1.21.4".into(), loader: "vanilla".into() });
        b.update(&pb2);
        wait_for("a sees b playing", 3, || a.peers().iter().any(|p| p.id == "bravo" && p.status == "playing"));

        // B vanishes without a goodbye: quiet, then unreachable after a missed probe.
        b.halt(false);
        wait_for("a sees b quiet", 3, || a.peers().iter().any(|p| p.id == "bravo" && p.state == PeerState::Quiet));
        wait_for("a sees b unreachable", 4, || a.peers().iter().any(|p| p.id == "bravo" && p.state == PeerState::Unreachable));
        wait_for("a drops b", 10, || a.peers().is_empty());
        let emitted = *emits_a.lock().unwrap();
        println!("a emitted {emitted} lobby events");
        assert!(emitted >= 3 && emitted < 40, "{emitted}");

        // A goodbye drops a peer at once.
        let (ec, _) = counter();
        let c = Lobby::start(cfg(47912, 47911), "charlie", &profile("Charlie"), ec).unwrap();
        wait_for("a sees c", 5, || online(&a, "charlie"));
        c.halt(true);
        wait_for("a drops c on bye", 2, || a.peers().is_empty());
        a.halt(true);
    }

    /// Two lobbies on ONE shared port using real broadcast (as two launchers on
    /// one PC would). Needs a network with an IPv4 broadcast route.
    #[test]
    #[ignore]
    fn smoke_shared_port_broadcast() {
        let cfg = || LobbyConfig { port: 47913, targets: None, timings: fast() };
        let (ea, _) = counter();
        let (eb, _) = counter();
        let a = Lobby::start(cfg(), "alpha", &profile("Alpha"), ea).unwrap();
        let b = Lobby::start(cfg(), "bravo", &profile("Bravo"), eb).unwrap();
        println!("targets: {:?}", broadcast_targets(47913));
        wait_for("a sees b over broadcast", 6, || a.peers().iter().any(|p| p.id == "bravo"));
        wait_for("b sees a over broadcast", 6, || b.peers().iter().any(|p| p.id == "alpha"));
        wait_for("latency measured both ways", 6, || {
            a.peers().iter().any(|p| p.rtt_ms.is_some()) && b.peers().iter().any(|p| p.rtt_ms.is_some())
        });
        std::thread::sleep(Duration::from_millis(1800));
        println!("a: {:?}", a.peers().iter().map(|p| (&p.id, p.state, p.rtt_ms, &p.addr)).collect::<Vec<_>>());
        println!("b: {:?}", b.peers().iter().map(|p| (&p.id, p.state, p.rtt_ms, &p.addr)).collect::<Vec<_>>());
        assert!(a.peers().iter().all(|p| p.state == PeerState::Online));
        assert!(b.peers().iter().all(|p| p.state == PeerState::Online));
        a.halt(true);
        b.halt(true);
    }

    /// One lobby per PROCESS on the real port setup (shared port, broadcast).
    /// Start it twice at once with different `LOBBY_ID`s; each must find the
    /// other within 8 s: `LOBBY_ID=one cargo test --lib smoke_process -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn smoke_process() {
        let Ok(id) = std::env::var("LOBBY_ID") else {
            return println!("skipped: needs LOBBY_ID and a second process (see doc comment)");
        };
        let (e, _) = counter();
        let cfg = LobbyConfig { port: 47914, targets: None, timings: fast() };
        let me = Lobby::start(cfg, &id, &profile(&id), e).unwrap();
        wait_for("another process online with latency", 8, || {
            me.peers().iter().any(|p| p.id != id && p.state == PeerState::Online && p.rtt_ms.is_some())
        });
        // Keep beaconing a little so the other process can finish too.
        std::thread::sleep(Duration::from_millis(2500));
        for p in me.peers() {
            println!("[{id}] sees {} {:?} rtt={:?}ms at {}", p.id, p.state, p.rtt_ms, p.addr);
        }
        me.halt(true);
    }
}
