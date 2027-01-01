use once_cell::sync::Lazy;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;

use crate::win_proc;

const ALLOWED_METHODS: &[&str] =
    &["scan_mods", "scan_mod", "scan_world", "scan_worlds", "scan_builds"];
const CALL_TIMEOUT_SECS: u64 = 180;
/// After a crash/exit, do not respawn immediately (avoids console flash loops).
const RESPAWN_COOLDOWN: Duration = Duration::from_secs(5);

struct ScannerProc {
    child: Child,
    stdin: ChildStdin,
}

static SCANNER: Lazy<Mutex<Option<ScannerProc>>> = Lazy::new(|| Mutex::new(None));
static NEXT_ID: Lazy<Mutex<u64>> = Lazy::new(|| Mutex::new(1));
static PENDING: Lazy<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));
static LAST_EXIT_AT: Lazy<Mutex<Option<Instant>>> = Lazy::new(|| Mutex::new(None));

fn mark_scanner_exit() {
    if let Ok(mut slot) = LAST_EXIT_AT.lock() {
        *slot = Some(Instant::now());
    }
}

fn scanner_binary_names() -> &'static [&'static str] {
    #[cfg(windows)]
    {
        &["scanner.exe", "scanner"]
    }
    #[cfg(not(windows))]
    {
        &["scanner", "scanner.exe"]
    }
}

fn first_existing(paths: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> {
    for candidate in paths {
        if candidate.exists() {
            if let Ok(canonical) = candidate.canonicalize() {
                return Some(canonical);
            }
            return Some(candidate);
        }
    }
    None
}

/// Ensure unix companions are executable; clear macOS quarantine when present.
fn prepare_companion_binary(path: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let meta = std::fs::metadata(path)
            .map_err(|e| format!("scanner metadata {}: {e}", path.display()))?;
        let mut perms = meta.permissions();
        let mode = perms.mode();
        if mode & 0o111 == 0 {
            perms.set_mode(mode | 0o755);
            std::fs::set_permissions(path, perms)
                .map_err(|e| format!("chmod +x {}: {e}", path.display()))?;
        }
        // Best-effort; ignore if xattr missing or attribute absent.
        let _ = Command::new("xattr")
            .args(["-d", "com.apple.quarantine"])
            .arg(path)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = path;
    Ok(())
}

fn scanner_exe_path() -> PathBuf {
    if let Ok(p) = std::env::var("CULTFORGE_SCANNER") {
        return PathBuf::from(p);
    }
    let names = scanner_binary_names();
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let extras = [
        manifest.join("..").join(names[0]),
        manifest.join("resources").join(names[0]),
    ];
    for name in names {
        if let Some(found) = crate::paths::find_companion_named(name, &extras) {
            return found;
        }
    }
    // Fallback for error messages when nothing is installed yet.
    if let Some(found) = first_existing(extras) {
        return found;
    }
    PathBuf::from(names[0])
}

fn fail_all_pending(reason: &str) {
    if let Ok(mut pending) = PENDING.lock() {
        for (_, tx) in pending.drain() {
            let _ = tx.send(Err(reason.to_string()));
        }
    }
}

fn spawn_scanner_into(app: &AppHandle, slot: &mut Option<ScannerProc>) -> Result<(), String> {
    let exe = scanner_exe_path();
    if !exe.exists() {
        return Err(format!(
            "scanner not found at {}. Set CULTFORGE_SCANNER or run `npm run companions:fetch`.",
            exe.display()
        ));
    }
    prepare_companion_binary(&exe)?;

    let workdir = exe
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    let mut child_cmd = Command::new(&exe);
    child_cmd
        .current_dir(&workdir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    win_proc::apply_no_window(&mut child_cmd);
    let mut child = child_cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn scanner: {e}"))?;

    // If it dies instantly, surface that instead of entering a respawn storm.
    // Non-blocking poll (no sleep) — boot must not stall the UI thread.
    if let Ok(Some(status)) = child.try_wait() {
        mark_scanner_exit();
        return Err(format!("scanner exited immediately ({status})"));
    }

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "scanner stdin unavailable".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "scanner stdout unavailable".to_string())?;

    let reader_app = app.clone();
    std::thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines() {
            let Ok(line) = line else { break };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(value) = serde_json::from_str::<Value>(trimmed) else {
                continue;
            };
            if let Some(id) = value.get("id").and_then(|v| v.as_u64()) {
                let sender = PENDING.lock().ok().and_then(|mut p| p.remove(&id));
                if let Some(tx) = sender {
                    let outcome = if let Some(err) = value.get("error") {
                        Err(err
                            .get("message")
                            .and_then(|m| m.as_str())
                            .unwrap_or("scanner error")
                            .to_string())
                    } else {
                        Ok(value.get("result").cloned().unwrap_or(Value::Null))
                    };
                    let _ = tx.send(outcome);
                }
            } else if let Some(method) = value.get("method").and_then(|v| v.as_str()) {
                let _ = reader_app.emit(
                    "scanner-event",
                    json!({
                        "method": method,
                        "params": value.get("params").cloned().unwrap_or(Value::Null),
                    }),
                );
            }
        }
        // Process ended; unblock any waiters and clear the handle.
        fail_all_pending("scanner exited");
        mark_scanner_exit();
        if let Ok(mut slot) = SCANNER.lock() {
            *slot = None;
        }
    });

    *slot = Some(ScannerProc { child, stdin });
    eprintln!("[cultforge] Spawned scanner from {}", exe.display());
    Ok(())
}

fn ensure_scanner(app: &AppHandle) -> Result<(), String> {
    let mut slot = SCANNER.lock().map_err(|_| "scanner state poisoned")?;
    if let Some(proc) = slot.as_mut() {
        match proc.child.try_wait() {
            Ok(None) => return Ok(()),
            Ok(Some(status)) => {
                eprintln!("[cultforge] scanner exited: {status}");
                mark_scanner_exit();
                *slot = None;
            }
            Err(e) => {
                eprintln!("[cultforge] scanner status error: {e}");
                mark_scanner_exit();
                *slot = None;
            }
        }
    }

    if let Ok(guard) = LAST_EXIT_AT.lock() {
        if let Some(at) = *guard {
            if at.elapsed() < RESPAWN_COOLDOWN {
                return Err(format!(
                    "scanner unavailable (cooldown {}s after exit)",
                    RESPAWN_COOLDOWN.as_secs()
                ));
            }
        }
    }

    spawn_scanner_into(app, &mut slot)
}

pub fn kill_scanner() {
    fail_all_pending("scanner shutting down");
    if let Ok(mut slot) = SCANNER.lock() {
        if let Some(mut proc) = slot.take() {
            win_proc::kill_tree(&mut proc.child);
        }
    }
    win_proc::kill_image("scanner.exe");
    win_proc::kill_image("scanner");
}

/// Start scanner once at app boot so Builds rescans reuse a hidden process
/// instead of flashing a new console (~700ms) on every content scan.
pub fn warm_scanner(app: &AppHandle) {
    if let Err(e) = ensure_scanner(app) {
        eprintln!("[cultforge] scanner warm-start: {e}");
    }
}

#[tauri::command]
pub async fn scanner_call(
    app: AppHandle,
    method: String,
    params: Value,
) -> Result<Value, String> {
    if !ALLOWED_METHODS.contains(&method.as_str()) {
        return Err(format!("Scanner method not allowed: {method}"));
    }
    ensure_scanner(&app)?;

    let id = {
        let mut next = NEXT_ID.lock().map_err(|_| "scanner id poisoned")?;
        let id = *next;
        *next += 1;
        id
    };

    let (tx, rx) = oneshot::channel();
    PENDING
        .lock()
        .map_err(|_| "scanner pending poisoned")?
        .insert(id, tx);

    let request = json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params,
    });
    let line = format!("{request}\n");

    let write_result = {
        let mut slot = SCANNER.lock().map_err(|_| "scanner state poisoned")?;
        match slot.as_mut() {
            Some(proc) => proc
                .stdin
                .write_all(line.as_bytes())
                .and_then(|_| proc.stdin.flush())
                .map_err(|e| format!("Failed writing to scanner: {e}")),
            None => Err("scanner not running".to_string()),
        }
    };
    if let Err(e) = write_result {
        PENDING.lock().ok().and_then(|mut p| p.remove(&id));
        kill_scanner();
        return Err(e);
    }

    match tokio::time::timeout(std::time::Duration::from_secs(CALL_TIMEOUT_SECS), rx).await {
        Ok(Ok(outcome)) => outcome.map(|mut value| {
            if method == "scan_world" || method == "scan_worlds" {
                stringify_world_seeds(&mut value);
            }
            value
        }),
        Ok(Err(_)) => Err("scanner response channel dropped".into()),
        Err(_) => {
            PENDING.lock().ok().and_then(|mut p| p.remove(&id));
            Err(format!("scanner call {method} timed out"))
        }
    }
}

/// Keep Minecraft i64 seeds exact for the webview (JSON numbers lose precision above 2^53).
fn stringify_world_seeds(value: &mut Value) {
    match value {
        Value::Object(map) => {
            for (key, child) in map.iter_mut() {
                if key == "seed" || key == "RandomSeed" {
                    if let Some(n) = child.as_i64() {
                        *child = Value::String(n.to_string());
                    } else if let Some(n) = child.as_u64() {
                        *child = Value::String(n.to_string());
                    }
                } else {
                    stringify_world_seeds(child);
                }
            }
        }
        Value::Array(items) => {
            for child in items {
                stringify_world_seeds(child);
            }
        }
        _ => {}
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBuild {
    pub id: String,
    pub name: String,
    pub path: String,
    pub mc: String,
    pub loader: String,
    pub created_ms: Option<u64>,
    pub modified_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFile {
    pub name: String,
    pub file_name: String,
    pub path: String,
    pub size_mb: f64,
    pub modified_ms: Option<u64>,
    pub enabled: bool,
}

pub fn default_minecraft_root() -> PathBuf {
    crate::minecraft_bootstrap::resolve_minecraft_root()
}

fn system_time_ms(time: std::io::Result<std::time::SystemTime>) -> Option<u64> {
    time.ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

fn parse_version_id(id: &str) -> (String, String) {
    let lower = id.to_lowercase();
    let loader = if lower.contains("neoforge") {
        "NeoForge"
    } else if lower.contains("forge") {
        "Forge"
    } else if lower.contains("fabric") {
        "Fabric"
    } else if lower.contains("quilt") {
        "Quilt"
    } else if lower.contains("optifine") {
        "OptiFine"
    } else {
        "Vanilla"
    };

    // Leading "1.20.1" style token is the Minecraft version.
    let mc = id
        .split(['-', '_', ' '])
        .find(|part| {
            let mut chars = part.chars();
            matches!(chars.next(), Some(c) if c.is_ascii_digit())
                && part.contains('.')
        })
        .unwrap_or(id)
        .to_string();

    (mc, loader.to_string())
}

fn looks_like_mc_version(s: &str) -> bool {
    let mut chars = s.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_digit()) && s.contains('.')
}

fn detect_loader_from_profile(doc: &serde_json::Value) -> Option<&'static str> {
    let main = doc
        .get("mainClass")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if main.contains("neoforge") || main.contains("net.neoforged") {
        return Some("NeoForge");
    }
    if main.contains("bootstraplauncher")
        || main.contains("cpw.mods")
        || main.contains("minecraftforge")
        || main.contains("fml.")
    {
        return Some("Forge");
    }
    if main.contains("fabric") {
        return Some("Fabric");
    }
    if main.contains("quilt") {
        return Some("Quilt");
    }
    if main.contains("optifine") {
        return Some("OptiFine");
    }

    if let Some(libs) = doc.get("libraries").and_then(|v| v.as_array()) {
        for lib in libs {
            let name = lib
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if name.contains("net.neoforged:") || name.contains(":neoforge:") {
                return Some("NeoForge");
            }
            if name.contains("net.minecraftforge:fmlloader")
                || name.contains("net.minecraftforge:forge")
                || name.contains("cpw.mods:bootstraplauncher")
            {
                return Some("Forge");
            }
            if name.contains("net.fabricmc:fabric-loader") {
                return Some("Fabric");
            }
            if name.contains("org.quiltmc:quilt-loader") {
                return Some("Quilt");
            }
            if name.contains("optifine:optifine") {
                return Some("OptiFine");
            }
        }
    }
    None
}

fn detect_mc_from_profile(doc: &serde_json::Value, fallback_id: &str) -> String {
    // Common Forge/NeoForge coordinate: fmlloader:1.20.1-47.4.0
    if let Some(libs) = doc.get("libraries").and_then(|v| v.as_array()) {
        for lib in libs {
            let name = lib.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let lower = name.to_ascii_lowercase();
            if lower.contains("fmlloader:") || lower.contains(":forge:") || lower.contains(":neoforge:")
            {
                if let Some(ver) = name.split(':').nth(2) {
                    let mc = ver.split('-').next().unwrap_or(ver);
                    if looks_like_mc_version(mc) {
                        return mc.to_string();
                    }
                }
            }
        }
    }
    if let Some(inherits) = doc.get("inheritsFrom").and_then(|v| v.as_str()) {
        if looks_like_mc_version(inherits) {
            return inherits.to_string();
        }
        let (mc, _) = parse_version_id(inherits);
        if looks_like_mc_version(&mc) {
            return mc;
        }
    }
    // Scan game args for --fml.mcVersion value (string or values-object form)
    if let Some(game) = doc.pointer("/arguments/game").and_then(|v| v.as_array()) {
        let mut expect = false;
        for item in game {
            if expect {
                if let Some(s) = item.as_str() {
                    if looks_like_mc_version(s) {
                        return s.to_string();
                    }
                }
                if let Some(arr) = item.get("values").and_then(|v| v.as_array()) {
                    if let Some(s) = arr.first().and_then(|v| v.as_str()) {
                        if looks_like_mc_version(s) {
                            return s.to_string();
                        }
                    }
                }
                expect = false;
            }
            if item.as_str() == Some("--fml.mcVersion") {
                expect = true;
                continue;
            }
            if let Some(arr) = item.get("values").and_then(|v| v.as_array()) {
                if arr.first().and_then(|v| v.as_str()) == Some("--fml.mcVersion") {
                    expect = true;
                }
            }
        }
    }
    let (mc, _) = parse_version_id(fallback_id);
    mc
}

fn inspect_version_folder(path: &Path, id: &str) -> (String, String) {
    let (mut mc, mut loader) = parse_version_id(id);
    let json_path = path.join(format!("{id}.json"));
    let Ok(raw) = std::fs::read_to_string(&json_path) else {
        return (mc, loader);
    };
    let Ok(doc) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return (mc, loader);
    };
    if let Some(detected) = detect_loader_from_profile(&doc) {
        loader = detected.to_string();
    }
    let detected_mc = detect_mc_from_profile(&doc, id);
    if looks_like_mc_version(&detected_mc) {
        mc = detected_mc;
    }
    (mc, loader)
}

#[tauri::command]
pub fn get_minecraft_root() -> String {
    default_minecraft_root().to_string_lossy().to_string()
}

#[tauri::command]
pub async fn list_local_builds(root: String) -> Result<Vec<LocalBuild>, String> {
    crate::blocking(move || list_local_builds_blocking(root)).await
}

fn list_local_builds_blocking(root: String) -> Result<Vec<LocalBuild>, String> {
    let base = if root.trim().is_empty() {
        default_minecraft_root()
    } else {
        PathBuf::from(root)
    };
    let versions = base.join("versions");
    if !versions.exists() {
        return Ok(vec![]);
    }

    let entries = std::fs::read_dir(&versions)
        .map_err(|e| format!("Failed to read {}: {e}", versions.display()))?;

    let mut builds = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let id = entry.file_name().to_string_lossy().to_string();
        let meta = entry.metadata().ok();
        let (mc, loader) = inspect_version_folder(&path, &id);
        builds.push(LocalBuild {
            name: id.clone(),
            id,
            path: path.to_string_lossy().to_string(),
            mc,
            loader,
            created_ms: meta.as_ref().and_then(|m| system_time_ms(m.created())),
            modified_ms: meta.as_ref().and_then(|m| system_time_ms(m.modified())),
        });
    }
    builds.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    Ok(builds)
}

fn list_files_with_ext(dir: &Path, extensions: &[&str]) -> Vec<LocalFile> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return vec![];
    };
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        let lower = file_name.to_lowercase();
        // ".disabled" suffix convention marks a disabled pack/mod.
        let enabled = !lower.ends_with(".disabled");
        let effective = lower.trim_end_matches(".disabled").to_string();
        if !extensions
            .iter()
            .any(|ext| effective.ends_with(&format!(".{ext}")))
        {
            continue;
        }
        let meta = entry.metadata().ok();
        let size_mb = meta
            .as_ref()
            .map(|m| (m.len() as f64) / (1024.0 * 1024.0))
            .unwrap_or(0.0);
        let stem = file_name
            .trim_end_matches(".disabled")
            .rsplit_once('.')
            .map(|(s, _)| s.to_string())
            .unwrap_or_else(|| file_name.clone());
        files.push(LocalFile {
            name: stem,
            file_name,
            path: path.to_string_lossy().to_string(),
            size_mb: (size_mb * 100.0).round() / 100.0,
            modified_ms: meta.as_ref().and_then(|m| system_time_ms(m.modified())),
            enabled,
        });
    }
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files
}

fn dir_size_bytes(path: &Path, depth: u32) -> u64 {
    if depth > 12 {
        return 0;
    }
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let child = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            total = total.saturating_add(dir_size_bytes(&child, depth + 1));
        } else if file_type.is_file() {
            if let Ok(meta) = entry.metadata() {
                total = total.saturating_add(meta.len());
            }
        }
    }
    total
}

/// A world folder with what its level.dat says. Fields stay empty when it can't be read.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalWorld {
    #[serde(flatten)]
    pub file: LocalFile,
    #[serde(flatten)]
    pub level: LevelInfo,
}

#[derive(Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LevelInfo {
    /// Text: an i64 doesn't fit a JavaScript number.
    pub seed: Option<String>,
    pub game_type: Option<i64>,
    pub hardcore: bool,
    pub difficulty: Option<i64>,
    pub version: Option<String>,
    pub level_name: Option<String>,
}

fn read_level(path: &Path) -> LevelInfo {
    use std::io::Read;
    const MAX: u64 = 64 * 1024 * 1024;
    let mut raw = Vec::new();
    let Ok(file) = std::fs::File::open(path) else { return LevelInfo::default() };
    if flate2::read::GzDecoder::new(file).take(MAX).read_to_end(&mut raw).is_err() {
        return LevelInfo::default();
    }
    parse_level(&raw)
}

fn parse_level(raw: &[u8]) -> LevelInfo {
    use fastnbt::Value as Nbt;
    let Ok(Nbt::Compound(root)) = fastnbt::from_bytes::<Nbt>(raw) else { return LevelInfo::default() };
    let Some(Nbt::Compound(data)) = root.get("Data") else { return LevelInfo::default() };
    let num = |v: Option<&Nbt>| v.and_then(Nbt::as_i64);
    let text = |v: Option<&Nbt>| match v {
        Some(Nbt::String(s)) => Some(s.clone()),
        _ => None,
    };
    // 1.16+ keeps the seed in WorldGenSettings; older worlds have RandomSeed.
    let seed = match data.get("WorldGenSettings") {
        Some(Nbt::Compound(gen)) => num(gen.get("seed")),
        _ => None,
    };
    LevelInfo {
        seed: seed.or_else(|| num(data.get("RandomSeed"))).map(|n| n.to_string()),
        game_type: num(data.get("GameType")),
        hardcore: num(data.get("hardcore")).unwrap_or(0) != 0,
        difficulty: num(data.get("Difficulty")),
        version: match data.get("Version") {
            Some(Nbt::Compound(v)) => text(v.get("Name")),
            _ => None,
        },
        level_name: text(data.get("LevelName")),
    }
}

fn list_world_dirs(dir: &Path) -> Vec<LocalWorld> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return vec![];
    };
    let mut worlds = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() || !path.join("level.dat").exists() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let meta = entry.metadata().ok();
        let size_mb = dir_size_bytes(&path, 0) as f64 / 1_048_576.0;
        worlds.push(LocalWorld {
            level: read_level(&path.join("level.dat")),
            file: LocalFile {
                file_name: name.clone(),
                name,
                path: path.to_string_lossy().to_string(),
                size_mb: (size_mb * 100.0).round() / 100.0,
                modified_ms: meta.as_ref().and_then(|m| system_time_ms(m.modified())),
                enabled: true,
            },
        });
    }
    worlds.sort_by(|a, b| b.file.modified_ms.cmp(&a.file.modified_ms));
    worlds
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalContent {
    pub root: String,
    pub mods: Vec<LocalFile>,
    pub resourcepacks: Vec<LocalFile>,
    pub shaderpacks: Vec<LocalFile>,
    pub datapacks: Vec<LocalFile>,
    pub worlds: Vec<LocalWorld>,
}

#[tauri::command]
pub async fn list_local_content(root: String) -> Result<LocalContent, String> {
    crate::blocking(move || list_local_content_blocking(root)).await
}

fn list_local_content_blocking(root: String) -> Result<LocalContent, String> {
    let trimmed = root.trim();
    if trimmed.is_empty() {
        return Err("Missing build instance root".into());
    }
    let base = PathBuf::from(trimmed);

    Ok(LocalContent {
        root: base.to_string_lossy().to_string(),
        mods: list_files_with_ext(&base.join("mods"), &["jar"]),
        resourcepacks: list_files_with_ext(&base.join("resourcepacks"), &["zip"]),
        shaderpacks: list_files_with_ext(&base.join("shaderpacks"), &["zip"]),
        datapacks: list_files_with_ext(&base.join("datapacks"), &["zip"]),
        worlds: list_world_dirs(&base.join("saves")),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn level_dat_gives_the_exact_seed() {
        let nbt = |v: Value| fastnbt::to_bytes(&v).unwrap();
        let new = parse_level(&nbt(json!({"Data": {
            "WorldGenSettings": {"seed": -6354528715374607000i64}, "GameType": 1, "Difficulty": 3,
            "Version": {"Name": "1.20.1"}, "LevelName": "Home"
        }})));
        assert_eq!(new.seed.as_deref(), Some("-6354528715374607000"));
        assert_eq!((new.game_type, new.difficulty, new.version.as_deref()), (Some(1), Some(3), Some("1.20.1")));
        assert_eq!(parse_level(&nbt(json!({"Data": {"RandomSeed": 42i64}}))).seed.as_deref(), Some("42"));
        assert_eq!(parse_level(b"junk"), LevelInfo::default());
    }

    #[test]
    fn world_seeds_are_stringified_for_js() {
        let mut value = json!({
            "path": "C:\\\\saves\\\\Test01",
            "level_dat": {
                "Data": {
                    "WorldGenSettings": { "seed": -6354528715374607000i64 },
                    "RandomSeed": 123i64
                }
            }
        });
        stringify_world_seeds(&mut value);
        assert_eq!(
            value["level_dat"]["Data"]["WorldGenSettings"]["seed"],
            json!("-6354528715374607000")
        );
        assert_eq!(value["level_dat"]["Data"]["RandomSeed"], json!("123"));
    }
}
