use futures_util::StreamExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::fs::{self, File};
use tokio::io::AsyncWriteExt;
use url::Url;

const ALLOWED_HOSTS: &[&str] = &[
    "cdn.modrinth.com",
    "cdn.modrinthusercontent.com",
    "launcher-files.modrinth.com",
    "api.cultforge.com",
    "guilds.cultforge.com",
    "auth.cultforge.com",
    "libraries.minecraft.net",
    "piston-meta.mojang.com",
    "piston-data.mojang.com",
    "launcher.mojang.com",
    "maven.minecraftforge.net",
    "maven.neoforged.net",
    "maven.fabricmc.net",
    "meta.fabricmc.net",
    "maven.quiltmc.org",
    "github.com",
    "objects.githubusercontent.com",
    "raw.githubusercontent.com",
    // Mods hosted by CultForge itself (reviewed uploads); every file is still hash-checked.
    "storage-cultforge.github.io",
];

const ALLOWED_HOST_SUFFIXES: &[&str] = &[
    ".modrinth.com",
    ".modrinthusercontent.com",
    ".cultforge.com",
    ".r2.cloudflarestorage.com",
    ".cloudflarestorage.com",
    ".githubusercontent.com",
];

pub fn assert_allowed_url(raw: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw).map_err(|e| format!("Invalid download URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Only https download URLs are allowed".into());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "Download URL missing host".to_string())?;
    let host_l = host.to_ascii_lowercase();
    let allowed = ALLOWED_HOSTS
        .iter()
        .any(|allowed| host_l.eq_ignore_ascii_case(allowed))
        || ALLOWED_HOST_SUFFIXES
            .iter()
            .any(|suffix| host_l.ends_with(suffix));
    if !allowed {
        return Err(format!("Download host not allowlisted: {host}"));
    }
    Ok(parsed)
}

/// Reject empty / Windows-drive cache roots on non-Windows (common macOS failure).
pub fn assert_usable_cache_root(cache_root: &str) -> Result<(), String> {
    let trimmed = cache_root.trim();
    if trimmed.is_empty() {
        return Err("Cache root is required".into());
    }
    #[cfg(not(windows))]
    {
        let bytes = trimmed.as_bytes();
        let looks_like_windows_drive = bytes.len() >= 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && (bytes[2] == b'/' || bytes[2] == b'\\');
        if looks_like_windows_drive {
            return Err(format!(
                "Cache root looks like a Windows path on this OS: {trimmed}. Clear Settings → Downloads folder or set a writable path."
            ));
        }
    }
    let path = Path::new(trimmed);
    if !path.is_absolute() {
        return Err(format!(
            "Cache root must be an absolute path: {trimmed}"
        ));
    }
    Ok(())
}

pub fn cache_paths(cache_root: &str, sha512: &str, filename: &str) -> Result<(PathBuf, PathBuf), String> {
    assert_usable_cache_root(cache_root)?;
    let safe = crate::downloads::install::sanitize_filename(filename)?;
    let key = crate::downloads::verify::normalize_sha512(sha512);
    let dir = Path::new(cache_root).join(if key.is_empty() {
        sha512.to_lowercase()
    } else {
        key
    });
    let final_path = dir.join(&safe);
    let part_path = dir.join(format!("{safe}.part"));
    Ok((final_path, part_path))
}

pub async fn download_to_cache(
    client: &reqwest::Client,
    url: &str,
    cache_root: &str,
    sha512: &str,
    filename: &str,
    expected_size: u64,
    mut on_progress: impl FnMut(u64, u64),
    cancelled: &tokio::sync::watch::Receiver<bool>,
    abort: Option<&AtomicBool>,
) -> Result<PathBuf, String> {
    assert_allowed_url(url)?;
    let (final_path, part_path) = cache_paths(cache_root, sha512, filename)?;

    if final_path.exists() {
        on_progress(expected_size.max(1), expected_size.max(1));
        return Ok(final_path);
    }

    if let Some(parent) = final_path.parent() {
        fs::create_dir_all(parent).await.map_err(|e| {
            format!(
                "Failed to create cache directory {}: {e}",
                parent.display()
            )
        })?;
    }

    if part_path.exists() {
        let _ = fs::remove_file(&part_path).await;
    }

    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download request failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Download HTTP error: {e}"))?;

    let total = response
        .content_length()
        .unwrap_or(expected_size)
        .max(expected_size)
        .max(1);

    let mut file = File::create(&part_path)
        .await
        .map_err(|e| format!("Failed to create temp download file: {e}"))?;

    let mut stream = response.bytes_stream();
    let mut downloaded: u64 = 0;

    while let Some(chunk) = stream.next().await {
        if *cancelled.borrow() || abort.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            let _ = fs::remove_file(&part_path).await;
            return Err("cancelled".into());
        }
        let bytes = chunk.map_err(|e| format!("Download stream error: {e}"))?;
        crate::net_limits::throttle(bytes.len()).await;
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("Failed writing download: {e}"))?;
        downloaded = downloaded.saturating_add(bytes.len() as u64);
        on_progress(downloaded, total);
    }

    file.flush()
        .await
        .map_err(|e| format!("Failed to flush download: {e}"))?;
    drop(file);

    fs::rename(&part_path, &final_path)
        .await
        .map_err(|e| format!("Failed to finalize cached download: {e}"))?;

    Ok(final_path)
}

pub const DOWNLOAD_ATTEMPTS: u32 = 3;

/// How long to wait before retrying a failed download, or `None` when another try can't help
/// (refused URL, 4xx other than a rate limit, last attempt).
pub fn retry_wait(attempt: u32, attempts: u32, err: &str) -> Option<std::time::Duration> {
    use std::time::Duration;
    if attempt + 1 >= attempts {
        return None;
    }
    if err.starts_with("Download host not allowlisted") || err.starts_with("Only https") || err.starts_with("Invalid download URL") || err.starts_with("Cache root") {
        return None;
    }
    if err.contains("(429") {
        return Some(Duration::from_secs(4 * u64::from(attempt + 1)));
    }
    if err.contains("client error") {
        return None;
    }
    Some(Duration::from_millis(700 * u64::from(attempt + 1)))
}

/// Download into the cache and check the hash (SHA-512, or SHA-256 when that's all there is).
/// A bad or stale cached copy is thrown away and fetched again; transient failures and rate
/// limits are retried. `on_bytes` gets byte deltas.
#[allow(clippy::too_many_arguments)]
pub async fn download_verified(
    client: &reqwest::Client,
    url: &str,
    cache_root: &str,
    digest: &str,
    filename: &str,
    expected_size: u64,
    cancel_rx: &tokio::sync::watch::Receiver<bool>,
    abort: Option<&AtomicBool>,
    mut on_bytes: impl FnMut(u64),
) -> Result<PathBuf, String> {
    let mut last = String::from("Download failed");
    for attempt in 0..DOWNLOAD_ATTEMPTS {
        let mut seen = 0u64;
        let got = download_to_cache(
            client,
            url.trim(),
            cache_root,
            digest,
            filename,
            expected_size,
            |d, _| {
                if d > seen {
                    on_bytes(d - seen);
                    seen = d;
                }
            },
            cancel_rx,
            abort,
        )
        .await;
        match got {
            Ok(path) => match crate::downloads::verify::file_matches_digest(&path, digest).await {
                Ok(true) => return Ok(path),
                Ok(false) => {
                    let _ = fs::remove_file(&path).await;
                    last = "The downloaded file didn't match its hash".into();
                }
                Err(e) => {
                    let _ = fs::remove_file(&path).await;
                    last = e;
                }
            },
            Err(e) if e == "cancelled" => return Err(e),
            Err(e) => last = e,
        }
        if *cancel_rx.borrow() || abort.is_some_and(|f| f.load(Ordering::Relaxed)) {
            return Err("cancelled".into());
        }
        match retry_wait(attempt, DOWNLOAD_ATTEMPTS, &last) {
            Some(wait) => tokio::time::sleep(wait).await,
            None => break,
        }
    }
    Err(last)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retries_transient_failures_only() {
        let rate = "Download HTTP error: HTTP status client error (429 Too Many Requests) for url (https://cdn.modrinth.com/x)";
        assert_eq!(retry_wait(0, 3, rate), Some(std::time::Duration::from_secs(4)));
        assert!(retry_wait(0, 3, "Download HTTP error: HTTP status client error (404 Not Found) for url (x)").is_none());
        assert!(retry_wait(0, 3, "Download host not allowlisted: evil.example").is_none());
        assert!(retry_wait(1, 3, "Download stream error: connection reset").is_some());
        assert!(retry_wait(2, 3, "Download stream error: connection reset").is_none(), "last attempt");
        assert!(retry_wait(0, 3, "The downloaded file didn't match its hash").is_some(), "a corrupt copy is fetched again");
    }
}
