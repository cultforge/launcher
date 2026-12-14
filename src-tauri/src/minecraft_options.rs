//! Read/write per-build `options.txt` and toggle mods via `.disabled` rename.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionsEntry {
    /// Empty when `kind` is `"raw"` (blank / non key:value line).
    pub key: String,
    pub value: String,
    /// `"entry"` or `"raw"`.
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionsFile {
    pub path: String,
    pub exists: bool,
    pub entries: Vec<OptionsEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetEnabledResult {
    pub path: String,
    pub file_name: String,
    pub enabled: bool,
}

fn resolve_root(root: &str) -> Result<PathBuf, String> {
    let trimmed = root.trim();
    if trimmed.is_empty() {
        return Err("Missing build instance root".into());
    }
    Ok(PathBuf::from(trimmed))
}

fn options_path(root: &Path) -> PathBuf {
    root.join("options.txt")
}

/// Ensure `candidate` resolves under `allowed_root`.
fn path_under(candidate: &Path, allowed_root: &Path) -> Result<PathBuf, String> {
    let allowed = if allowed_root.exists() {
        allowed_root
            .canonicalize()
            .map_err(|e| format!("Failed to resolve {}: {e}", allowed_root.display()))?
    } else {
        allowed_root.to_path_buf()
    };

    let path = if candidate.exists() {
        candidate
            .canonicalize()
            .map_err(|e| format!("Failed to resolve {}: {e}", candidate.display()))?
    } else {
        let parent = candidate
            .parent()
            .ok_or_else(|| "Invalid path".to_string())?;
        let parent_canon = parent
            .canonicalize()
            .map_err(|e| format!("Failed to resolve {}: {e}", parent.display()))?;
        parent_canon.join(
            candidate
                .file_name()
                .ok_or_else(|| "Invalid path".to_string())?,
        )
    };

    if !path.starts_with(&allowed) {
        return Err(format!(
            "Path {} is outside allowed directory {}",
            path.display(),
            allowed.display()
        ));
    }
    Ok(path)
}

fn is_disabled_name(name: &str) -> bool {
    name.to_ascii_lowercase().ends_with(".disabled")
}

fn strip_disabled_suffix(name: &str) -> String {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".disabled") {
        name[..name.len() - ".disabled".len()].to_string()
    } else {
        name.to_string()
    }
}

fn parse_options_text(text: &str) -> Vec<OptionsEntry> {
    let mut entries = Vec::new();
    for line in text.lines() {
        if let Some((key, value)) = line.split_once(':') {
            if key.is_empty() {
                entries.push(OptionsEntry {
                    key: String::new(),
                    value: line.to_string(),
                    kind: "raw".into(),
                });
            } else {
                entries.push(OptionsEntry {
                    key: key.to_string(),
                    value: value.to_string(),
                    kind: "entry".into(),
                });
            }
        } else {
            entries.push(OptionsEntry {
                key: String::new(),
                value: line.to_string(),
                kind: "raw".into(),
            });
        }
    }
    entries
}

fn serialize_options(entries: &[OptionsEntry]) -> String {
    let mut out = String::new();
    for (i, entry) in entries.iter().enumerate() {
        if i > 0 {
            out.push('\n');
        }
        if entry.kind == "raw" || entry.key.is_empty() {
            out.push_str(&entry.value);
        } else {
            out.push_str(&entry.key);
            out.push(':');
            out.push_str(&entry.value);
        }
    }
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    out
}

fn atomic_write(path: &Path, contents: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "options.txt has no parent directory".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("Failed to create {}: {e}", parent.display()))?;

    let tmp = parent.join(format!("options.txt.{}.part", std::process::id()));
    {
        let mut file = fs::File::create(&tmp)
            .map_err(|e| format!("Failed to create temp options file: {e}"))?;
        file.write_all(contents.as_bytes())
            .map_err(|e| format!("Failed to write temp options file: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("Failed to sync temp options file: {e}"))?;
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Failed to replace options.txt (is Minecraft running?): {e}")
    })?;
    Ok(())
}

fn load_entries(root: &Path) -> Result<(PathBuf, bool, Vec<OptionsEntry>), String> {
    let path = options_path(root);
    if !path.exists() {
        return Ok((path, false, Vec::new()));
    }
    let text = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    Ok((path, true, parse_options_text(&text)))
}

#[tauri::command(async)]
pub fn set_mod_enabled(
    path: String,
    enabled: bool,
    root: String,
) -> Result<SetEnabledResult, String> {
    let instance = {
        let trimmed = root.trim();
        if trimmed.is_empty() {
            return Err("Missing build instance root".into());
        }
        let path = PathBuf::from(trimmed);
        if !crate::instances::is_under_instances(&path) {
            // Allow freshly created folders that aren't canonicalized yet.
            let instances = crate::instances::default_instances_root();
            let norm = |p: &PathBuf| p.to_string_lossy().replace('\\', "/").to_lowercase();
            if !norm(&path).starts_with(&norm(&instances)) {
                return Err("Mod path must be under CultForge/instances".into());
            }
        }
        path
    };
    let mods_dir = instance.join("mods");
    let current = PathBuf::from(path.trim());
    if current.as_os_str().is_empty() {
        return Err("Missing mod path".into());
    }
    let current = path_under(&current, &mods_dir)?;
    if !current.is_file() {
        return Err(format!("Mod file not found: {}", current.display()));
    }

    let file_name = current
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Invalid mod file name".to_string())?
        .to_string();

    let currently_enabled = !is_disabled_name(&file_name);
    if currently_enabled == enabled {
        return Ok(SetEnabledResult {
            path: current.to_string_lossy().to_string(),
            file_name,
            enabled,
        });
    }

    let new_name = if enabled {
        strip_disabled_suffix(&file_name)
    } else if is_disabled_name(&file_name) {
        file_name.clone()
    } else {
        format!("{file_name}.disabled")
    };

    let target = current
        .parent()
        .ok_or_else(|| "Invalid mod path".to_string())?
        .join(&new_name);

    if target != current {
        if target.exists() {
            return Err(format!(
                "Cannot rename: {} already exists",
                target.display()
            ));
        }
        fs::rename(&current, &target).map_err(|e| {
            format!("Failed to rename mod (is Minecraft running?): {e}")
        })?;
    }

    Ok(SetEnabledResult {
        path: target.to_string_lossy().to_string(),
        file_name: new_name,
        enabled,
    })
}

#[tauri::command(async)]
pub fn read_minecraft_options(root: String) -> Result<OptionsFile, String> {
    let base = resolve_root(&root)?;
    let (path, exists, entries) = load_entries(&base)?;
    Ok(OptionsFile {
        path: path.to_string_lossy().to_string(),
        exists,
        entries,
    })
}

#[tauri::command(async)]
pub fn write_minecraft_options(
    root: String,
    entries: Vec<OptionsEntry>,
) -> Result<OptionsFile, String> {
    let base = resolve_root(&root)?;
    let path = options_path(&base);
    // Sandbox without requiring the file to already exist.
    let expected = options_path(
        &if base.exists() {
            base.canonicalize()
                .unwrap_or_else(|_| base.clone())
        } else {
            base.clone()
        },
    );
    let path_check = if path.exists() {
        path_under(&path, &base)?
    } else {
        path.clone()
    };
    if path_check.file_name().and_then(|s| s.to_str()) != Some("options.txt") {
        return Err("Refusing to write a non-options.txt path".into());
    }
    let _ = expected;
    let text = serialize_options(&entries);
    atomic_write(&path, &text)?;
    Ok(OptionsFile {
        path: path.to_string_lossy().to_string(),
        exists: true,
        entries,
    })
}

