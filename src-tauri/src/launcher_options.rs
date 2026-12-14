//! Launcher options that need the OS: start with the system, close to tray,
//! storage use and clean-up, data folders, screenshots and the last world.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::instances::{default_instances_root, sanitize_build_id};
use crate::paths::{cultforge_data_root, minecraft_data_root};

/* ------------------------------------------------------------ window close */

static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(false);
static CONFIRM_QUIT: AtomicBool = AtomicBool::new(true);

#[tauri::command]
pub fn set_window_behaviour(close_to_tray: bool, confirm_quit: bool) {
    CLOSE_TO_TRAY.store(close_to_tray, Ordering::Relaxed);
    CONFIRM_QUIT.store(confirm_quit, Ordering::Relaxed);
}

pub enum CloseAction {
    Hide,
    Ask,
    Quit,
}

/// What the main window's close does now.
pub fn close_action() -> CloseAction {
    if CLOSE_TO_TRAY.load(Ordering::Relaxed) {
        CloseAction::Hide
    } else if CONFIRM_QUIT.load(Ordering::Relaxed) && crate::launch::get_launch_status().running {
        CloseAction::Ask
    } else {
        CloseAction::Quit
    }
}

/* -------------------------------------------------------- start with system */

const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_NAME: &str = "CultForge";
const AUTOSTART_ARG: &str = "--autostart";

fn exe_for_autostart() -> Result<PathBuf, String> {
    // An AppImage runs from a temporary mount; register the image itself.
    if let Ok(img) = std::env::var("APPIMAGE") {
        if !img.trim().is_empty() {
            return Ok(PathBuf::from(img));
        }
    }
    std::env::current_exe().map_err(|e| format!("Can't find CultForge's program file: {e}"))
}

#[cfg(target_os = "windows")]
fn reg(args: &[&str]) -> Result<bool, String> {
    let mut cmd = Command::new("reg");
    cmd.args(args);
    crate::win_proc::apply_no_window(&mut cmd);
    let out = cmd.output().map_err(|e| format!("reg: {e}"))?;
    Ok(out.status.success())
}

#[cfg(target_os = "macos")]
fn launch_agent() -> Option<PathBuf> {
    std::env::var("HOME").ok().map(|h| PathBuf::from(h).join("Library/LaunchAgents/com.cultforge.app.plist"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn desktop_entry() -> Option<PathBuf> {
    let base = std::env::var("XDG_CONFIG_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .or_else(|| std::env::var("HOME").ok().map(|h| PathBuf::from(h).join(".config")))?;
    Some(base.join("autostart").join("cultforge.desktop"))
}

#[cfg(target_os = "macos")]
fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

#[tauri::command]
pub async fn set_autostart(enabled: bool) -> Result<bool, String> {
    crate::blocking(move || set_autostart_now(enabled)).await
}

fn set_autostart_now(enabled: bool) -> Result<bool, String> {
    let exe = exe_for_autostart()?;
    let exe_s = exe.to_string_lossy().to_string();
    #[cfg(target_os = "windows")]
    {
        let ok = if enabled {
            let value = format!("\"{exe_s}\" {AUTOSTART_ARG}");
            reg(&["add", RUN_KEY, "/v", RUN_NAME, "/t", "REG_SZ", "/d", &value, "/f"])?
        } else {
            reg(&["delete", RUN_KEY, "/v", RUN_NAME, "/f"])? || !autostart_now()
        };
        if !ok {
            return Err("Windows didn't accept the start-up entry.".into());
        }
    }
    #[cfg(target_os = "macos")]
    {
        let path = launch_agent().ok_or("No home folder")?;
        if enabled {
            let plist = format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>Label</key><string>com.cultforge.app</string><key>ProgramArguments</key><array><string>{}</string><string>{AUTOSTART_ARG}</string></array><key>RunAtLoad</key><true/></dict></plist>\n",
                xml_escape(&exe_s)
            );
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir).map_err(|e| e.to_string())?;
            }
            fs::write(&path, plist).map_err(|e| format!("Write {}: {e}", path.display()))?;
        } else if path.exists() {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let path = desktop_entry().ok_or("No config folder")?;
        if enabled {
            // Desktop entries quote with double quotes; escape the four reserved characters.
            let q = exe_s.replace('\\', "\\\\").replace('"', "\\\"").replace('`', "\\`").replace('$', "\\$");
            let entry = format!("[Desktop Entry]\nType=Application\nName=CultForge\nExec=\"{q}\" {AUTOSTART_ARG}\nX-GNOME-Autostart-enabled=true\n");
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir).map_err(|e| e.to_string())?;
            }
            fs::write(&path, entry).map_err(|e| format!("Write {}: {e}", path.display()))?;
        } else if path.exists() {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    }
    let _ = exe_s;
    Ok(autostart_now())
}

#[tauri::command]
pub async fn autostart_enabled() -> Result<bool, String> {
    crate::blocking(|| Ok(autostart_now())).await
}

fn autostart_now() -> bool {
    #[cfg(target_os = "windows")]
    {
        reg(&["query", RUN_KEY, "/v", RUN_NAME]).unwrap_or(false)
    }
    #[cfg(target_os = "macos")]
    {
        launch_agent().is_some_and(|p| p.is_file())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        desktop_entry().is_some_and(|p| p.is_file())
    }
}

/// True when the OS started CultForge at sign-in (the start-up entry passes --autostart).
#[tauri::command]
pub fn launched_at_login() -> bool {
    std::env::args().any(|a| a == AUTOSTART_ARG)
}

/* ------------------------------------------------------------------ storage */

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageItem {
    pub id: String,
    pub path: String,
    pub bytes: u64,
}

fn dir_size(path: &Path, depth: u32) -> u64 {
    let Ok(rd) = fs::read_dir(path) else { return 0 };
    let mut total = 0;
    for e in rd.flatten() {
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            if depth < 64 {
                total += dir_size(&e.path(), depth + 1);
            }
        } else if let Ok(m) = e.metadata() {
            total += m.len();
        }
    }
    total
}

fn instance_dirs() -> Vec<PathBuf> {
    fs::read_dir(default_instances_root())
        .map(|rd| rd.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect())
        .unwrap_or_default()
}

fn sum_sub(sub: &str) -> u64 {
    instance_dirs().iter().map(|d| dir_size(&d.join(sub), 0)).sum()
}

fn storage_items() -> Vec<StorageItem> {
    let data = cultforge_data_root();
    let inst = default_instances_root();
    let item = |id: &str, path: &Path, bytes: u64| StorageItem { id: id.into(), path: path.to_string_lossy().to_string(), bytes };
    vec![
        item("instances", &inst, dir_size(&inst, 0)),
        item("cache", &inst, sum_sub(".cultforge-cache")),
        item("logs", &inst, sum_sub("logs") + sum_sub("crash-reports")),
        item("natives", &inst, sum_sub("natives")),
        item("runtimes", &crate::java_runtime::runtimes_root(), dir_size(&crate::java_runtime::runtimes_root(), 0)),
        item("backups", &data.join("backups"), dir_size(&data.join("backups"), 0)),
        item("minecraft", &minecraft_data_root(), 0),
    ]
}

#[tauri::command]
pub async fn storage_overview() -> Result<Vec<StorageItem>, String> {
    crate::blocking(|| Ok(storage_items())).await
}

fn older_than(path: &Path, cutoff: SystemTime) -> bool {
    fs::metadata(path).and_then(|m| m.modified()).map(|t| t < cutoff).unwrap_or(false)
}

/// Delete old game logs in one instance's logs/ (never the two current ones). Returns bytes freed.
pub(crate) fn clean_logs_in(dir: &Path, cutoff: SystemTime) -> u64 {
    let Ok(rd) = fs::read_dir(dir) else { return 0 };
    let mut freed = 0;
    for e in rd.flatten() {
        let p = e.path();
        let name = e.file_name().to_string_lossy().to_ascii_lowercase();
        if !p.is_file() || name == "latest.log" || name == "cultforge-launch.log" || name == "debug.log" {
            continue;
        }
        if !(name.ends_with(".log") || name.ends_with(".log.gz")) || !older_than(&p, cutoff) {
            continue;
        }
        let len = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        if fs::remove_file(&p).is_ok() {
            freed += len;
        }
    }
    freed
}

/// Clean one kind of re-creatable data. `logs` keeps the last `days` days;
/// `cache` and `natives` are rebuilt on the next download or launch.
#[tauri::command]
pub async fn storage_clean(kind: String, days: Option<u32>) -> Result<u64, String> {
    if crate::launch::get_launch_status().running && kind != "logs" {
        return Err("Close Minecraft first.".into());
    }
    let days = u64::from(days.unwrap_or(30).clamp(1, 3650));
    crate::blocking(move || {
        let cutoff = SystemTime::now() - Duration::from_secs(days * 86_400);
        let mut freed = 0;
        for d in instance_dirs() {
            freed += match kind.as_str() {
                "logs" => clean_logs_in(&d.join("logs"), cutoff),
                "cache" | "natives" => {
                    let sub = d.join(if kind == "cache" { ".cultforge-cache" } else { "natives" });
                    let size = dir_size(&sub, 0);
                    if sub.is_dir() && fs::remove_dir_all(&sub).is_ok() {
                        size
                    } else {
                        0
                    }
                }
                _ => return Err(format!("Unknown clean-up: {kind}")),
            };
        }
        Ok(freed)
    })
    .await
}

/// Open one of CultForge's folders (fixed list, nothing user-supplied).
#[tauri::command]
pub async fn open_data_folder(which: String) -> Result<(), String> {
    crate::blocking(move || open_data_folder_now(&which)).await
}

fn open_data_folder_now(which: &str) -> Result<(), String> {
    let data = cultforge_data_root();
    let path = match which {
        "data" => data,
        "instances" => default_instances_root(),
        "runtimes" => crate::java_runtime::runtimes_root(),
        "backups" => data.join("backups"),
        "minecraft" => minecraft_data_root(),
        "logs" => data.join("logs"),
        _ => return Err(format!("Unknown folder: {which}")),
    };
    fs::create_dir_all(&path).map_err(|e| format!("Create {}: {e}", path.display()))?;
    crate::instances::open_in_os_file_manager(&path)
}

/* -------------------------------------------------------------- custom Java */

/// Check a custom Java path the way launch does, and report its version line.
#[tauri::command]
pub async fn check_java(path: String) -> Result<String, String> {
    crate::blocking(move || {
        let p = crate::launch::check_java_path(&path)?;
        crate::launch::java_version_string(&p).ok_or_else(|| format!("{} didn't answer -version; is it a Java runtime?", p.display()))
    })
    .await
}

/* --------------------------------------------------------- screenshots, worlds */

fn instance_sub(build_id: &str, sub: &str) -> Result<PathBuf, String> {
    Ok(default_instances_root().join(sanitize_build_id(build_id)?).join(sub))
}

fn mtime_ms(p: &Path) -> u64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Screenshots taken since `since_ms`.
#[tauri::command]
pub async fn count_new_screenshots(build_id: String, since_ms: u64) -> Result<u32, String> {
    crate::blocking(move || count_new_screenshots_now(&build_id, since_ms)).await
}

fn count_new_screenshots_now(build_id: &str, since_ms: u64) -> Result<u32, String> {
    let dir = instance_sub(build_id, "screenshots")?;
    let Ok(rd) = fs::read_dir(&dir) else { return Ok(0) };
    Ok(rd
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().to_ascii_lowercase().ends_with(".png") && mtime_ms(&e.path()) >= since_ms)
        .count() as u32)
}

#[tauri::command]
pub async fn open_build_screenshots(build_id: String) -> Result<(), String> {
    crate::blocking(move || {
        let dir = instance_sub(&build_id, "screenshots")?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        crate::instances::open_in_os_file_manager(&dir)
    })
    .await
}

/// The world played most recently (saves/<name>/level.dat newest), for Quick Play.
#[tauri::command]
pub async fn last_played_world(build_id: String) -> Result<Option<String>, String> {
    crate::blocking(move || last_played_world_now(&build_id)).await
}

fn last_played_world_now(build_id: &str) -> Result<Option<String>, String> {
    let saves = instance_sub(build_id, "saves")?;
    let Ok(rd) = fs::read_dir(&saves) else { return Ok(None) };
    Ok(rd
        .flatten()
        .filter(|e| e.path().join("level.dat").is_file())
        .max_by_key(|e| mtime_ms(&e.path().join("level.dat")))
        .map(|e| e.file_name().to_string_lossy().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_logs_go_current_ones_stay() {
        let dir = std::env::temp_dir().join(format!("cf-logs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for n in ["latest.log", "cultforge-launch.log", "2020-01-01-1.log.gz", "notes.txt"] {
            fs::write(dir.join(n), "x").unwrap();
        }
        // Everything is "older" than a cutoff in the future.
        let freed = clean_logs_in(&dir, SystemTime::now() + Duration::from_secs(60));
        assert_eq!(freed, 1);
        assert!(dir.join("latest.log").exists());
        assert!(dir.join("cultforge-launch.log").exists());
        assert!(dir.join("notes.txt").exists());
        assert!(!dir.join("2020-01-01-1.log.gz").exists());
        // Nothing is older than a cutoff in the past.
        fs::write(dir.join("a.log"), "x").unwrap();
        assert_eq!(clean_logs_in(&dir, SystemTime::now() - Duration::from_secs(3600)), 0);
        let _ = fs::remove_dir_all(&dir);
    }
}
