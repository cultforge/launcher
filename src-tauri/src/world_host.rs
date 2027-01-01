//! Host a build's world as a local dedicated server (LAN, Tailscale or a
//! forwarded port).
//!
//! * Server runtimes are shared per (Minecraft, loader, loader version) under
//!   `{cultforge_data_root}/servers/runtime/{mc}-{loader}-{loaderVersion}/`.
//! * Each build gets a working dir `{cultforge_data_root}/servers/{buildId}/`
//!   (server.properties, eula.txt, ops/whitelist, mods/, config/, logs/).
//! * The world runs IN PLACE via vanilla's `--universe <instance>/saves
//!   --world <folder>`; nothing is copied.
//!
//! Events: `host-progress` (runtime downloads/installs), `host-log` (one per
//! console line), `host-state` (a [`HostStatus`] whenever it changes).

use futures_util::StreamExt;
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha1::{Digest, Sha1};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, TcpListener, UdpSocket};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

const USER_AGENT: &str = "CultForge/2.4.0 (launcher; world-host)";
const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_META: &str = "https://meta.fabricmc.net/v2";
const FORGE_MAVEN: &str = "https://maven.minecraftforge.net";
const NEOFORGE_MAVEN: &str = "https://maven.neoforged.net/releases";
const RUNTIME_MARKER: &str = "cultforge-runtime.json";
const MODS_MANIFEST: &str = "cultforge-mods.json";
const LOG_LINES: usize = 500;
const LAN_GROUP: &str = "224.0.2.60:4445";

/// Mods that only make sense on the client (renderers, HUDs, menus). Matched
/// against the jar name's words, so "sodium" also catches "sodium-extra".
const CLIENT_ONLY: &[&str] = &[
    "sodium",
    "iris",
    "irisshaders",
    "oculus",
    "embeddium",
    "rubidium",
    "magnesium",
    "optifine",
    "optifabric",
    "modmenu",
    "zoomify",
    "xaerominimap",
    "xaeros minimap",
    "xaero minimap",
    "xaeroworldmap",
    "xaeros world map",
    "xaero world map",
    "betterf3",
    "entityculling",
    "continuity",
    "lambdynamiclights",
    "dynamic lights",
    "indium",
    "reeses sodium options",
    "immediatelyfast",
    "moreculling",
    "enhancedblockentities",
    "cit resewn",
    "entitytexturefeatures",
    "entity texture features",
    "entity model features",
    "notenoughanimations",
    "skinlayers3d",
    "3dskinlayers",
    "fancymenu",
    "drippyloadingscreen",
    "mousetweaks",
    "mouse tweaks",
    "controlling",
    "legendarytooltips",
    "chat heads",
    "chatheads",
    "freecam",
    "replaymod",
    "litematica",
    "minihud",
    "tweakeroo",
    "malilib",
    "visuality",
    "fallingleaves",
    "falling leaves",
    "ambientsounds",
    "betterthirdperson",
    "shulkerboxtooltip",
    "sodiumextra",
    "sodiumdynamiclights",
    "sodiumoptionsapi",
    "dynamiclights",
    "chloride",
    "advancementplaques",
    "ambientenvironment",
    "presencefootsteps",
    "presence footsteps",
    "simplediscordrichpresence",
    "discord rich presence",
    "betterpingdisplay",
    "fpsreducer",
];

/* ------------------------------------------------------------------ types */

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostPrepareArgs {
    pub build_id: String,
    pub mc: String,
    pub loader: String,
    pub loader_version: Option<String>,
    pub java_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostPrepared {
    pub runtime_dir: String,
    pub ready: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostStartArgs {
    pub build_id: String,
    pub instance_dir: String,
    pub world_name: String,
    pub port: u16,
    pub max_players: u32,
    pub motd: String,
    pub online_mode: bool,
    pub pvp: bool,
    /// peaceful | easy | normal | hard
    pub difficulty: String,
    /// survival | creative | adventure | spectator
    pub gamemode: String,
    pub gui: bool,
    pub memory_mb: u32,
    pub java_hint: Option<String>,
    pub eula_accepted: bool,
    #[serde(default)]
    pub exclude_mods: Vec<String>,
    /// Optional: lets host_start prepare the runtime itself.
    pub mc: Option<String>,
    pub loader: Option<String>,
    pub loader_version: Option<String>,
    pub allow_flight: Option<bool>,
    pub view_distance: Option<u32>,
    pub simulation_distance: Option<u32>,
    pub white_list: Option<bool>,
    pub command_blocks: Option<bool>,
    /// Extra JVM options, checked like the game's own.
    #[serde(default)]
    pub jvm_args: Vec<String>,
    /// Players to `op` once the server is up.
    #[serde(default)]
    pub ops: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostStatus {
    pub build_id: String,
    pub world_name: String,
    pub port: u16,
    pub pid: Option<u32>,
    pub started_ms: u64,
    /// preparing | starting | running | stopping | stopped | crashed
    pub state: String,
    pub players: Vec<String>,
    pub gui: bool,
    pub message: Option<String>,
    pub server_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostLogLine {
    pub build_id: String,
    pub line: String,
    /// INFO | WARN | ERROR | CMD
    pub level: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostProgress {
    pub build_id: String,
    /// java | download | install | ready | error
    pub phase: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanAddress {
    pub ip: String,
    /// "LAN", "Tailscale" or "Public"
    pub iface: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostMod {
    pub file_name: String,
    pub name: String,
    pub client_only: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeMarker {
    loader: String,
    mc: String,
    loader_version: String,
    /// Run with `-jar {jar}` (vanilla, Fabric, legacy Forge).
    jar: Option<String>,
    /// Run with `@{args_file}` (Forge 1.17+, NeoForge); absolute paths inside.
    args_file: Option<String>,
    /// Vanilla server jar (Fabric reads it via fabric-server-launcher.properties).
    server_jar: Option<String>,
}

struct Runtime {
    dir: PathBuf,
    marker: RuntimeMarker,
}

struct Host {
    session: u64,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    status: HostStatus,
    logs: VecDeque<(String, String)>,
    stop_requested: bool,
    ready: bool,
    ops: Vec<String>,
    last_problem: Option<String>,
}

static HOSTS: Lazy<Mutex<HashMap<String, Host>>> = Lazy::new(|| Mutex::new(HashMap::new()));
/// Runtime chosen by the last host_prepare per build.
static PREPARED: Lazy<Mutex<HashMap<String, PathBuf>>> = Lazy::new(|| Mutex::new(HashMap::new()));
static SESSION: AtomicU64 = AtomicU64::new(1);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn servers_root() -> PathBuf {
    crate::paths::cultforge_data_root().join("servers")
}

fn runtime_root() -> PathBuf {
    servers_root().join("runtime")
}

fn normalize_loader(loader: &str) -> Result<&'static str, String> {
    match loader.trim().to_ascii_lowercase().as_str() {
        "" | "vanilla" | "minecraft" => Ok("vanilla"),
        "fabric" => Ok("fabric"),
        "forge" => Ok("forge"),
        "neoforge" => Ok("neoforge"),
        "quilt" => Err("Quilt servers aren't supported yet.".into()),
        other => Err(format!("Hosting isn't supported for {other} builds.")),
    }
}

fn java_cli_path(java: &str) -> PathBuf {
    let path = PathBuf::from(java);
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let cli = match name.as_str() {
        "javaw.exe" => path.with_file_name("java.exe"),
        "javaw" => path.with_file_name("java"),
        _ => return path,
    };
    if cli.is_file() {
        cli
    } else {
        path
    }
}

/// Java major for a Minecraft release (same rule as the frontend's javaForMc).
fn java_for_mc(mc: &str) -> u32 {
    let mut parts = mc.split('.');
    let major: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(1);
    if major != 1 {
        return 21;
    }
    let minor: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let patch: u32 = parts
        .next()
        .and_then(|s| s.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().ok())
        .unwrap_or(0);
    if minor > 20 || (minor == 20 && patch >= 5) {
        21
    } else if minor >= 17 {
        17
    } else {
        8
    }
}

async fn java_for(app: &AppHandle, hint: Option<&str>, mc: &str) -> Result<PathBuf, String> {
    let hint = hint
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| java_for_mc(mc).to_string());
    let info = crate::java_runtime::ensure_java(app.clone(), Some(hint), Some(true)).await?;
    Ok(java_cli_path(&info.path))
}

/* ---------------------------------------------------------------- events */

fn emit_progress(app: &AppHandle, build_id: &str, phase: &str, done: u64, total: u64, message: &str) {
    let _ = app.emit(
        "host-progress",
        HostProgress {
            build_id: build_id.to_string(),
            phase: phase.to_string(),
            downloaded_bytes: done,
            total_bytes: total,
            message: message.to_string(),
        },
    );
}

fn emit_state(app: &AppHandle, status: &HostStatus) {
    let _ = app.emit("host-state", status);
}

fn emit_log(app: &AppHandle, build_id: &str, line: &str, level: &str) {
    let _ = app.emit(
        "host-log",
        HostLogLine {
            build_id: build_id.to_string(),
            line: line.to_string(),
            level: level.to_string(),
        },
    );
}

fn push_log(host: &mut Host, line: &str, level: &str) {
    if host.logs.len() >= LOG_LINES {
        host.logs.pop_front();
    }
    host.logs.push_back((line.to_string(), level.to_string()));
}

/* ------------------------------------------------------------- downloads */

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .redirect(reqwest::redirect::Policy::limited(8))
        .build()
        .map_err(|e| format!("HTTP client: {e}"))
}

async fn get_json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    crate::downloads::fetch::assert_allowed_url(url)?;
    client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Request failed ({url}): {e}"))?
        .error_for_status()
        .map_err(|e| format!("HTTP error ({url}): {e}"))?
        .json()
        .await
        .map_err(|e| format!("Invalid JSON ({url}): {e}"))
}

fn sha1_of(path: &Path) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let mut hasher = Sha1::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

/// Download `url` to `dest` (skipped when it's already there and matches `sha1`).
async fn download(
    app: &AppHandle,
    build_id: &str,
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    sha1: Option<&str>,
    label: &str,
) -> Result<(), String> {
    if dest.is_file() {
        match sha1 {
            Some(want) if sha1_of(dest).is_some_and(|h| h.eq_ignore_ascii_case(want)) => return Ok(()),
            None if fs::metadata(dest).map(|m| m.len() > 0).unwrap_or(false) => return Ok(()),
            _ => {
                let _ = fs::remove_file(dest);
            }
        }
    }
    crate::downloads::fetch::assert_allowed_url(url)?;
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Create {}: {e}", parent.display()))?;
    }
    let part = dest.with_extension("part");
    let _ = fs::remove_file(&part);
    let res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download failed ({url}): {e}"))?
        .error_for_status()
        .map_err(|e| format!("Download failed ({url}): {e}"))?;
    let total = res.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&part)
        .await
        .map_err(|e| format!("Create {}: {e}", part.display()))?;
    let mut stream = res.bytes_stream();
    let mut done: u64 = 0;
    let mut last_emit = Instant::now();
    emit_progress(app, build_id, "download", 0, total, label);
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Download interrupted ({url}): {e}"))?;
        crate::net_limits::throttle(bytes.len()).await;
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("Write {}: {e}", part.display()))?;
        done += bytes.len() as u64;
        if last_emit.elapsed() > Duration::from_millis(150) {
            last_emit = Instant::now();
            emit_progress(app, build_id, "download", done, total.max(done), label);
        }
    }
    file.flush().await.map_err(|e| format!("Write {}: {e}", part.display()))?;
    drop(file);
    emit_progress(app, build_id, "download", done, total.max(done), label);
    if let Some(want) = sha1 {
        let got = sha1_of(&part).unwrap_or_default();
        if !got.eq_ignore_ascii_case(want) {
            let _ = fs::remove_file(&part);
            return Err(format!("{label} failed its hash check. Try again."));
        }
    }
    fs::rename(&part, dest).map_err(|e| format!("Finalize {}: {e}", dest.display()))?;
    Ok(())
}

async fn vanilla_server_jar(app: &AppHandle, build_id: &str, client: &reqwest::Client, mc: &str, dest: &Path) -> Result<(), String> {
    let manifest = get_json(client, MANIFEST_URL).await?;
    let entry = manifest["versions"]
        .as_array()
        .and_then(|list| list.iter().find(|v| v["id"].as_str() == Some(mc)))
        .ok_or_else(|| format!("Minecraft {mc} isn't in Mojang's version list."))?;
    let doc_url = entry["url"].as_str().ok_or("Version entry has no url")?;
    let doc = get_json(client, doc_url).await?;
    let server = &doc["downloads"]["server"];
    let url = server["url"]
        .as_str()
        .ok_or_else(|| format!("Mojang has no dedicated server for Minecraft {mc}."))?;
    let sha1 = server["sha1"].as_str();
    download(app, build_id, client, url, dest, sha1, &format!("Minecraft {mc} server")).await
}

/* -------------------------------------------------------------- runtimes */

fn runtime_dir_for(mc: &str, loader: &str, loader_version: &str) -> Result<PathBuf, String> {
    let raw = if loader == "vanilla" {
        format!("{mc}-vanilla")
    } else {
        format!("{mc}-{loader}-{loader_version}")
    };
    Ok(runtime_root().join(crate::instances::sanitize_build_id(&raw)?))
}

fn read_marker(dir: &Path) -> Option<RuntimeMarker> {
    let raw = fs::read_to_string(dir.join(RUNTIME_MARKER)).ok()?;
    let marker: RuntimeMarker = serde_json::from_str(&raw).ok()?;
    let main_ok = match (&marker.jar, &marker.args_file) {
        (Some(j), _) => dir.join(j).is_file(),
        (None, Some(a)) => dir.join(a).is_file(),
        _ => false,
    };
    main_ok.then_some(marker)
}

fn write_marker(dir: &Path, marker: &RuntimeMarker) -> Result<(), String> {
    let raw = serde_json::to_string_pretty(marker).map_err(|e| e.to_string())?;
    fs::write(dir.join(RUNTIME_MARKER), raw).map_err(|e| format!("Write runtime marker: {e}"))
}

fn forge_maven_version(mc: &str, loader_version: &str) -> String {
    let v = loader_version.trim();
    if v.starts_with(&format!("{mc}-")) {
        v.to_string()
    } else {
        format!("{mc}-{v}")
    }
}

fn args_file_name() -> &'static str {
    if cfg!(windows) {
        "win_args.txt"
    } else {
        "unix_args.txt"
    }
}

fn find_file_named(root: &Path, name: &str, depth: u32) -> Option<PathBuf> {
    if depth > 9 {
        return None;
    }
    let entries = fs::read_dir(root).ok()?;
    let mut dirs = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            dirs.push(path);
        } else if entry.file_name().to_string_lossy() == name {
            return Some(path);
        }
    }
    dirs.into_iter().find_map(|d| find_file_named(&d, name, depth + 1))
}

/// Quote an @argfile token if it needs it (paths with spaces, e.g. macOS
/// "Application Support"). Backslashes are escapes inside quotes, so paths
/// use forward slashes.
fn quote_arg(token: &str) -> String {
    if token.contains(' ') || token.contains('\t') {
        format!("\"{}\"", token.replace('\\', "/").replace('"', "\\\""))
    } else {
        token.to_string()
    }
}

/// Rewrite a Forge/NeoForge `win_args.txt` / `unix_args.txt` so every
/// `libraries/...` reference is absolute; the server can then run from its
/// own working dir instead of the shared runtime dir.
pub(crate) fn rewrite_args(text: &str, runtime_dir: &Path, sep: char) -> String {
    let base = runtime_dir.to_string_lossy().replace('\\', "/");
    let base = base.trim_end_matches('/');
    let libs = format!("{base}/libraries");
    let fix_piece = |piece: &str| -> String {
        if let Some(rest) = piece.strip_prefix("libraries/") {
            return format!("{libs}/{rest}");
        }
        if piece == "-DlibraryDirectory=libraries" {
            return format!("-DlibraryDirectory={libs}");
        }
        if let Some(i) = piece.find("=libraries/") {
            return format!("{}={libs}/{}", &piece[..i], &piece[i + "=libraries/".len()..]);
        }
        piece.to_string()
    };
    let mut out = String::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let tokens: Vec<String> = line
            .split_whitespace()
            .map(|tok| {
                let fixed: Vec<String> = tok.split(sep).map(fix_piece).collect();
                quote_arg(&fixed.join(&sep.to_string()))
            })
            .collect();
        out.push_str(&tokens.join(" "));
        out.push('\n');
    }
    out
}

fn run_installer(java: &Path, installer: &Path, dir: &Path) -> Result<(), String> {
    let mut cmd = Command::new(java);
    cmd.arg("-Djava.awt.headless=true")
        .arg("-jar")
        .arg(installer)
        .arg("--installServer")
        .arg(dir)
        .current_dir(dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    crate::win_proc::apply_no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|e| format!("Couldn't start the server installer: {e}"))?;
    let log = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    let _ = fs::write(dir.join("installer.log"), &log);
    if !output.status.success() {
        let tail: Vec<&str> = log.lines().filter(|l| !l.trim().is_empty()).collect();
        let tail = tail[tail.len().saturating_sub(8)..].join("\n");
        return Err(format!("The server installer failed ({}).\n{tail}", output.status));
    }
    Ok(())
}

/// Find how to launch a Forge/NeoForge server the installer just produced.
fn forge_marker(dir: &Path, loader: &str, mc: &str, loader_version: &str, maven_dir: &Path) -> Result<RuntimeMarker, String> {
    let args_name = args_file_name();
    let args = {
        let direct = maven_dir.join(args_name);
        if direct.is_file() {
            Some(direct)
        } else {
            find_file_named(&dir.join("libraries"), args_name, 0)
        }
    };
    if let Some(args) = args {
        let text = fs::read_to_string(&args).map_err(|e| format!("Read {}: {e}", args.display()))?;
        let sep = if cfg!(windows) { ';' } else { ':' };
        fs::write(dir.join("cultforge-args.txt"), rewrite_args(&text, dir, sep))
            .map_err(|e| format!("Write server args: {e}"))?;
        return Ok(RuntimeMarker {
            loader: loader.into(),
            mc: mc.into(),
            loader_version: loader_version.into(),
            jar: None,
            args_file: Some("cultforge-args.txt".into()),
            server_jar: None,
        });
    }
    // Pre-1.17 Forge: a runnable forge-{mc}-{v}.jar in the install dir.
    let legacy = fs::read_dir(dir).ok().and_then(|entries| {
        entries.flatten().map(|e| e.file_name().to_string_lossy().to_string()).find(|n| {
            let l = n.to_ascii_lowercase();
            l.ends_with(".jar") && (l.starts_with("forge-") || l.starts_with("neoforge-")) && !l.contains("installer")
        })
    });
    match legacy {
        Some(jar) => Ok(RuntimeMarker {
            loader: loader.into(),
            mc: mc.into(),
            loader_version: loader_version.into(),
            jar: Some(jar),
            args_file: None,
            server_jar: None,
        }),
        None => Err("The server installer finished but left nothing to run. See installer.log in the runtime folder.".into()),
    }
}

async fn latest_fabric(client: &reqwest::Client, path: &str, key: &str) -> Result<String, String> {
    let list = get_json(client, &format!("{FABRIC_META}{path}")).await?;
    let arr = list.as_array().ok_or("Unexpected Fabric meta response")?;
    let pick = |v: &Value| -> Option<String> {
        let node = if key.is_empty() { v } else { &v[key] };
        node["version"].as_str().map(str::to_string)
    };
    let stable = arr.iter().find(|v| {
        let node = if key.is_empty() { *v } else { &v[key] };
        node["stable"].as_bool().unwrap_or(false)
    });
    stable
        .or_else(|| arr.first())
        .and_then(pick)
        .ok_or_else(|| "Fabric has no release for this version.".into())
}

async fn prepare_runtime(app: &AppHandle, args: &HostPrepareArgs) -> Result<Runtime, String> {
    let loader = normalize_loader(&args.loader)?;
    let mc = args.mc.trim().to_string();
    if mc.is_empty() {
        return Err("Missing Minecraft version.".into());
    }
    let build_id = args.build_id.as_str();
    let client = http_client()?;
    let mut loader_version = args.loader_version.clone().unwrap_or_default().trim().to_string();
    if loader == "fabric" && loader_version.is_empty() {
        loader_version = latest_fabric(&client, &format!("/versions/loader/{mc}"), "loader").await?;
    }
    if (loader == "forge" || loader == "neoforge") && loader_version.is_empty() {
        return Err("This build's loader version is unknown, so its server can't be installed.".into());
    }
    let dir = runtime_dir_for(&mc, loader, &loader_version)?;
    if let Some(marker) = read_marker(&dir) {
        emit_progress(app, build_id, "ready", 1, 1, "Server ready");
        return Ok(Runtime { dir, marker });
    }
    fs::create_dir_all(&dir).map_err(|e| format!("Create {}: {e}", dir.display()))?;

    let marker = match loader {
        "vanilla" => {
            vanilla_server_jar(app, build_id, &client, &mc, &dir.join("server.jar")).await?;
            RuntimeMarker {
                loader: loader.into(),
                mc: mc.clone(),
                loader_version: String::new(),
                jar: Some("server.jar".into()),
                args_file: None,
                server_jar: Some("server.jar".into()),
            }
        }
        "fabric" => {
            vanilla_server_jar(app, build_id, &client, &mc, &dir.join("server.jar")).await?;
            let installer = latest_fabric(&client, "/versions/installer", "").await?;
            let url = format!("{FABRIC_META}/versions/loader/{mc}/{loader_version}/{installer}/server/jar");
            download(app, build_id, &client, &url, &dir.join("fabric-server.jar"), None, "Fabric server launcher").await?;
            RuntimeMarker {
                loader: loader.into(),
                mc: mc.clone(),
                loader_version: loader_version.clone(),
                jar: Some("fabric-server.jar".into()),
                args_file: None,
                server_jar: Some("server.jar".into()),
            }
        }
        _ => {
            let (url, maven_dir, label) = if loader == "forge" {
                let mv = forge_maven_version(&mc, &loader_version);
                (
                    format!("{FORGE_MAVEN}/net/minecraftforge/forge/{mv}/forge-{mv}-installer.jar"),
                    dir.join("libraries/net/minecraftforge/forge").join(&mv),
                    "Forge installer",
                )
            } else {
                let v = &loader_version;
                (
                    format!("{NEOFORGE_MAVEN}/net/neoforged/neoforge/{v}/neoforge-{v}-installer.jar"),
                    dir.join("libraries/net/neoforged/neoforge").join(v),
                    "NeoForge installer",
                )
            };
            // Pre-place the (hash-checked) vanilla server jar: the installer then skips
            // its own download, which times out on slow links.
            let vanilla = dir.join("libraries/net/minecraft/server").join(&mc).join(format!("server-{mc}.jar"));
            vanilla_server_jar(app, build_id, &client, &mc, &vanilla).await?;
            let installer = dir.join("installer.jar");
            download(app, build_id, &client, &url, &installer, None, label).await?;
            emit_progress(app, build_id, "java", 0, 0, "Preparing Java");
            let java = java_for(app, args.java_hint.as_deref(), &mc).await?;
            emit_progress(app, build_id, "install", 0, 0, &format!("Running the {label} (this takes a minute)"));
            let (d, i) = (dir.clone(), installer.clone());
            tauri::async_runtime::spawn_blocking(move || run_installer(&java, &i, &d))
                .await
                .map_err(|e| format!("Installer task failed: {e}"))??;
            let _ = fs::remove_file(&installer);
            for junk in ["run.bat", "run.sh"] {
                let _ = fs::remove_file(dir.join(junk));
            }
            forge_marker(&dir, loader, &mc, &loader_version, &maven_dir)?
        }
    };
    write_marker(&dir, &marker)?;
    emit_progress(app, build_id, "ready", 1, 1, "Server ready");
    Ok(Runtime { dir, marker })
}

/* --------------------------------------------------------------- mods */

fn words(s: &str) -> String {
    let mut out = String::from(" ");
    let mut last_space = true;
    for ch in s.to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            last_space = false;
        } else if !last_space {
            out.push(' ');
            last_space = true;
        }
    }
    if !last_space {
        out.push(' ');
    }
    out
}

fn known_client_only(file_name: &str) -> Option<&'static str> {
    let w = words(file_name.trim_end_matches(".jar"));
    CLIENT_ONLY.iter().copied().find(|k| w.contains(&words(k)))
}

/// Read the jar's own metadata: Fabric/Quilt `environment: client`, or
/// Forge/NeoForge `clientSideOnly = true`.
fn declared_client_only(path: &Path) -> bool {
    let Ok(file) = fs::File::open(path) else { return false };
    let Ok(mut zip) = zip::ZipArchive::new(file) else { return false };
    let mut read = |name: &str| -> Option<String> {
        let mut entry = zip.by_name(name).ok()?;
        if entry.size() > 2_000_000 {
            return None;
        }
        let mut s = String::new();
        entry.read_to_string(&mut s).ok()?;
        Some(s)
    };
    if let Some(raw) = read("fabric.mod.json") {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            return v["environment"].as_str() == Some("client");
        }
    }
    if let Some(raw) = read("quilt.mod.json") {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            return v["minecraft"]["environment"].as_str() == Some("client");
        }
    }
    for toml in ["META-INF/neoforge.mods.toml", "META-INF/mods.toml"] {
        if let Some(raw) = read(toml) {
            return raw.lines().any(|l| {
                let l: String = l.chars().filter(|c| !c.is_whitespace()).collect();
                l.eq_ignore_ascii_case("clientSideOnly=true")
            });
        }
    }
    false
}

fn pretty_mod_name(file_name: &str) -> String {
    let stem = file_name.trim_end_matches(".jar");
    let mut name = String::new();
    for part in stem.split(['-', '_', ' ']) {
        if part.chars().next().is_some_and(|c| c.is_ascii_digit()) || part.starts_with("mc1") || part.starts_with('v') && part[1..].starts_with(|c: char| c.is_ascii_digit()) {
            break;
        }
        if !name.is_empty() {
            name.push(' ');
        }
        name.push_str(part);
    }
    if name.is_empty() {
        stem.to_string()
    } else {
        let mut c = name.chars();
        c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or(name)
    }
}

fn list_mods(instance: &Path) -> Vec<HostMod> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(instance.join("mods")) else { return out };
    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !path.is_file() || !file_name.to_ascii_lowercase().ends_with(".jar") {
            continue;
        }
        let (client_only, reason) = if let Some(k) = known_client_only(&file_name) {
            (true, Some(format!("Client-only ({k})")))
        } else if declared_client_only(&path) {
            (true, Some("Marked client-only by its author".to_string()))
        } else {
            (false, None)
        };
        out.push(HostMod { name: pretty_mod_name(&file_name), file_name, client_only, reason });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

/// Mirror the instance's chosen mods into `{server}/mods`. Only files this
/// function placed earlier are removed, so hand-added server mods survive.
fn sync_mods(instance: &Path, server_dir: &Path, exclude: &[String]) -> Result<usize, String> {
    let dest = server_dir.join("mods");
    fs::create_dir_all(&dest).map_err(|e| format!("Create {}: {e}", dest.display()))?;
    let manifest = server_dir.join(MODS_MANIFEST);
    let previous: Vec<String> = fs::read_to_string(&manifest)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let excluded: HashSet<String> = exclude.iter().map(|s| s.to_ascii_lowercase()).collect();
    let wanted: Vec<HostMod> = list_mods(instance)
        .into_iter()
        .filter(|m| !excluded.contains(&m.file_name.to_ascii_lowercase()))
        .collect();
    let wanted_names: HashSet<&str> = wanted.iter().map(|m| m.file_name.as_str()).collect();
    for old in &previous {
        if !wanted_names.contains(old.as_str()) {
            let _ = fs::remove_file(dest.join(old));
        }
    }
    for m in &wanted {
        let src = instance.join("mods").join(&m.file_name);
        let dst = dest.join(&m.file_name);
        let same = match (fs::metadata(&src), fs::metadata(&dst)) {
            (Ok(a), Ok(b)) => a.len() == b.len(),
            _ => false,
        };
        if same {
            continue;
        }
        let _ = fs::remove_file(&dst);
        if fs::hard_link(&src, &dst).is_err() {
            fs::copy(&src, &dst).map_err(|e| format!("Copy {}: {e}", m.file_name))?;
        }
    }
    let names: Vec<&str> = wanted.iter().map(|m| m.file_name.as_str()).collect();
    let _ = fs::write(&manifest, serde_json::to_string(&names).unwrap_or_default());
    Ok(wanted.len())
}

/// Copy files that don't exist yet (configs: never overwrite server edits).
fn copy_missing(src: &Path, dst: &Path, depth: u32) {
    if depth > 8 || !src.is_dir() {
        return;
    }
    let _ = fs::create_dir_all(dst);
    let Ok(entries) = fs::read_dir(src) else { return };
    for entry in entries.flatten() {
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if from.is_dir() {
            copy_missing(&from, &to, depth + 1);
        } else if !to.exists() {
            let _ = fs::copy(&from, &to);
        }
    }
}

/* ---------------------------------------------------------- server files */

fn escape_property(value: &str) -> String {
    let mut out = String::new();
    for ch in value.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '\n' | '\r' | '\t' => out.push(' '),
            c if (c as u32) < 0x20 => {}
            c if (c as u32) > 0x7e => {
                let mut buf = [0u16; 2];
                for unit in c.encode_utf16(&mut buf) {
                    out.push_str(&format!("\\u{:04x}", unit));
                }
            }
            c => out.push(c),
        }
    }
    out
}

/// Update `server.properties`, keeping keys we don't manage.
fn write_properties(path: &Path, values: &[(&str, String)]) -> Result<(), String> {
    let existing = fs::read_to_string(path).unwrap_or_default();
    let mut done: HashSet<&str> = HashSet::new();
    let mut out = String::from("#Minecraft server properties (managed by CultForge)\n");
    for line in existing.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with('#') || trimmed.is_empty() {
            continue;
        }
        let key = trimmed.split(['=', ':']).next().unwrap_or("").trim();
        if let Some((k, v)) = values.iter().find(|(k, _)| *k == key) {
            out.push_str(&format!("{k}={v}\n"));
            done.insert(*k);
        } else {
            out.push_str(line);
            out.push('\n');
        }
    }
    for (k, v) in values {
        if !done.contains(k) {
            out.push_str(&format!("{k}={v}\n"));
        }
    }
    fs::write(path, out).map_err(|e| format!("Write server.properties: {e}"))
}

fn difficulty_id(s: &str) -> u8 {
    match s.trim().to_ascii_lowercase().as_str() {
        "peaceful" => 0,
        "easy" => 1,
        "hard" => 3,
        _ => 2,
    }
}

fn gamemode_id(s: &str) -> u8 {
    match s.trim().to_ascii_lowercase().as_str() {
        "creative" => 1,
        "adventure" => 2,
        "spectator" => 3,
        _ => 0,
    }
}

/// Is the client holding this world open? Minecraft locks `session.lock`;
/// on Windows that lock is mandatory, so reading it fails.
fn world_locked(world: &Path) -> bool {
    #[cfg(windows)]
    {
        let lock = world.join("session.lock");
        match fs::File::open(&lock) {
            Ok(mut f) => {
                let mut buf = [0u8; 8];
                if let Err(e) = f.read(&mut buf) {
                    return matches!(e.raw_os_error(), Some(32) | Some(33));
                }
            }
            Err(e) => return matches!(e.raw_os_error(), Some(32) | Some(33)),
        }
    }
    let _ = world;
    false
}

fn port_free(port: u16) -> bool {
    TcpListener::bind(("0.0.0.0", port)).is_ok()
}

fn valid_world_name(name: &str) -> bool {
    !name.trim().is_empty()
        && name != "."
        && name != ".."
        && !name.contains(['/', '\\', ':', '\0'])
}

/* -------------------------------------------------------------- console */

fn parse_line(line: &str) -> (String, Option<&str>) {
    let head_end = line.find("]: ").unwrap_or(0);
    let head = &line[..head_end];
    let level = if head.contains("/WARN]") {
        "WARN"
    } else if head.contains("/ERROR]") || head.contains("/FATAL]") {
        "ERROR"
    } else {
        "INFO"
    };
    let msg = if head_end > 0 { Some(&line[head_end + 3..]) } else { None };
    (level.to_string(), msg)
}

fn player_name(s: &str) -> Option<String> {
    let ok = !s.is_empty()
        && s.len() <= 20
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '*'));
    ok.then(|| s.to_string())
}

fn spawn_reader<R: Read + Send + 'static>(app: AppHandle, build_id: String, session: u64, stream: R, is_err: bool) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stream);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match reader.read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }
            let line = String::from_utf8_lossy(&buf).trim_end_matches(['\r', '\n']).to_string();
            if line.trim().is_empty() {
                continue;
            }
            let (mut level, msg) = parse_line(&line);
            if is_err && level == "INFO" {
                level = "WARN".into();
            }
            let mut changed: Option<HostStatus> = None;
            let mut send_ops: Vec<String> = Vec::new();
            {
                let mut hosts = HOSTS.lock().unwrap();
                let Some(host) = hosts.get_mut(&build_id) else { break };
                if host.session != session {
                    break;
                }
                push_log(host, &line, &level);
                if level == "ERROR" || (is_err && !host.ready) {
                    host.last_problem = Some(msg.unwrap_or(&line).to_string());
                }
                if let Some(msg) = msg {
                    let before = (host.status.state.clone(), host.status.players.clone());
                    if msg.starts_with("Done (") && !host.ready {
                        host.ready = true;
                        if host.status.state == "starting" {
                            host.status.state = "running".into();
                        }
                        send_ops = std::mem::take(&mut host.ops);
                    } else if let Some(name) = msg.strip_suffix(" joined the game").and_then(player_name) {
                        if !host.status.players.contains(&name) {
                            host.status.players.push(name);
                        }
                    } else if let Some(name) = msg.strip_suffix(" left the game").and_then(player_name) {
                        host.status.players.retain(|p| p != &name);
                    } else if msg.starts_with("There are ") && msg.contains(" players online:") {
                        let list = msg.split(" players online:").nth(1).unwrap_or("");
                        host.status.players = list.split(',').filter_map(|p| player_name(p.trim())).collect();
                    } else if msg == "Stopping server" || msg == "Stopping the server" {
                        host.status.state = "stopping".into();
                    } else if msg.contains("FAILED TO BIND TO PORT") {
                        host.last_problem = Some(format!("Port {} is already in use.", host.status.port));
                    } else if msg.contains("You need to agree to the EULA") {
                        host.last_problem = Some("The Minecraft EULA wasn't accepted.".into());
                    }
                    if before != (host.status.state.clone(), host.status.players.clone()) {
                        changed = Some(host.status.clone());
                    }
                }
                if !send_ops.is_empty() {
                    if let Some(stdin) = host.stdin.as_mut() {
                        for name in &send_ops {
                            let _ = writeln!(stdin, "op {name}");
                        }
                        let _ = stdin.flush();
                    }
                }
            }
            emit_log(&app, &build_id, &line, &level);
            if let Some(status) = changed {
                emit_state(&app, &status);
            }
        }
    });
}

fn spawn_watcher(app: AppHandle, build_id: String, session: u64) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(400));
        let status = {
            let mut hosts = HOSTS.lock().unwrap();
            let Some(host) = hosts.get_mut(&build_id) else { return };
            if host.session != session {
                return;
            }
            let Some(child) = host.child.as_mut() else { return };
            let code = match child.try_wait() {
                Ok(None) => continue,
                Ok(Some(status)) => status.code(),
                Err(_) => None,
            };
            host.child = None;
            host.stdin = None;
            host.status.pid = None;
            host.status.players.clear();
            let clean = host.stop_requested || (host.ready && code == Some(0));
            if clean {
                host.status.state = "stopped".into();
                host.status.message = None;
            } else {
                host.status.state = "crashed".into();
                host.status.message = Some(match (&host.last_problem, host.ready) {
                    (Some(p), _) => p.clone(),
                    (None, false) => "The server stopped before it finished starting.".into(),
                    (None, true) => format!("The server exited (code {}).", code.map(|c| c.to_string()).unwrap_or_else(|| "?".into())),
                });
            }
            let line = format!("[CultForge] Server exited (code {})", code.map(|c| c.to_string()).unwrap_or_else(|| "?".into()));
            push_log(host, &line, if clean { "INFO" } else { "ERROR" });
            emit_log(&app, &build_id, &line, if clean { "INFO" } else { "ERROR" });
            host.status.clone()
        };
        emit_state(&app, &status);
        return;
    });
}

/// Announce the server to the Multiplayer screen on this network, the way
/// "Open to LAN" does (dedicated servers don't do this themselves).
fn spawn_lan_announcer(build_id: String, session: u64, motd: String, port: u16) {
    std::thread::spawn(move || {
        let Ok(socket) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) else { return };
        let _ = socket.set_multicast_ttl_v4(1);
        let payload = format!("[MOTD]{}[/MOTD][AD]{port}[/AD]", motd.replace('[', "(").replace(']', ")"));
        loop {
            let state = {
                let hosts = HOSTS.lock().unwrap();
                match hosts.get(&build_id) {
                    Some(h) if h.session == session => h.status.state.clone(),
                    _ => return,
                }
            };
            match state.as_str() {
                "running" => {
                    let _ = socket.send_to(payload.as_bytes(), LAN_GROUP);
                }
                "starting" => {}
                _ => return,
            }
            std::thread::sleep(Duration::from_millis(1500));
        }
    });
}

/* ------------------------------------------------------------- commands */

#[tauri::command]
pub async fn host_prepare(app: AppHandle, args: HostPrepareArgs) -> Result<HostPrepared, String> {
    let key = args.build_id.trim().to_string();
    crate::instances::sanitize_build_id(&key)?;
    match prepare_runtime(&app, &args).await {
        Ok(rt) => {
            PREPARED.lock().unwrap().insert(key, rt.dir.clone());
            Ok(HostPrepared { runtime_dir: rt.dir.to_string_lossy().to_string(), ready: true })
        }
        Err(e) => {
            emit_progress(&app, &args.build_id, "error", 0, 0, &e);
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn host_mods(instance_dir: String) -> Result<Vec<HostMod>, String> {
    crate::blocking(move || host_mods_blocking(instance_dir)).await
}

fn host_mods_blocking(instance_dir: String) -> Result<Vec<HostMod>, String> {
    let dir = PathBuf::from(instance_dir.trim());
    if !crate::instances::is_under_instances(&dir) {
        return Err("That folder isn't a CultForge build.".into());
    }
    Ok(list_mods(&dir))
}

#[tauri::command]
pub async fn host_start(app: AppHandle, args: HostStartArgs) -> Result<HostStatus, String> {
    // Events and the HOSTS map use the build id as the UI knows it; folders use the safe form.
    let build_id = args.build_id.trim().to_string();
    let safe_id = crate::instances::sanitize_build_id(&build_id)?;
    let world_name = args.world_name.trim().to_string();
    if !valid_world_name(&world_name) {
        return Err("Pick a world to host.".into());
    }
    if args.port < 1024 {
        return Err("Use a port between 1024 and 65535.".into());
    }
    {
        let hosts = HOSTS.lock().unwrap();
        if let Some(h) = hosts.get(&build_id) {
            if h.child.is_some() {
                return Err(format!("This build is already hosting {}. Stop it first.", h.status.world_name));
            }
        }
        if let Some(h) = hosts.values().find(|h| h.child.is_some() && h.status.port == args.port) {
            return Err(format!("Port {} is used by the {} server.", args.port, h.status.world_name));
        }
    }

    let instance = PathBuf::from(args.instance_dir.trim());
    if !instance.is_dir() || !crate::instances::is_under_instances(&instance) {
        return Err("This build's folder wasn't found.".into());
    }
    let saves = instance.join("saves");
    let world = saves.join(&world_name);
    if !world.join("level.dat").is_file() {
        return Err(format!("{world_name} isn't a Minecraft world (no level.dat)."));
    }
    let launch = crate::launch::get_launch_status();
    let same_build = launch.running && launch.build_id.as_deref().map(str::trim) == Some(build_id.as_str());
    if world_locked(&world) || (!cfg!(windows) && same_build) {
        return Err(format!("{world_name} is open in Minecraft. Quit to the title screen (or close the game) first."));
    }
    if !args.eula_accepted {
        return Err("Accept the Minecraft EULA to host a server.".into());
    }
    if !port_free(args.port) {
        return Err(format!("Port {} is already in use. Pick another one.", args.port));
    }

    // Runtime: prepare it here if the UI didn't (or after an app restart).
    let runtime = match (&args.mc, &args.loader) {
        (Some(mc), Some(loader)) => {
            let prep = HostPrepareArgs {
                build_id: build_id.clone(),
                mc: mc.clone(),
                loader: loader.clone(),
                loader_version: args.loader_version.clone(),
                java_hint: args.java_hint.clone(),
            };
            prepare_runtime(&app, &prep).await?
        }
        _ => {
            let dir = PREPARED
                .lock()
                .unwrap()
                .get(&build_id)
                .cloned()
                .ok_or("Prepare the server first.")?;
            let marker = read_marker(&dir).ok_or("The server files are missing. Prepare the server again.")?;
            Runtime { dir, marker }
        }
    };
    let loader = runtime.marker.loader.clone();
    let mc = runtime.marker.mc.clone();

    let server_dir = servers_root().join(&safe_id);
    fs::create_dir_all(&server_dir).map_err(|e| format!("Create {}: {e}", server_dir.display()))?;
    fs::write(server_dir.join("eula.txt"), "# Accepted in CultForge (https://aka.ms/MinecraftEULA)\neula=true\n")
        .map_err(|e| format!("Write eula.txt: {e}"))?;

    let modded = loader != "vanilla";
    let white_list = args.white_list.unwrap_or(false);
    let props: Vec<(&str, String)> = vec![
        ("server-port", args.port.to_string()),
        ("query.port", args.port.to_string()),
        ("motd", escape_property(args.motd.trim())),
        ("max-players", args.max_players.clamp(1, 1000).to_string()),
        ("online-mode", args.online_mode.to_string()),
        ("pvp", args.pvp.to_string()),
        ("difficulty", difficulty_id(&args.difficulty).to_string()),
        ("gamemode", gamemode_id(&args.gamemode).to_string()),
        ("allow-flight", args.allow_flight.unwrap_or(modded).to_string()),
        ("view-distance", args.view_distance.unwrap_or(10).clamp(3, 32).to_string()),
        ("simulation-distance", args.simulation_distance.unwrap_or(10).clamp(3, 32).to_string()),
        ("enable-command-block", args.command_blocks.unwrap_or(false).to_string()),
        ("white-list", white_list.to_string()),
        ("enforce-whitelist", white_list.to_string()),
        ("level-name", escape_property(&world_name)),
        ("enable-status", "true".into()),
    ];
    write_properties(&server_dir.join("server.properties"), &props)?;

    let mut mod_count = 0;
    if modded {
        mod_count = sync_mods(&instance, &server_dir, &args.exclude_mods)?;
        copy_missing(&instance.join("config"), &server_dir.join("config"), 0);
        copy_missing(&instance.join("defaultconfigs"), &server_dir.join("defaultconfigs"), 0);
    }
    if let Some(jar) = runtime.marker.server_jar.as_deref().filter(|_| loader == "fabric") {
        let abs = runtime.dir.join(jar).to_string_lossy().replace('\\', "/").replace(':', "\\:");
        fs::write(server_dir.join("fabric-server-launcher.properties"), format!("serverJar={abs}\n"))
            .map_err(|e| format!("Write fabric-server-launcher.properties: {e}"))?;
    }

    let jvm_args = crate::launch::check_jvm_args(&args.jvm_args)?;
    let java = java_for(&app, args.java_hint.as_deref(), &mc).await?;
    let memory = args.memory_mb.clamp(512, 65536);
    let mut cmd = Command::new(&java);
    cmd.arg(format!("-Xms{}M", memory.min(1024)))
        .arg(format!("-Xmx{memory}M"))
        .arg("-Dstdout.encoding=UTF-8")
        .arg("-Dstderr.encoding=UTF-8")
        .arg("-Dlog4j2.formatMsgNoLookups=true");
    cmd.args(&jvm_args);
    if !args.gui {
        cmd.arg("-Djava.awt.headless=true");
    }
    if loader == "vanilla" || loader == "fabric" {
        // 1.18+ server jars unpack their libraries here instead of the cwd.
        cmd.arg(format!("-DbundlerRepoDir={}", runtime.dir.display()));
    }
    match (&runtime.marker.jar, &runtime.marker.args_file) {
        (Some(jar), _) => {
            cmd.arg("-jar").arg(runtime.dir.join(jar));
        }
        (None, Some(file)) => {
            cmd.arg(format!("@{}", runtime.dir.join(file).display()));
        }
        _ => return Err("The server files are incomplete. Prepare the server again.".into()),
    }
    cmd.arg("--universe").arg(&saves).arg("--world").arg(&world_name);
    if !args.gui {
        cmd.arg("nogui");
    }
    cmd.current_dir(&server_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    crate::win_proc::apply_no_window(&mut cmd);

    let mut child = cmd.spawn().map_err(|e| format!("Couldn't start the server: {e}"))?;
    let session = SESSION.fetch_add(1, Ordering::SeqCst);
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let stdin = child.stdin.take();
    let status = HostStatus {
        build_id: build_id.clone(),
        world_name: world_name.clone(),
        port: args.port,
        pid: Some(child.id()),
        started_ms: now_ms(),
        state: "starting".into(),
        players: Vec::new(),
        gui: args.gui,
        message: None,
        server_dir: server_dir.to_string_lossy().to_string(),
    };
    let intro = format!(
        "[CultForge] Starting {} on port {} · Minecraft {mc} {}{} · {} MB",
        world_name,
        args.port,
        if modded { loader.as_str() } else { "" },
        if modded { format!(" · {mod_count} mods") } else { String::new() },
        memory
    );
    {
        let mut hosts = HOSTS.lock().unwrap();
        let mut host = Host {
            session,
            child: Some(child),
            stdin,
            status: status.clone(),
            logs: VecDeque::new(),
            stop_requested: false,
            ready: false,
            ops: args.ops.iter().filter_map(|n| player_name(n.trim())).collect(),
            last_problem: None,
        };
        push_log(&mut host, &intro, "INFO");
        hosts.insert(build_id.clone(), host);
    }
    emit_log(&app, &build_id, &intro, "INFO");
    if let Some(out) = stdout {
        spawn_reader(app.clone(), build_id.clone(), session, out, false);
    }
    if let Some(err) = stderr {
        spawn_reader(app.clone(), build_id.clone(), session, err, true);
    }
    spawn_watcher(app.clone(), build_id.clone(), session);
    spawn_lan_announcer(build_id.clone(), session, args.motd.trim().to_string(), args.port);
    emit_state(&app, &status);
    Ok(status)
}

#[tauri::command(async)]
pub fn host_send_command(app: AppHandle, build_id: String, command: String) -> Result<(), String> {
    let build_id = build_id.trim().to_string();
    let cmd: String = command
        .trim()
        .trim_start_matches('/')
        .chars()
        .filter(|c| *c != '\n' && *c != '\r')
        .take(1000)
        .collect();
    if cmd.is_empty() {
        return Ok(());
    }
    {
        let mut hosts = HOSTS.lock().unwrap();
        let host = hosts.get_mut(&build_id).ok_or("This server isn't running.")?;
        let stdin = host.stdin.as_mut().ok_or("This server isn't running.")?;
        writeln!(stdin, "{cmd}").and_then(|_| stdin.flush()).map_err(|e| format!("Couldn't send the command: {e}"))?;
        push_log(host, &format!("> {cmd}"), "CMD");
    }
    emit_log(&app, &build_id, &format!("> {cmd}"), "CMD");
    Ok(())
}

/// Ask a server to stop (`stop` saves the world), then kill it after `wait`.
fn stop_one(build_id: &str, wait: Duration) -> Option<HostStatus> {
    let status = {
        let mut hosts = HOSTS.lock().unwrap();
        let host = hosts.get_mut(build_id)?;
        host.child.as_ref()?;
        host.stop_requested = true;
        host.status.state = "stopping".into();
        if let Some(stdin) = host.stdin.as_mut() {
            let _ = writeln!(stdin, "stop");
            let _ = stdin.flush();
        }
        host.status.clone()
    };
    let deadline = Instant::now() + wait;
    while Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(250));
        let mut hosts = HOSTS.lock().unwrap();
        match hosts.get_mut(build_id).and_then(|h| h.child.as_mut()) {
            None => return Some(status),
            Some(child) => {
                if let Ok(Some(_)) = child.try_wait() {
                    return Some(status);
                }
            }
        }
    }
    let mut hosts = HOSTS.lock().unwrap();
    if let Some(child) = hosts.get_mut(build_id).and_then(|h| h.child.as_mut()) {
        crate::win_proc::kill_tree(child);
    }
    Some(status)
}

#[tauri::command]
pub async fn host_stop(app: AppHandle, build_id: String) -> Result<(), String> {
    let build_id = build_id.trim().to_string();
    {
        let hosts = HOSTS.lock().unwrap();
        match hosts.get(&build_id) {
            Some(h) if h.child.is_some() => {
                let mut s = h.status.clone();
                s.state = "stopping".into();
                emit_state(&app, &s);
            }
            _ => return Ok(()),
        }
    }
    let id = build_id.clone();
    tauri::async_runtime::spawn_blocking(move || stop_one(&id, Duration::from_secs(20)))
        .await
        .map_err(|e| format!("Stop task failed: {e}"))?;
    Ok(())
}

/// Stop every hosted server (for app exit): `stop`, wait up to 10s, then kill.
pub fn stop_all_hosts() {
    let ids: Vec<String> = HOSTS
        .lock()
        .map(|h| h.iter().filter(|(_, v)| v.child.is_some()).map(|(k, _)| k.clone()).collect())
        .unwrap_or_default();
    let handles: Vec<_> = ids
        .into_iter()
        .map(|id| std::thread::spawn(move || stop_one(&id, Duration::from_secs(10))))
        .collect();
    for h in handles {
        let _ = h.join();
    }
}

#[tauri::command(async)]
pub fn host_status() -> Vec<HostStatus> {
    HOSTS.lock().unwrap().values().map(|h| h.status.clone()).collect()
}

#[tauri::command(async)]
pub fn host_logs(build_id: String) -> Vec<HostLogLine> {
    let build_id = build_id.trim().to_string();
    HOSTS
        .lock()
        .unwrap()
        .get(&build_id)
        .map(|h| {
            h.logs
                .iter()
                .map(|(line, level)| HostLogLine { build_id: build_id.clone(), line: line.clone(), level: level.clone() })
                .collect()
        })
        .unwrap_or_default()
}

#[tauri::command(async)]
pub fn host_free_port(start: Option<u16>) -> Result<u16, String> {
    let start = start.unwrap_or(25565).max(1024);
    let used: HashSet<u16> = HOSTS
        .lock()
        .unwrap()
        .values()
        .filter(|h| h.child.is_some())
        .map(|h| h.status.port)
        .collect();
    (start..start.saturating_add(200))
        .find(|p| !used.contains(p) && port_free(*p))
        .ok_or_else(|| "No free port found near that one.".into())
}

fn probe_route(target: &str) -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect(target).ok()?;
    match socket.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() && !ip.is_link_local() => Some(ip),
        _ => None,
    }
}

fn label_ip(ip: Ipv4Addr) -> &'static str {
    let o = ip.octets();
    if o[0] == 100 && (64..128).contains(&o[1]) {
        "Tailscale"
    } else if ip.is_private() {
        "LAN"
    } else {
        "Public"
    }
}

/// Non-loopback IPv4 addresses friends can join on. Uses the OS routing table
/// (a connected UDP socket sends nothing), so it needs no extra crates.
#[tauri::command(async)]
pub fn host_lan_addresses() -> Vec<LanAddress> {
    let targets = [
        "192.168.1.1:9",
        "10.0.0.1:9",
        "172.16.0.1:9",
        "8.8.8.8:9",
        "100.100.100.100:9",
    ];
    let mut seen = HashSet::new();
    let mut out: Vec<LanAddress> = targets
        .iter()
        .filter_map(|t| probe_route(t))
        .filter(|ip| seen.insert(*ip))
        .map(|ip| LanAddress { ip: ip.to_string(), iface: label_ip(ip).to_string() })
        .collect();
    out.sort_by_key(|a| match a.iface.as_str() {
        "LAN" => 0,
        "Tailscale" => 1,
        _ => 2,
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rewrites_library_paths() {
        let text = "-DlibraryDirectory=libraries\n-p libraries/a/b.jar;libraries/c/d.jar\n-DlegacyClassPath=libraries/x.jar;libraries/y.jar\n--launchTarget forge_server\n";
        let out = rewrite_args(text, Path::new("C:/rt dir"), ';');
        assert!(out.contains("-DlibraryDirectory=C:/rt dir/libraries\""), "{out}");
        assert!(out.contains("\"C:/rt dir/libraries/a/b.jar;C:/rt dir/libraries/c/d.jar\""), "{out}");
        assert!(out.contains("-DlegacyClassPath=C:/rt dir/libraries/x.jar;C:/rt dir/libraries/y.jar"), "{out}");
        assert!(out.contains("--launchTarget forge_server"));
    }

    #[test]
    fn client_only_names() {
        assert!(known_client_only("sodium-fabric-0.6.5+mc1.21.4.jar").is_some());
        assert!(known_client_only("Xaeros_Minimap_24.6.1_Fabric_1.21.jar").is_some());
        assert!(known_client_only("iris-fabric-1.8.1+mc1.21.4.jar").is_some());
        assert!(known_client_only("lithium-fabric-0.14.3.jar").is_none());
        assert!(known_client_only("journeymap-1.21-6.0.jar").is_none());
        assert!(known_client_only("sodiumdynamiclights-forge-1.0.10-1.20.1.jar").is_some());
        assert!(known_client_only("create-1.20.1-6.0.8.jar").is_none());
    }

    #[test]
    fn parses_console() {
        let (lvl, msg) = parse_line("[18:53:25] [Server thread/INFO]: Steve joined the game");
        assert_eq!(lvl, "INFO");
        assert_eq!(msg.and_then(|m| m.strip_suffix(" joined the game")).and_then(player_name), Some("Steve".into()));
        let (lvl, msg) = parse_line("[09Dec2026 18:52:29.123] [Server thread/WARN] [minecraft/X/]: <Bob> Alex joined the game");
        assert_eq!(lvl, "WARN");
        assert_eq!(msg.and_then(|m| m.strip_suffix(" joined the game")).and_then(player_name), None);
    }

    /// Smoke tests against real files: run with
    /// `CF_FORGE_RT=... CF_LOCKED_WORLD=... cargo test --lib world_host -- --include-ignored --nocapture`.
    #[test]
    #[ignore]
    fn smoke_real_files() {
        if let Ok(dir) = std::env::var("CF_FORGE_RT") {
            let dir = PathBuf::from(dir);
            let m = forge_marker(&dir, "forge", "1.20.1", "47.4.0", &dir.join("libraries/net/minecraftforge/forge/1.20.1-47.4.0")).unwrap();
            assert_eq!(m.args_file.as_deref(), Some("cultforge-args.txt"));
            println!("forge args file written");
        }
        if let Ok(world) = std::env::var("CF_LOCKED_WORLD") {
            assert!(world_locked(Path::new(&world)), "expected {world} to be locked");
            println!("lock detected on {world}");
        }
        if let Ok(mods) = std::env::var("CF_MODS_INSTANCE") {
            for m in list_mods(Path::new(&mods)) {
                println!("mod {} | {} | client_only={} {:?}", m.file_name, m.name, m.client_only, m.reason);
            }
        }
        println!("lan {:?}", host_lan_addresses());
        println!("free port {:?}", host_free_port(Some(25565)));
    }
}
