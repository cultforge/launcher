//! Cross-platform CultForge / Minecraft data roots and companion binary search.

use std::path::{Path, PathBuf};

/// Writable CultForge application data directory.
///
/// Priority: `CULTFORGE_HOME` → platform default → `./CultForge`.
///
/// | Platform | Default |
/// |----------|---------|
/// | Windows  | `%APPDATA%/CultForge` |
/// | macOS    | `~/Library/Application Support/CultForge` |
/// | Linux    | `$XDG_DATA_HOME/CultForge` or `~/.local/share/CultForge` |
pub fn cultforge_data_root() -> PathBuf {
    if let Ok(home) = std::env::var("CULTFORGE_HOME") {
        let trimmed = home.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }

    #[cfg(windows)]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let trimmed = appdata.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed).join("CultForge");
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let trimmed = home.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed)
                    .join("Library")
                    .join("Application Support")
                    .join("CultForge");
            }
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
            let trimmed = xdg.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed).join("CultForge");
            }
        }
        if let Ok(home) = std::env::var("HOME") {
            let trimmed = home.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed)
                    .join(".local")
                    .join("share")
                    .join("CultForge");
            }
        }
    }

    PathBuf::from("CultForge")
}

/// Shared Mojang `.minecraft` root (versions / libraries / assets).
///
/// Priority: `CULTFORGE_MINECRAFT_ROOT` → platform default → `./.minecraft`.
pub fn minecraft_data_root() -> PathBuf {
    if let Ok(custom) = std::env::var("CULTFORGE_MINECRAFT_ROOT") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }

    #[cfg(windows)]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let trimmed = appdata.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed).join(".minecraft");
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let trimmed = home.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed)
                    .join("Library")
                    .join("Application Support")
                    .join("minecraft");
            }
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let trimmed = home.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed).join(".minecraft");
            }
        }
    }

    PathBuf::from(".minecraft")
}

/// Directories to search for bundled companion binaries (`client`, `scanner`, …).
///
/// Includes Tauri macOS layout: `Contents/MacOS` → `Contents/Resources[/resources]`.
pub fn companion_search_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let mut push_unique = |p: PathBuf| {
        if !dirs.iter().any(|d| d == &p) {
            dirs.push(p);
        }
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            push_unique(exe_dir.to_path_buf());
            push_unique(exe_dir.join("resources"));

            #[cfg(target_os = "macos")]
            {
                // Contents/MacOS/../Resources and nested resources/ from tauri.conf paths.
                let resources = exe_dir.join("..").join("Resources");
                push_unique(resources.clone());
                push_unique(resources.join("resources"));
            }

            // Gen3 dev builds borrow v2's companions (client.py, client.exe,
            // scanner.exe, ctfgbroker.exe) from the sibling checkout instead of
            // vendoring binaries. Override with CULTFORGE_V2_DIR.
            #[cfg(debug_assertions)]
            {
                let v2 = std::env::var("CULTFORGE_V2_DIR")
                    .ok()
                    .filter(|s| !s.trim().is_empty())
                    .map(PathBuf::from)
                    .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("cultforge"));
                push_unique(v2.clone());
                push_unique(v2.join("src-tauri").join("resources"));
                push_unique(v2.join("dist-sidecar"));
            }

            let mut dir = exe_dir.parent().map(|p| p.to_path_buf());
            for _ in 0..4 {
                if let Some(ref d) = dir {
                    push_unique(d.clone());
                    push_unique(d.join("resources"));
                    #[cfg(target_os = "macos")]
                    {
                        push_unique(d.join("Resources"));
                        push_unique(d.join("Resources").join("resources"));
                    }
                    dir = d.parent().map(|p| p.to_path_buf());
                }
            }
        }
    }

    dirs
}

/// First existing companion binary among search roots + optional extra paths.
pub fn find_companion_named(name: &str, extras: &[PathBuf]) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = companion_search_dirs()
        .into_iter()
        .map(|d| d.join(name))
        .collect();
    for extra in extras {
        candidates.push(extra.join(name));
        candidates.push(extra.clone());
    }
    first_existing_file(&candidates)
}

fn first_existing_file(paths: &[PathBuf]) -> Option<PathBuf> {
    for candidate in paths {
        if candidate.is_file() {
            if let Ok(canonical) = candidate.canonicalize() {
                return Some(canonical);
            }
            return Some(candidate.clone());
        }
    }
    None
}

/// Ensure a directory exists; ignore errors (caller may still fail later).
pub fn ensure_dir(path: &Path) {
    let _ = std::fs::create_dir_all(path);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cultforge_root_non_empty() {
        let root = cultforge_data_root();
        assert!(!root.as_os_str().is_empty());
    }

    #[test]
    fn minecraft_root_non_empty() {
        let root = minecraft_data_root();
        assert!(!root.as_os_str().is_empty());
    }
}
