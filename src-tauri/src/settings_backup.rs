//! Settings backups: one JSON bundle (launcher preferences plus each build's
//! game settings) written to a cloud-synced folder (OneDrive, iCloud Drive,
//! Dropbox, Google Drive) or the local data folder. The sync client does the
//! uploading, so this works on Windows, macOS and Linux without any account.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const FOLDER: &str = "CultForge Backups";
const KEEP: usize = 30;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupTarget {
    pub id: String,
    pub label: String,
    /// The synced root (the backup goes into `<path>/CultForge Backups`).
    pub path: String,
    pub cloud: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsBackup {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

fn home() -> Option<PathBuf> {
    #[cfg(windows)]
    let h = std::env::var("USERPROFILE").ok();
    #[cfg(not(windows))]
    let h = std::env::var("HOME").ok();
    h.map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
}

fn push(out: &mut Vec<BackupTarget>, id: &str, label: &str, path: PathBuf) {
    if path.is_dir() && !out.iter().any(|t| Path::new(&t.path) == path) {
        out.push(BackupTarget {
            id: id.into(),
            label: label.into(),
            path: path.to_string_lossy().to_string(),
            cloud: id != "local",
        });
    }
}

/// Cloud-synced folders found on this machine, plus the local data folder.
#[tauri::command(async)]
pub fn detect_backup_targets() -> Vec<BackupTarget> {
    let mut out = Vec::new();
    #[cfg(windows)]
    {
        for var in ["OneDriveConsumer", "OneDriveCommercial", "OneDrive"] {
            if let Ok(p) = std::env::var(var) {
                if !p.trim().is_empty() {
                    push(&mut out, "onedrive", "OneDrive", PathBuf::from(p.trim()));
                }
            }
        }
        // Google Drive for desktop mounts a virtual drive with a "My Drive" folder.
        for letter in b'D'..=b'Z' {
            let p = PathBuf::from(format!("{}:\\My Drive", letter as char));
            if p.is_dir() {
                push(&mut out, "gdrive", "Google Drive", p);
                break;
            }
        }
    }
    if let Some(h) = home() {
        #[cfg(target_os = "macos")]
        push(
            &mut out,
            "icloud",
            "iCloud Drive",
            h.join("Library").join("Mobile Documents").join("com~apple~CloudDocs"),
        );
        #[cfg(target_os = "macos")]
        if let Ok(rd) = fs::read_dir(h.join("Library").join("CloudStorage")) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                let (id, label) = if name.starts_with("GoogleDrive") {
                    ("gdrive", "Google Drive")
                } else if name.starts_with("OneDrive") {
                    ("onedrive", "OneDrive")
                } else if name.starts_with("Dropbox") {
                    ("dropbox", "Dropbox")
                } else {
                    continue;
                };
                let p = e.path();
                let my = p.join("My Drive");
                push(&mut out, id, label, if my.is_dir() { my } else { p });
            }
        }
        push(&mut out, "onedrive", "OneDrive", h.join("OneDrive"));
        push(&mut out, "dropbox", "Dropbox", h.join("Dropbox"));
        push(&mut out, "gdrive", "Google Drive", h.join("Google Drive"));
        push(&mut out, "gdrive", "Google Drive", h.join("GoogleDrive"));
        #[cfg(target_os = "linux")]
        push(&mut out, "nextcloud", "Nextcloud", h.join("Nextcloud"));
    }
    let local = crate::paths::cultforge_data_root();
    let _ = fs::create_dir_all(&local);
    push(&mut out, "local", "This PC only", local);
    out
}

fn backup_dir(root: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(root.trim());
    if root.as_os_str().is_empty() || !root.is_dir() {
        return Err("Backup folder not found".into());
    }
    Ok(root.join(FOLDER))
}

fn safe_name(name: &str) -> Result<String, String> {
    let s: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.') { c } else { '_' })
        .collect();
    if s.is_empty() || !s.ends_with(".json") || s.starts_with('.') {
        return Err("Backup name must end with .json".into());
    }
    Ok(s)
}

#[tauri::command]
pub async fn write_settings_backup(root: String, name: String, body: String) -> Result<String, String> {
    crate::blocking(move || write_settings_backup_blocking(root, name, body)).await
}

fn write_settings_backup_blocking(root: String, name: String, body: String) -> Result<String, String> {
    let dir = backup_dir(&root)?;
    fs::create_dir_all(&dir).map_err(|e| format!("Create {}: {e}", dir.display()))?;
    let path = dir.join(safe_name(&name)?);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, body).map_err(|e| format!("Write backup: {e}"))?;
    fs::rename(&tmp, &path).map_err(|e| format!("Save backup: {e}"))?;
    // Keep the newest KEEP bundles.
    if let Ok(mut list) = list_settings_backups_blocking(root) {
        for old in list.drain(KEEP.min(list.len())..) {
            let _ = fs::remove_file(old.path);
        }
    }
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn list_settings_backups(root: String) -> Result<Vec<SettingsBackup>, String> {
    crate::blocking(move || list_settings_backups_blocking(root)).await
}

fn list_settings_backups_blocking(root: String) -> Result<Vec<SettingsBackup>, String> {
    let dir = backup_dir(&root)?;
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("json") {
                continue;
            }
            let Ok(meta) = e.metadata() else { continue };
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(SettingsBackup {
                name: e.file_name().to_string_lossy().to_string(),
                path: p.to_string_lossy().to_string(),
                size_bytes: meta.len(),
                modified_ms,
            });
        }
    }
    out.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    Ok(out)
}

#[tauri::command]
pub async fn read_settings_backup(root: String, name: String) -> Result<String, String> {
    crate::blocking(move || read_settings_backup_blocking(root, name)).await
}

fn read_settings_backup_blocking(root: String, name: String) -> Result<String, String> {
    let path = backup_dir(&root)?.join(safe_name(&name)?);
    fs::read_to_string(&path).map_err(|e| format!("Read backup: {e}"))
}

#[tauri::command]
pub async fn delete_settings_backup(root: String, name: String) -> Result<(), String> {
    crate::blocking(move || delete_settings_backup_blocking(root, name)).await
}

fn delete_settings_backup_blocking(root: String, name: String) -> Result<(), String> {
    let path = backup_dir(&root)?.join(safe_name(&name)?);
    fs::remove_file(&path).map_err(|e| format!("Delete backup: {e}"))
}
