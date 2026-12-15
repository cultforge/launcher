use std::path::{Component, Path, PathBuf};

const ALLOWED_DEST: &[&str] = &["mods", "resourcepacks", "shaderpacks", "datapacks"];

/// Top-level dirs that guild reconcile may install into / prune.
pub const MANAGED_TOP_DIRS: &[&str] = &[
    "mods",
    "resourcepacks",
    "shaderpacks",
    "datapacks",
    "config",
];

pub fn sanitize_filename(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Empty filename".into());
    }
    let path = Path::new(trimmed);
    if path.is_absolute() {
        return Err("Absolute filenames are not allowed".into());
    }
    let mut parts = Vec::new();
    for component in path.components() {
        match component {
            Component::Normal(os) => {
                let text = os.to_string_lossy();
                if text.contains("..") {
                    return Err("Path traversal is not allowed".into());
                }
                parts.push(text.to_string());
            }
            _ => return Err("Invalid filename path components".into()),
        }
    }
    if parts.len() != 1 {
        return Err("Filename must be a single path segment".into());
    }
    Ok(parts.remove(0))
}

pub fn validate_dest_kind(kind: &str) -> Result<&str, String> {
    ALLOWED_DEST
        .iter()
        .copied()
        .find(|entry| *entry == kind)
        .ok_or_else(|| format!("Unsupported dest kind: {kind}"))
}

/// A data pack listed as a mod: a `.zip` (or a `.zip` the server named `.zip.jar`, which crashed
/// games next to the real Terralith mod) under `mods/`. Returns where it belongs, `datapacks/<x>.zip`;
/// None leaves the path alone.
pub fn datapack_route(rel: &str) -> Option<String> {
    let norm = rel.trim().replace('\\', "/");
    let (top, name) = norm.trim_start_matches('/').split_once('/')?;
    if !top.eq_ignore_ascii_case("mods") || name.contains('/') {
        return None;
    }
    let lower = name.to_ascii_lowercase();
    let file = if lower.ends_with(".zip.jar") {
        &name[..name.len() - 4]
    } else if lower.ends_with(".zip") {
        name
    } else {
        return None;
    };
    Some(format!("datapacks/{file}"))
}

pub fn install_path(build_location: &str, dest_kind: &str, filename: &str) -> Result<PathBuf, String> {
    let mut kind = validate_dest_kind(dest_kind)?;
    let mut safe_name = sanitize_filename(filename)?;
    if kind == "mods" {
        if let Some(routed) = datapack_route(&format!("mods/{safe_name}")) {
            log::warn!("{safe_name} is a data pack, not a mod: installing it as {routed}");
            kind = "datapacks";
            safe_name = routed["datapacks/".len()..].to_string();
        }
    }
    let root = PathBuf::from(build_location);
    if root.as_os_str().is_empty() {
        return Err("Build location is empty".into());
    }
    Ok(root.join(kind).join(safe_name))
}

/// Top-level folders a guild manifest may never write into (player data and launcher state).
pub const PROTECTED_TOP_DIRS: &[&str] = &[
    "saves",
    ".cultforge",
    ".cultforge-cache",
    "logs",
    "crash-reports",
    "screenshots",
    "backups",
];

/// Check a manifest-relative path (e.g. `mods/foo.jar`, `kubejs/startup.js`, `options.txt`) and
/// return its normalized parts. Any folder inside the build is allowed except the protected ones:
/// packs ship `kubejs/`, `defaultconfigs/` and root files too, and v2 rejected those, which failed
/// the whole install. Traversal, absolute paths and drive prefixes are refused.
pub fn manifest_parts(relative: &str) -> Result<Vec<String>, String> {
    let trimmed = relative.trim().replace('\\', "/");
    let trimmed = trimmed.trim_start_matches('/');
    if trimmed.is_empty() {
        return Err("Empty manifest path".into());
    }
    let path = Path::new(trimmed);
    if path.is_absolute() {
        return Err("Absolute manifest paths are not allowed".into());
    }
    let mut parts = Vec::new();
    for component in path.components() {
        match component {
            Component::Normal(os) => {
                let text = os.to_string_lossy();
                if text == ".." || text.contains("..") || text.contains(':') {
                    return Err("Path traversal is not allowed".into());
                }
                parts.push(text.to_string());
            }
            Component::CurDir => {}
            _ => return Err("Invalid manifest path components".into()),
        }
    }
    if parts.is_empty() {
        return Err("Empty manifest path".into());
    }
    let top = parts[0].to_ascii_lowercase();
    if PROTECTED_TOP_DIRS.contains(&top.as_str()) {
        return Err(format!("Guild builds can't write into {top}/"));
    }
    Ok(parts)
}

/// Resolve a manifest-relative path under the instance root (e.g. `mods/foo.jar`).
pub fn resolve_manifest_path(build_location: &str, relative: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(build_location);
    if root.as_os_str().is_empty() {
        return Err("Build location is empty".into());
    }
    let mut dest = root;
    for part in manifest_parts(relative)? {
        dest = dest.join(part);
    }
    Ok(dest)
}

pub async fn install_cached_file(
    cached: &Path,
    build_location: &str,
    dest_kind: &str,
    filename: &str,
) -> Result<PathBuf, String> {
    let dest = install_path(build_location, dest_kind, filename)?;
    place_file(cached, &dest).await
}

pub async fn install_cached_at_relative(
    cached: &Path,
    build_location: &str,
    relative: &str,
) -> Result<PathBuf, String> {
    let dest = resolve_manifest_path(build_location, relative)?;
    place_file(cached, &dest).await
}

fn is_immutable_archive(path: &Path) -> bool {
    path.extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .is_some_and(|e| e == "jar" || e == "zip")
}

async fn place_file(cached: &Path, dest: &Path) -> Result<PathBuf, String> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create install directory: {e}"))?;
    }
    if dest.exists() {
        tokio::fs::remove_file(dest)
            .await
            .map_err(|e| format!("Failed to replace existing file: {e}"))?;
    }
    // Hard links share bytes with the cache: fine for archives the game never edits, but a
    // config file edited in game would corrupt the cached copy too. Copy everything else.
    if is_immutable_archive(dest) && tokio::fs::hard_link(cached, dest).await.is_ok() {
        return Ok(dest.to_path_buf());
    }
    tokio::fs::copy(cached, dest)
        .await
        .map_err(|e| format!("Failed to copy into build: {e}"))?;
    Ok(dest.to_path_buf())
}

#[cfg(test)]
mod datapack_tests {
    use super::*;

    #[test]
    fn data_packs_never_land_in_mods() {
        assert_eq!(datapack_route("mods/Terralith_1.20_v2.5.4.zip.jar").as_deref(), Some("datapacks/Terralith_1.20_v2.5.4.zip"));
        assert_eq!(datapack_route("mods\\pack.ZIP").as_deref(), Some("datapacks/pack.ZIP"));
        assert_eq!(datapack_route("mods/Terralith-1.20.1-2.5.4.jar"), None, "the real mod jar stays");
        assert_eq!(datapack_route("datapacks/pack.zip"), None);
        assert_eq!(datapack_route("resourcepacks/pack.zip"), None);
        assert_eq!(datapack_route("mods/sub/pack.zip"), None);
        let p = install_path("C:/b", "mods", "Terralith_1.20_v2.5.4.zip.jar").unwrap();
        assert!(p.ends_with("datapacks/Terralith_1.20_v2.5.4.zip"), "{p:?}");
        assert!(install_path("C:/b", "mods", "sodium.jar").unwrap().ends_with("mods/sodium.jar"));
    }
}
