//! Local Minecraft server status broker (`ctfgbroker` / mping).

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use once_cell::sync::Lazy;

use crate::win_proc;

static MPING_CHILD: Lazy<Mutex<Option<Child>>> = Lazy::new(|| Mutex::new(None));
const DEFAULT_PORT: u16 = 8270;

fn broker_binary_names() -> &'static [&'static str] {
    #[cfg(windows)]
    {
        &["ctfgbroker.exe", "ctfgbroker"]
    }
    #[cfg(not(windows))]
    {
        &["ctfgbroker", "ctfgbroker.exe"]
    }
}

fn cultforge_home() -> PathBuf {
    crate::paths::cultforge_data_root()
}

fn prepare_broker_binary(path: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let meta = std::fs::metadata(path)
            .map_err(|e| format!("broker metadata {}: {e}", path.display()))?;
        let mut perms = meta.permissions();
        let mode = perms.mode();
        if mode & 0o111 == 0 {
            perms.set_mode(mode | 0o755);
            std::fs::set_permissions(path, perms)
                .map_err(|e| format!("chmod +x {}: {e}", path.display()))?;
        }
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

fn look_for_broker() -> Option<PathBuf> {
    let names = broker_binary_names();
    let home = cultforge_home();
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let extras = [
        home.join(names[0]),
        manifest.join("resources").join(names[0]),
        manifest.join("..").join(names[0]),
    ];
    for name in names {
        if let Some(found) = crate::paths::find_companion_named(name, &extras) {
            return Some(found);
        }
    }
    None
}

fn mping_json_path() -> PathBuf {
    cultforge_home().join("api").join("mping.json")
}

#[tauri::command]
pub fn get_cultforge_home() -> String {
    cultforge_home().to_string_lossy().to_string()
}

#[tauri::command]
pub fn get_mping_port() -> u16 {
    std::env::var("MPING_PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(DEFAULT_PORT)
}

/// Replace `{CULTFORGE_HOME}/api/mping.json` with the given address list.
#[tauri::command(async)]
pub fn write_mping_servers(servers: Vec<String>) -> Result<(), String> {
    let path = mping_json_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Create api dir: {e}"))?;
    }
    let cleaned: Vec<String> = servers
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let json = serde_json::to_string_pretty(&cleaned)
        .map_err(|e| format!("Serialize mping.json: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Write mping.json: {e}"))?;
    Ok(())
}

#[tauri::command(async)]
pub fn read_mping_servers() -> Result<Vec<String>, String> {
    let path = mping_json_path();
    if !path.is_file() {
        return Ok(vec![]);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Read mping.json: {e}"))?;
    let list: Vec<String> =
        serde_json::from_str(&raw).map_err(|e| format!("Parse mping.json: {e}"))?;
    Ok(list)
}

/// Spawn ctfgbroker if present (idempotent).
/// Soft-optional: missing broker is `Ok("unavailable")`, never a hard error.
#[tauri::command(async)]
pub fn ensure_mping_broker() -> Result<String, String> {
    {
        let mut slot = MPING_CHILD.lock().unwrap();
        if let Some(child) = slot.as_mut() {
            match child.try_wait() {
                Ok(None) => return Ok(format!("already running on {}", get_mping_port())),
                Ok(Some(_)) => {
                    *slot = None;
                }
                Err(_) => {
                    *slot = None;
                }
            }
        }
    }

    let Some(broker) = look_for_broker() else {
        return Ok("unavailable".into());
    };
    if let Err(e) = prepare_broker_binary(&broker) {
        eprintln!("[cultforge] mping broker prepare: {e}");
        return Ok("unavailable".into());
    }

    // Ensure mping.json exists so broker does not exit 0 immediately.
    let path = mping_json_path();
    if !path.is_file() {
        write_mping_servers(vec![])?;
    }

    let home = cultforge_home();
    let port = get_mping_port();
    let mut cmd = Command::new(&broker);
    cmd.arg(port.to_string())
        .env("CULTFORGE_HOME", &home)
        .env("MPING_PORT", port.to_string())
        .current_dir(&home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    win_proc::apply_no_window(&mut cmd);

    match cmd.spawn() {
        Ok(child) => {
            *MPING_CHILD.lock().unwrap() = Some(child);
            Ok(format!(
                "started {} (home {}, port {})",
                broker.display(),
                home.display(),
                port
            ))
        }
        Err(e) => {
            eprintln!("[cultforge] mping broker spawn: {e}");
            Ok("unavailable".into())
        }
    }
}

pub fn kill_mping_broker() {
    if let Some(mut child) = MPING_CHILD.lock().unwrap().take() {
        win_proc::kill_tree(&mut child);
    }
    win_proc::kill_image("ctfgbroker.exe");
    win_proc::kill_image("ctfgbroker");
}
