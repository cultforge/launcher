//! Text settings files inside a build instance: `options.txt`, shader options,
//! and mod configs under `config/` and `defaultconfigs/`.
//!
//! The first time a file is read (or written) its current contents are copied
//! to `{instance}/cultforge/defaults/<relative path>`; "reset" restores that
//! copy. Paths are relative to the instance, use forward slashes, and must stay
//! inside a small set of folders with known text extensions.

use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::instances::{default_instances_root, sanitize_build_id};

/// Largest file we read or write (bytes).
const MAX_BYTES: u64 = 1024 * 1024;
/// Stop scanning after this many files (huge packs).
const MAX_FILES: usize = 4000;
/// How deep to walk under `config/` and `defaultconfigs/`.
const MAX_DEPTH: usize = 8;

const ALLOWED_EXT: &[&str] = &[
    "toml", "json", "json5", "properties", "cfg", "txt", "yml", "yaml", "ini", "snbt",
];
const CONFIG_DIRS: &[&str] = &["config", "defaultconfigs"];
const ROOT_FILES: &[&str] = &["options.txt", "optionsshaders.txt", "optionsof.txt"];
const DEFAULTS_DIR: &str = "cultforge/defaults";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceFileInfo {
    /// Relative to the instance, forward slashes.
    pub path: String,
    pub size_bytes: u64,
    pub modified_ms: Option<u64>,
    pub has_default: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceFileText {
    pub text: String,
    pub default_text: Option<String>,
    pub exists: bool,
}

fn instance_dir(build_id: &str) -> Result<PathBuf, String> {
    let safe = sanitize_build_id(build_id)?;
    let dir = default_instances_root().join(safe);
    if !dir.is_dir() {
        return Err("This build's folder doesn't exist yet".into());
    }
    dir.canonicalize()
        .map_err(|e| format!("Failed to resolve {}: {e}", dir.display()))
}

fn ext_allowed(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| ALLOWED_EXT.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Validate a relative path and return its components as a `PathBuf`.
fn clean_rel(rel: &str) -> Result<PathBuf, String> {
    let rel = rel.trim().replace('\\', "/");
    if rel.is_empty() {
        return Err("Missing file path".into());
    }
    // Absolute paths, drive letters and NTFS stream names.
    if rel.starts_with('/') || rel.contains(':') || rel.contains('\0') {
        return Err("Only paths inside the build folder are allowed".into());
    }
    let mut parts: Vec<String> = Vec::new();
    for comp in Path::new(&rel).components() {
        match comp {
            Component::Normal(s) => {
                let s = s.to_str().ok_or("Invalid file name")?;
                if s.is_empty() {
                    return Err("Invalid file path".into());
                }
                parts.push(s.to_string());
            }
            _ => return Err("Only paths inside the build folder are allowed".into()),
        }
    }
    let path: PathBuf = parts.iter().collect();
    if !ext_allowed(&path) {
        return Err("That kind of file can't be edited here".into());
    }
    let first = parts[0].as_str();
    let allowed_area = match parts.len() {
        1 => ROOT_FILES.contains(&first),
        2 if first == "shaderpacks" => parts[1].to_ascii_lowercase().ends_with(".txt"),
        _ => CONFIG_DIRS.contains(&first),
    };
    if !allowed_area {
        return Err("Only settings files can be edited here".into());
    }
    Ok(path)
}

/// Nearest existing ancestor of `path`, canonicalised, must sit under `root`.
fn ensure_inside(root: &Path, path: &Path) -> Result<(), String> {
    let mut probe = path.to_path_buf();
    loop {
        if probe.exists() {
            let canon = probe
                .canonicalize()
                .map_err(|e| format!("Failed to resolve {}: {e}", probe.display()))?;
            if canon.starts_with(root) {
                return Ok(());
            }
            return Err("Path resolves outside the build folder".into());
        }
        if !probe.pop() {
            return Err("Invalid file path".into());
        }
    }
}

fn resolve(build_id: &str, rel: &str) -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let root = instance_dir(build_id)?;
    let rel = clean_rel(rel)?;
    let file = root.join(&rel);
    ensure_inside(&root, &file)?;
    let snapshot = root.join(DEFAULTS_DIR).join(&rel);
    ensure_inside(&root, &snapshot)?;
    Ok((root, file, snapshot))
}

fn read_text(path: &Path) -> Result<String, String> {
    let meta = fs::metadata(path).map_err(|e| format!("Read {}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    if meta.len() > MAX_BYTES {
        return Err("This file is larger than 1 MB".into());
    }
    let bytes = fs::read(path).map_err(|e| format!("Read {}: {e}", path.display()))?;
    let text = String::from_utf8_lossy(&bytes);
    // Drop a UTF-8 BOM so parsers see the first key.
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_string())
}

fn atomic_write(path: &Path, text: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Create {}: {e}", parent.display()))?;
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Invalid file name")?;
    let tmp = path.with_file_name(format!(".{file_name}.cftmp"));
    {
        let mut f = fs::File::create(&tmp).map_err(|e| format!("Write {}: {e}", tmp.display()))?;
        f.write_all(text.as_bytes())
            .map_err(|e| format!("Write {}: {e}", tmp.display()))?;
        f.sync_all().ok();
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Write {}: {e}", path.display())
    })
}

/// Copy the current file to the defaults folder unless a snapshot exists.
fn snapshot_if_missing(file: &Path, snapshot: &Path) -> Result<(), String> {
    if snapshot.is_file() || !file.is_file() {
        return Ok(());
    }
    let text = read_text(file)?;
    atomic_write(snapshot, &text)
}

fn modified_ms(meta: &fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

fn rel_string(rel: &Path) -> String {
    rel.components()
        .filter_map(|c| match c {
            Component::Normal(s) => s.to_str().map(|s| s.to_string()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn push_info(out: &mut Vec<InstanceFileInfo>, root: &Path, rel: &Path) {
    let file = root.join(rel);
    let Ok(meta) = fs::symlink_metadata(&file) else {
        return;
    };
    if !meta.is_file() {
        return;
    }
    out.push(InstanceFileInfo {
        path: rel_string(rel),
        size_bytes: meta.len(),
        modified_ms: modified_ms(&meta),
        has_default: root.join(DEFAULTS_DIR).join(rel).is_file(),
    });
}

fn walk(root: &Path, rel: &Path, depth: usize, out: &mut Vec<InstanceFileInfo>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(entries) = fs::read_dir(root.join(rel)) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if out.len() >= MAX_FILES {
            return;
        }
        // file_type() does not follow symlinks, so linked folders can't loop.
        let Ok(ft) = entry.file_type() else { continue };
        let name = entry.file_name();
        let child = rel.join(&name);
        if ft.is_dir() {
            walk(root, &child, depth + 1, out);
        } else if ft.is_file() && ext_allowed(&child) {
            push_info(out, root, &child);
        }
    }
}

#[tauri::command]
pub async fn list_instance_config_files(build_id: String) -> Result<Vec<InstanceFileInfo>, String> {
    let root = instance_dir(&build_id)?;
    let mut out = Vec::new();
    for name in ROOT_FILES {
        push_info(&mut out, &root, Path::new(name));
    }
    if let Ok(entries) = fs::read_dir(root.join("shaderpacks")) {
        let mut names: Vec<_> = entries
            .flatten()
            .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
            .map(|e| e.file_name())
            .filter(|n| n.to_string_lossy().to_ascii_lowercase().ends_with(".txt"))
            .collect();
        names.sort();
        for n in names {
            push_info(&mut out, &root, &Path::new("shaderpacks").join(n));
        }
    }
    for dir in CONFIG_DIRS {
        walk(&root, Path::new(dir), 1, &mut out);
    }
    Ok(out)
}

#[tauri::command]
pub async fn read_instance_file(build_id: String, rel_path: String) -> Result<InstanceFileText, String> {
    let (_, file, snapshot) = resolve(&build_id, &rel_path)?;
    if !file.exists() {
        let default_text = if snapshot.is_file() { Some(read_text(&snapshot)?) } else { None };
        return Ok(InstanceFileText { text: String::new(), default_text, exists: false });
    }
    let text = read_text(&file)?;
    if !snapshot.is_file() {
        atomic_write(&snapshot, &text)?;
    }
    let default_text = Some(read_text(&snapshot)?);
    Ok(InstanceFileText { text, default_text, exists: true })
}

#[tauri::command]
pub async fn write_instance_file(build_id: String, rel_path: String, text: String) -> Result<(), String> {
    if text.len() as u64 > MAX_BYTES {
        return Err("That's more than 1 MB of text".into());
    }
    let (_, file, snapshot) = resolve(&build_id, &rel_path)?;
    if file.exists() && !file.is_file() {
        return Err("Not a file".into());
    }
    if file.exists() {
        snapshot_if_missing(&file, &snapshot)?;
    } else if !snapshot.is_file() {
        // The file didn't exist before CultForge wrote it: its default is empty.
        atomic_write(&snapshot, "")?;
    }
    atomic_write(&file, &text)
}

#[tauri::command]
pub async fn reset_instance_file(build_id: String, rel_path: String) -> Result<String, String> {
    let (_, file, snapshot) = resolve(&build_id, &rel_path)?;
    if !snapshot.is_file() {
        return Err("No saved default for this file yet".into());
    }
    let text = read_text(&snapshot)?;
    atomic_write(&file, &text)?;
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::clean_rel;

    #[test]
    fn rejects_escapes() {
        assert!(clean_rel("../options.txt").is_err());
        assert!(clean_rel("config/../../x.toml").is_err());
        assert!(clean_rel("/etc/passwd.txt").is_err());
        assert!(clean_rel("C:/x/config/a.toml").is_err());
        assert!(clean_rel("config/a.exe").is_err());
        assert!(clean_rel("saves/x.txt").is_err());
        assert!(clean_rel("shaderpacks/a/b.txt").is_err());
        assert!(clean_rel("config").is_err());
    }

    #[test]
    fn accepts_settings_files() {
        assert!(clean_rel("options.txt").is_ok());
        assert!(clean_rel("config/create-common.toml").is_ok());
        assert!(clean_rel("config\\jei\\jei-client.ini").is_ok());
        assert!(clean_rel("defaultconfigs/x-server.toml").is_ok());
        assert!(clean_rel("shaderpacks/Complementary.zip.txt").is_ok());
    }
}
