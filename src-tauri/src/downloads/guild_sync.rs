//! Guild manifest reconcile: plan, verify what's on disk, fetch what's missing or wrong, prune
//! extras, then check the result.
//!
//! The contract: every in-scope manifest file ends up either installed and hash-verified, or listed
//! in the job's report (`take_report`) with the reason it isn't. v2 could skip files silently:
//! entries it couldn't use were dropped, files listed twice raced on one cache `.part`, a case
//! difference between the manifest and the disk made the final prune delete a file it had just
//! verified, and the first failed download aborted the rest. A retry here scans again and fetches
//! only what is still missing or wrong.

use super::fetch;
use super::install::{self, manifest_parts, resolve_manifest_path, MANAGED_TOP_DIRS};
use super::plan::{
    DownloadProgressEvent, FileIssue, GuildManifestSyncFile, GuildManifestSyncPlan,
    GuildSyncCheckResult, GuildSyncReport, ProgressThrottle,
};
use super::verify;
use futures_util::stream::{self, StreamExt};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

const SCAN_CONCURRENCY: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedInstanceMeta {
    pub instance_id: String,
    pub path: String,
    pub guild_id: String,
    pub release_id: String,
    pub build_key: String,
    pub name: String,
    pub mc: String,
    pub loader: String,
    pub java: String,
    pub version: String,
    pub image: Option<String>,
    pub created: String,
    pub manifest_generated_at: Option<String>,
    pub sync_status: String,
}

/// Finished jobs' reports, collected by the frontend once the job's terminal event arrives.
static REPORTS: Lazy<Mutex<HashMap<String, GuildSyncReport>>> = Lazy::new(|| Mutex::new(HashMap::new()));

pub fn take_report(job_id: &str) -> Option<GuildSyncReport> {
    REPORTS.lock().ok().and_then(|mut r| r.remove(job_id))
}

fn store_report(report: GuildSyncReport) {
    if let Ok(mut r) = REPORTS.lock() {
        // Reports nobody collected (window reloaded mid-job) shouldn't pile up.
        if r.len() > 32 {
            r.clear();
        }
        r.insert(report.job_id.clone(), report);
    }
}

fn cultforge_dir(root: &Path) -> PathBuf {
    root.join(".cultforge")
}

fn managed_meta_path(root: &Path) -> PathBuf {
    cultforge_dir(root).join("managed.json")
}

fn cached_manifest_path(root: &Path) -> PathBuf {
    cultforge_dir(root).join("manifest.json")
}

fn normalize_rel(path: &str) -> String {
    path.trim().replace('\\', "/").trim_start_matches('/').to_string()
}

/// Files players change themselves: mod settings, shader settings and Minecraft's own options.
/// They are never pruned or "repaired"; a guild's version is applied once per change (`settings_state`).
fn is_settings(key: &str) -> bool {
    key.starts_with("config/") || (key.starts_with("shaderpacks/") && key.ends_with(".txt")) || is_game_options(key)
}

fn is_game_options(key: &str) -> bool {
    matches!(key, "options.txt" | "optionsof.txt" | "optionsshaders.txt")
}

/// Which guild version (hash) of each settings file was applied here.
fn applied_path(root: &Path) -> PathBuf {
    cultforge_dir(root).join("settings.json")
}

fn read_applied(root: &Path) -> HashMap<String, String> {
    std::fs::read_to_string(applied_path(root)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// A settings file is fine when it exists and this guild version was applied before, whatever the
/// player changed since. Minecraft's own options only need to exist: they hold the key binds.
fn settings_state(dest: &Path, key: &str, sha: &str, applied: &HashMap<String, String>) -> DiskState {
    if !dest.is_file() {
        DiskState::Missing
    } else if is_game_options(key) || applied.get(key).is_some_and(|s| s == sha) {
        DiskState::Ok
    } else {
        DiskState::Different
    }
}

/// Keep the player's copy before a guild version replaces it.
fn keep_old_settings(root: &Path, rel: &str) -> Result<(), String> {
    let from = root.join(rel);
    if !from.is_file() {
        return Ok(());
    }
    let to = cultforge_dir(root).join("settings-backup").join(rel);
    let copied = to.parent().map_or(Ok(()), std::fs::create_dir_all).and_then(|()| std::fs::copy(&from, &to));
    copied.map(|_| ()).map_err(|e| format!("Couldn't keep a copy of your settings: {e}"))
}

/// Windows and macOS file systems ignore case, so paths are compared case-insensitively.
fn path_key(rel: &str) -> String {
    normalize_rel(rel).to_lowercase()
}

/// Everything is a client file unless the manifest says it is for servers only. v2 only accepted
/// "", "client" and "both", so entries marked e.g. "required" or "client_and_server" vanished.
pub fn is_client_file(env: &str) -> bool {
    let e = env.trim().to_ascii_lowercase().replace(['-', ' '], "_");
    !matches!(e.as_str(), "server" | "server_only" | "serveronly" | "dedicated_server" | "unsupported")
}

/// Level-1 play sync: mods, resource packs, and datapacks are required for play.
fn is_level1_path(rel: &str) -> bool {
    let norm = normalize_rel(rel).to_ascii_lowercase();
    norm.starts_with("mods/") || norm.starts_with("resourcepacks/") || norm.starts_with("datapacks/")
}

fn is_play_mode(mode: &str) -> bool {
    mode.trim().eq_ignore_ascii_case("play")
}

fn path_excluded(rel: &str, excludes: &[String]) -> bool {
    let norm = normalize_rel(rel).to_ascii_lowercase();
    if norm.starts_with("saves/") || norm == "saves" {
        return true;
    }
    if norm.starts_with(".cultforge/") || norm == ".cultforge" {
        return true;
    }
    for pattern in excludes {
        let pat = normalize_rel(pattern).to_ascii_lowercase();
        if pat.is_empty() {
            continue;
        }
        if pat.ends_with("/**") {
            let prefix = pat.trim_end_matches("/**");
            if norm == prefix || norm.starts_with(&format!("{prefix}/")) {
                return true;
            }
        } else if pat.ends_with("/*") {
            let prefix = pat.trim_end_matches("/*");
            if norm.starts_with(&format!("{prefix}/")) {
                let rest = &norm[prefix.len() + 1..];
                if !rest.contains('/') {
                    return true;
                }
            }
        } else if norm == pat || norm.starts_with(&format!("{pat}/")) {
            return true;
        }
    }
    false
}

fn is_sha512_hex(s: &str) -> bool {
    s.len() == 128 && s.chars().all(|c| c.is_ascii_hexdigit())
}

fn is_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit())
}

/// The digest to verify a file against: SHA-512 when the manifest has one, else SHA-256.
fn digest_of(f: &GuildManifestSyncFile) -> Option<String> {
    let sha512 = verify::normalize_sha512(&f.sha512);
    if is_sha512_hex(&sha512) {
        return Some(sha512);
    }
    let sha256 = f.sha256.trim().trim_start_matches("sha256:").to_ascii_lowercase();
    is_sha256_hex(&sha256).then_some(sha256)
}

fn display_name(file: &GuildManifestSyncFile, rel: &str) -> String {
    let n = file.name.trim();
    if !n.is_empty() {
        return n.to_string();
    }
    rel.rsplit('/').next().unwrap_or(rel).to_string()
}

fn issue(path: &str, name: &str, reason: impl Into<String>) -> FileIssue {
    FileIssue {
        path: path.to_string(),
        name: name.to_string(),
        reason: reason.into(),
    }
}

/* -------------------------------------------------------------- planning */

#[derive(Debug, Clone)]
pub struct PlannedFile {
    pub rel: String,
    pub key: String,
    pub sha512: String,
    pub file: GuildManifestSyncFile,
}

#[derive(Debug, Default)]
pub struct ManifestPlan {
    /// Files to have on disk, one per path.
    pub files: Vec<PlannedFile>,
    /// Entries that can't be installed as listed. Never silently dropped.
    pub rejected: Vec<FileIssue>,
    /// Lowercased paths the manifest owns (pruning keeps these, even rejected ones).
    pub expected: HashSet<String>,
}

/// Decide what the manifest asks for on this PC. Server-only, excluded and (in play mode)
/// non-play files are out of scope; everything else is planned or rejected with a reason.
pub fn plan_manifest(files: &[GuildManifestSyncFile], excludes: &[String], sync_mode: &str) -> ManifestPlan {
    let play = is_play_mode(sync_mode);
    let mut out = ManifestPlan::default();
    let mut seen: HashMap<String, String> = HashMap::new();
    for f in files {
        if !is_client_file(&f.environment) {
            continue;
        }
        let mut rel = normalize_rel(&f.path);
        let name = display_name(f, &rel);
        // A data pack the server filed under mods/ (Terralith's .zip.jar): install it as a data pack.
        // The old mods/ copy is no longer expected, so pruning removes it.
        if let Some(routed) = install::datapack_route(&rel) {
            log::warn!("{rel} is a data pack, not a mod: installing it as {routed}");
            rel = routed;
        }
        if rel.is_empty() {
            out.rejected.push(issue(&f.path, &name, "The manifest entry has no path"));
            continue;
        }
        if path_excluded(&rel, excludes) || (play && !is_level1_path(&rel)) {
            continue;
        }
        if let Err(e) = manifest_parts(&rel) {
            out.rejected.push(issue(&rel, &name, e));
            continue;
        }
        let key = path_key(&rel);
        out.expected.insert(key.clone());
        if key.starts_with("_pack/") {
            out.rejected.push(issue(&rel, &name, "This build is published as one packed archive, which this launcher can't unpack yet. Ask the guild to publish it as a mod list."));
            continue;
        }
        let Some(sha) = digest_of(f) else {
            out.rejected.push(issue(&rel, &name, "The guild's file list has no SHA-512 or SHA-256 hash for it, so it can't be verified. Ask the guild to refresh the build's file list."));
            continue;
        };
        if f.url.trim().is_empty() {
            out.rejected.push(issue(&rel, &name, "The manifest has no download link for it"));
            continue;
        }
        if let Err(e) = fetch::assert_allowed_url(f.url.trim()) {
            out.rejected.push(issue(&rel, &name, e));
            continue;
        }
        match seen.get(&key) {
            Some(prev) if *prev == sha => continue, // listed twice, same file
            Some(_) => {
                out.rejected.push(issue(&rel, &name, "Listed twice in the manifest with different contents"));
                continue;
            }
            None => {}
        }
        seen.insert(key.clone(), sha.clone());
        out.files.push(PlannedFile {
            rel,
            key,
            sha512: sha,
            file: f.clone(),
        });
    }
    out
}

/// Files that share one download (same bytes, same file name), keyed for the cache.
pub fn group_downloads(files: Vec<PlannedFile>) -> Vec<Vec<PlannedFile>> {
    let mut order: Vec<String> = Vec::new();
    let mut groups: HashMap<String, Vec<PlannedFile>> = HashMap::new();
    for f in files {
        let fname = f.rel.rsplit('/').next().unwrap_or(&f.rel).to_lowercase();
        let k = format!("{}/{}", f.sha512, fname);
        if !groups.contains_key(&k) {
            order.push(k.clone());
        }
        groups.entry(k).or_default().push(f);
    }
    order.into_iter().filter_map(|k| groups.remove(&k)).collect()
}

/// Files under managed folders that the manifest doesn't own (case-insensitive).
pub fn extras_of(on_disk: &[String], expected: &HashSet<String>, excludes: &[String]) -> Vec<String> {
    on_disk
        .iter()
        .filter(|rel| !is_settings(&path_key(rel)) && !path_excluded(rel, excludes) && !expected.contains(&path_key(rel)))
        .cloned()
        .collect()
}

/* ------------------------------------------------------------- disk scans */

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiskState {
    Ok,
    Missing,
    Different,
}

async fn disk_state(path: &Path, expected_sha512: &str, expected_size: u64) -> DiskState {
    if !path.is_file() {
        return DiskState::Missing;
    }
    if expected_size > 0 {
        match tokio::fs::metadata(path).await {
            Ok(m) if m.len() == expected_size => {}
            _ => return DiskState::Different,
        }
    }
    match verify::file_matches_digest(path, expected_sha512).await {
        Ok(true) => DiskState::Ok,
        _ => DiskState::Different,
    }
}

fn walk_files(dir: &Path, root: &Path, out: &mut Vec<String>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk_files(&path, root, out);
        } else if path.is_file() {
            if let Ok(rel) = path.strip_prefix(root) {
                out.push(normalize_rel(&rel.to_string_lossy()));
            }
        }
    }
}

fn list_files_under(root: &Path, tops: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    for top in tops {
        let dir = root.join(top);
        if dir.is_dir() {
            walk_files(&dir, root, &mut out);
        }
    }
    out
}

fn prune_tops(play: bool) -> &'static [&'static str] {
    if play {
        &["mods", "resourcepacks"]
    } else {
        MANAGED_TOP_DIRS
    }
}

pub async fn check_sync(
    build_location: &str,
    files: &[GuildManifestSyncFile],
    excludes: &[String],
    sync_mode: &str,
) -> Result<GuildSyncCheckResult, String> {
    let root = PathBuf::from(build_location.trim());
    if root.as_os_str().is_empty() {
        return Err("Build location is empty".into());
    }
    let plan = plan_manifest(files, excludes, sync_mode);
    let mut missing = Vec::new();
    let mut mismatched = Vec::new();
    let location = root.to_string_lossy().to_string();
    let applied = Arc::new(read_applied(&root));
    let owned: Vec<(String, String, u64)> = plan.files.iter().map(|f| (f.rel.clone(), f.sha512.clone(), f.file.size_bytes)).collect();
    let states: Vec<(String, DiskState)> = stream::iter(owned.into_iter().map(|(rel, sha, size)| {
        let location = location.clone();
        let applied = applied.clone();
        async move {
            let dest = match resolve_manifest_path(&location, &rel) {
                Ok(p) => p,
                Err(_) => return (rel, DiskState::Missing),
            };
            let key = path_key(&rel);
            let state = if is_settings(&key) { settings_state(&dest, &key, &sha, &applied) } else { disk_state(&dest, &sha, size).await };
            (rel, state)
        }
    }))
    .buffer_unordered(SCAN_CONCURRENCY)
    .collect()
    .await;
    for (rel, state) in states {
        match state {
            DiskState::Ok => {}
            DiskState::Missing => missing.push(rel),
            DiskState::Different => mismatched.push(rel),
        }
    }
    let on_disk = list_files_under(&root, prune_tops(is_play_mode(sync_mode)));
    let extras = extras_of(&on_disk, &plan.expected, excludes);
    Ok(GuildSyncCheckResult {
        synced: missing.is_empty() && mismatched.is_empty() && extras.is_empty() && plan.rejected.is_empty(),
        missing,
        mismatched,
        extras,
        rejected: plan.rejected,
    })
}

async fn prune_extras(root: &Path, expected: &HashSet<String>, excludes: &[String], play: bool) -> Result<usize, String> {
    let on_disk = list_files_under(root, prune_tops(play));
    let mut removed = 0usize;
    for rel in extras_of(&on_disk, expected, excludes) {
        let mut path = root.to_path_buf();
        for part in rel.split('/').filter(|p| !p.is_empty()) {
            path = path.join(part);
        }
        if path.is_file() {
            tokio::fs::remove_file(&path)
                .await
                .map_err(|e| format!("Couldn't remove {rel}, which the guild no longer ships: {e}"))?;
            removed += 1;
        }
    }
    Ok(removed)
}

/* ------------------------------------------------------------ managed meta */

pub async fn persist_managed_meta(plan: &GuildManifestSyncPlan, sync_status: &str) -> Result<(), String> {
    write_managed_meta(plan, sync_status).await
}

async fn write_managed_meta(plan: &GuildManifestSyncPlan, sync_status: &str) -> Result<(), String> {
    let root = PathBuf::from(&plan.build_location);
    let dir = cultforge_dir(&root);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("Failed to create .cultforge: {e}"))?;

    let meta = ManagedInstanceMeta {
        instance_id: plan.instance_id.clone(),
        path: plan.build_location.clone(),
        guild_id: plan.guild_id.clone(),
        release_id: plan.release_id.clone(),
        build_key: plan.build_key.clone(),
        name: plan.name.clone(),
        mc: plan.mc.clone(),
        loader: plan.loader.clone(),
        java: plan.java.clone(),
        version: plan.version.clone(),
        image: plan.image.clone(),
        created: chrono_like_now(),
        manifest_generated_at: Some(plan.manifest_generated_at.clone()),
        sync_status: sync_status.to_string(),
    };
    let text = serde_json::to_string_pretty(&meta).map_err(|e| format!("Failed to serialize managed meta: {e}"))?;
    tokio::fs::write(managed_meta_path(&root), text)
        .await
        .map_err(|e| format!("Failed to write managed.json: {e}"))?;

    tokio::fs::write(cached_manifest_path(&root), plan.manifest_json.as_bytes())
        .await
        .map_err(|e| format!("Failed to write manifest.json: {e}"))?;
    Ok(())
}

fn chrono_like_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{secs}")
}

pub fn list_managed_instances() -> Result<Vec<ManagedInstanceMeta>, String> {
    let root = crate::instances::default_instances_root();
    if !root.is_dir() {
        return Ok(vec![]);
    }
    let mut out = Vec::new();
    let entries = std::fs::read_dir(&root).map_err(|e| format!("Failed to read instances: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let meta_path = managed_meta_path(&path);
        if !meta_path.is_file() {
            continue;
        }
        // One damaged managed.json shouldn't hide every other guild build.
        let Ok(text) = std::fs::read_to_string(&meta_path) else {
            continue;
        };
        let Ok(mut meta) = serde_json::from_str::<ManagedInstanceMeta>(&text) else {
            continue;
        };
        meta.path = path.to_string_lossy().to_string();
        if meta.instance_id.trim().is_empty() {
            meta.instance_id = path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        }
        out.push(meta);
    }
    Ok(out)
}

/* --------------------------------------------------------------- the job */

fn emit(app: &AppHandle, event: DownloadProgressEvent) {
    let _ = app.emit("download-progress", event);
}

fn job_event(job_id: &str, name: &str, phase: &str, done: u64, total: u64, error: Option<String>) -> DownloadProgressEvent {
    DownloadProgressEvent {
        job_id: job_id.to_string(),
        item_id: "job".into(),
        name: name.to_string(),
        phase: phase.into(),
        downloaded_bytes: done,
        total_bytes: total,
        error,
    }
}

/// Download one cache entry, verifying its hash (see `fetch::download_verified`).
async fn fetch_verified(
    client: &reqwest::Client,
    file: &PlannedFile,
    cache_root: &str,
    cancel_rx: &watch::Receiver<bool>,
    abort: &AtomicBool,
    on_bytes: impl FnMut(u64),
) -> Result<PathBuf, String> {
    let filename = file.rel.rsplit('/').next().unwrap_or(&file.rel).to_string();
    fetch::download_verified(client, &file.file.url, cache_root, &file.sha512, &filename, file.file.size_bytes, cancel_rx, Some(abort), on_bytes)
        .await
        .map_err(|e| if e.contains("didn't match its hash") { "The downloaded file didn't match the guild's hash".into() } else { e })
}

/// Copy a verified cache file to its place in the build and check the result.
async fn place_verified(cached: &Path, build_location: &str, f: &PlannedFile) -> Result<(), String> {
    if is_settings(&f.key) {
        keep_old_settings(Path::new(build_location.trim()), &f.rel)?;
    }
    let dest = install::install_cached_at_relative(cached, build_location, &f.rel).await?;
    match disk_state(&dest, &f.sha512, f.file.size_bytes).await {
        DiskState::Ok => Ok(()),
        _ => Err("The file in the build doesn't match after copying (disk full or file locked?)".into()),
    }
}

struct Shared {
    app: AppHandle,
    job_id: String,
    fetch_total: u64,
    fetched: AtomicU64,
    gate: ProgressThrottle,
}

impl Shared {
    fn bytes(&self, n: u64, file: &str) {
        let done = self.fetched.fetch_add(n, Ordering::Relaxed) + n;
        if self.gate.allow("downloading", false) {
            emit(&self.app, job_event(&self.job_id, file, "downloading", done.min(self.fetch_total), self.fetch_total, None));
        }
    }
}

pub async fn run_guild_sync_job(
    app: AppHandle,
    plan: GuildManifestSyncPlan,
    cancel_rx: watch::Receiver<bool>,
    set_phase: impl Fn(&str),
) {
    let job_id = plan.job_id.clone();
    let mut report = GuildSyncReport {
        job_id: job_id.clone(),
        ..Default::default()
    };
    let fail = |report: GuildSyncReport, msg: String, done: u64, total: u64| {
        store_report(report);
        emit(&app, job_event(&job_id, &plan.name, "error", done, total, Some(msg)));
        set_phase("error");
    };

    let client = match reqwest::Client::builder()
        .user_agent("CultForge/3 (launcher)")
        .pool_max_idle_per_host(crate::net_limits::parallel())
        .connect_timeout(std::time::Duration::from_secs(20))
        .read_timeout(std::time::Duration::from_secs(60))
        .build()
    {
        Ok(c) => c,
        Err(err) => return fail(report, format!("Failed to create HTTP client: {err}"), 0, 0),
    };

    let play = is_play_mode(&plan.sync_mode);
    let manifest = plan_manifest(&plan.files, &plan.excludes, &plan.sync_mode);
    report.total = manifest.files.len() + manifest.rejected.len();
    report.failed = manifest.rejected.clone();

    // `only_paths` narrows the scan to paths a previous check flagged; everything else in the
    // manifest is still owned (never pruned), just not re-hashed.
    let only: Option<HashSet<String>> = plan
        .only_paths
        .as_ref()
        .map(|paths| paths.iter().map(|p| path_key(p)).filter(|p| !p.is_empty()).collect());
    let (to_scan, skipped): (Vec<PlannedFile>, Vec<PlannedFile>) = manifest
        .files
        .into_iter()
        .partition(|f| only.as_ref().is_none_or(|set| set.contains(&f.key)));
    report.in_place += skipped.len();

    // 1. Verify what's on disk.
    let scan_total: u64 = to_scan.iter().map(|f| f.file.size_bytes).sum::<u64>().max(1);
    emit(&app, job_event(&job_id, &plan.name, "verifying", 0, scan_total, None));
    set_phase("verifying");
    let scan_gate = ProgressThrottle::new(100);
    let mut scanned: u64 = 0;
    let mut to_fetch: Vec<(PlannedFile, DiskState)> = Vec::new();
    {
        let location = plan.build_location.clone();
        let applied = Arc::new(read_applied(Path::new(location.trim())));
        let mut scan = stream::iter(to_scan.into_iter().map(|f| {
            let location = location.clone();
            let applied = applied.clone();
            async move {
                let state = match resolve_manifest_path(&location, &f.rel) {
                    Ok(dest) if is_settings(&f.key) => settings_state(&dest, &f.key, &f.sha512, &applied),
                    Ok(dest) => disk_state(&dest, &f.sha512, f.file.size_bytes).await,
                    Err(_) => DiskState::Missing,
                };
                (f, state)
            }
        }))
        .buffer_unordered(SCAN_CONCURRENCY);
        while let Some((f, state)) = scan.next().await {
            if *cancel_rx.borrow() {
                report.cancelled = true;
                store_report(report);
                emit(&app, job_event(&job_id, &plan.name, "cancelled", scanned, scan_total, None));
                set_phase("cancelled");
                return;
            }
            scanned = scanned.saturating_add(f.file.size_bytes);
            if state == DiskState::Ok {
                report.in_place += 1;
            } else {
                to_fetch.push((f, state));
            }
            if scan_gate.allow("downloading", false) {
                emit(&app, job_event(&job_id, &plan.name, "verifying", scanned.min(scan_total), scan_total, None));
            }
        }
    }

    // 2. Fetch what's missing or wrong: one download per distinct file, installed to every path
    //    that lists it, each copy verified. A failure is recorded and the rest carry on.
    let was_missing: HashSet<String> = to_fetch.iter().filter(|(_, s)| *s == DiskState::Missing).map(|(f, _)| f.key.clone()).collect();
    let fetch_total: u64 = to_fetch.iter().map(|(f, _)| f.file.size_bytes).sum::<u64>().max(1);
    emit(&app, job_event(&job_id, &plan.name, if to_fetch.is_empty() { "installing" } else { "downloading" }, 0, fetch_total, None));
    let mut settings_done: Vec<(String, String)> = Vec::new();
    if !to_fetch.is_empty() {
        set_phase("downloading");
        let shared = Arc::new(Shared {
            app: app.clone(),
            job_id: job_id.clone(),
            fetch_total,
            fetched: AtomicU64::new(0),
            gate: ProgressThrottle::new(120),
        });
        let abort = Arc::new(AtomicBool::new(false));
        let groups = group_downloads(to_fetch.into_iter().map(|(f, _)| f).collect());
        let mut downloads = stream::iter(groups.into_iter().map(|group| {
            let client = client.clone();
            let cancel_rx = cancel_rx.clone();
            let abort = abort.clone();
            let shared = shared.clone();
            let cache_root = plan.cache_root.clone();
            let location = plan.build_location.clone();
            async move {
                let first = &group[0];
                let label = display_name(&first.file, &first.rel);
                let cached = fetch_verified(&client, first, &cache_root, &cancel_rx, &abort, |n| shared.bytes(n, &label)).await;
                let mut results = Vec::with_capacity(group.len());
                match cached {
                    Ok(path) => {
                        for f in &group {
                            results.push((f.clone(), place_verified(&path, &location, f).await));
                        }
                    }
                    Err(e) => {
                        for f in &group {
                            results.push((f.clone(), Err(e.clone())));
                        }
                    }
                }
                results
            }
        }))
        .buffer_unordered(crate::net_limits::parallel());

        while let Some(results) = downloads.next().await {
            for (f, result) in results {
                match result {
                    Ok(()) => {
                        if is_settings(&f.key) {
                            settings_done.push((f.key.clone(), f.sha512.clone()));
                        }
                        if was_missing.contains(&f.key) {
                            report.added += 1;
                        } else {
                            report.repaired += 1;
                        }
                    }
                    Err(e) if e == "cancelled" => report.cancelled = true,
                    Err(e) => report.failed.push(issue(&f.rel, &display_name(&f.file, &f.rel), e)),
                }
            }
            if *cancel_rx.borrow() {
                report.cancelled = true;
            }
            if report.cancelled {
                abort.store(true, Ordering::Relaxed);
                break;
            }
        }
        report.downloaded_bytes = shared.fetched.load(Ordering::Relaxed);
    }
    if !settings_done.is_empty() {
        let root = Path::new(plan.build_location.trim());
        let mut applied = read_applied(root);
        applied.extend(settings_done);
        let saved = serde_json::to_string_pretty(&applied)
            .map_err(|e| e.to_string())
            .and_then(|t| std::fs::create_dir_all(cultforge_dir(root)).and_then(|()| std::fs::write(applied_path(root), t)).map_err(|e| e.to_string()));
        if let Err(e) = saved {
            log::warn!("couldn't record the applied guild settings: {e}");
        }
    }
    if report.cancelled {
        store_report(report);
        emit(&app, job_event(&job_id, &plan.name, "cancelled", 0, fetch_total, None));
        set_phase("cancelled");
        return;
    }

    // 3. Remove what the guild no longer ships (never a file the manifest owns, whatever its case).
    set_phase("installing");
    emit(&app, job_event(&job_id, &plan.name, "installing", fetch_total, fetch_total, None));
    let root = PathBuf::from(&plan.build_location);
    match prune_extras(&root, &manifest.expected, &plan.excludes, play).await {
        Ok(n) => report.removed = n,
        Err(e) => report.failed.push(issue("", "Old files", e)),
    }

    // 4. Record the result. Anything not installed and verified keeps the build in "needs repair".
    let complete = report.failed.is_empty();
    if let Err(err) = write_managed_meta(&plan, if complete { "synced" } else { "partial" }).await {
        return fail(report, err, 0, 0);
    }
    if !complete {
        let n = report.failed.len();
        let first = report.failed[0].clone();
        let msg = if n == 1 {
            format!("{} wasn't installed: {}", first.name, first.reason)
        } else if report.failed.iter().all(|f| f.reason == first.reason) {
            format!("{n} files weren't installed: {}", first.reason)
        } else {
            format!("{n} files weren't installed (first: {}: {})", first.name, first.reason)
        };
        return fail(report, msg, fetch_total, fetch_total);
    }
    store_report(report);
    emit(&app, job_event(&job_id, &plan.name, "done", fetch_total, fetch_total, None));
    set_phase("done");
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHA_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const SHA_B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    fn f(path: &str, sha: &str, env: &str) -> GuildManifestSyncFile {
        GuildManifestSyncFile {
            path: path.into(),
            name: String::new(),
            url: format!("https://cdn.modrinth.com/data/x/{}", path.rsplit('/').next().unwrap()),
            size_bytes: 10,
            sha512: sha.into(),
            environment: env.into(),
            sha256: String::new(),
        }
    }

    #[test]
    fn environment_only_drops_server_files() {
        for env in ["", "client", "both", "BOTH", "required", "optional", "client_and_server", "client-only"] {
            assert!(is_client_file(env), "{env} should install");
        }
        for env in ["server", "server_only", "Server-Only", "dedicated_server"] {
            assert!(!is_client_file(env), "{env} should not install");
        }
    }

    #[test]
    fn every_entry_is_planned_or_rejected() {
        let mut no_url = f("mods/nourl.jar", SHA_A, "both");
        no_url.url = String::new();
        let mut bad_host = f("mods/evil.jar", SHA_A, "both");
        bad_host.url = "https://example.com/evil.jar".into();
        let files = vec![
            f("mods/a.jar", SHA_A, "both"),
            f("mods/b.jar", "", "client"),
            no_url,
            bad_host,
            f("../escape.jar", SHA_A, "both"),
            f("saves/world/level.dat", SHA_A, "both"),
            f("kubejs/startup_scripts/x.js", SHA_B, "client"),
            f("options.txt", SHA_B, "both"),
            f("mods/server.jar", SHA_A, "server"),
        ];
        let plan = plan_manifest(&files, &[], "full");
        let planned: Vec<_> = plan.files.iter().map(|p| p.rel.as_str()).collect();
        assert_eq!(planned, vec!["mods/a.jar", "kubejs/startup_scripts/x.js", "options.txt"]);
        let rejected: Vec<_> = plan.rejected.iter().map(|r| r.path.as_str()).collect();
        assert_eq!(rejected, vec!["mods/b.jar", "mods/nourl.jar", "mods/evil.jar", "../escape.jar"]);
        // saves/ is excluded on purpose, server files are out of scope: neither is an error.
        assert!(!plan.expected.contains("saves/world/level.dat"));
        // Rejected files that exist on disk are still owned, so pruning keeps them.
        assert!(plan.expected.contains("mods/b.jar"));
    }

    #[test]
    fn duplicates_collapse_or_conflict() {
        let files = vec![f("mods/A.jar", SHA_A, "both"), f("mods/a.jar", SHA_A, "both"), f("mods/c.jar", SHA_A, "both"), f("mods/C.JAR", SHA_B, "both")];
        let plan = plan_manifest(&files, &[], "full");
        assert_eq!(plan.files.len(), 2);
        assert_eq!(plan.rejected.len(), 1);
        assert_eq!(plan.rejected[0].path, "mods/C.JAR");
    }

    #[test]
    fn data_packs_listed_as_mods_go_to_datapacks() {
        // The crash: mods/Terralith_1.20_v2.5.4.zip.jar next to the real Terralith mod.
        let files = vec![f("mods/Terralith_1.20_v2.5.4.zip.jar", SHA_A, "both"), f("mods/Terralith-2.5.4.jar", SHA_B, "both"), f("datapacks/extra.zip", SHA_B, "both")];
        let plan = plan_manifest(&files, &[], "play");
        let planned: Vec<_> = plan.files.iter().map(|p| p.rel.as_str()).collect();
        assert_eq!(planned, vec!["datapacks/Terralith_1.20_v2.5.4.zip", "mods/Terralith-2.5.4.jar", "datapacks/extra.zip"]);
        assert!(plan.rejected.is_empty());
        // The old misplaced copy isn't owned any more, so a repair prunes it.
        assert!(!plan.expected.contains("mods/terralith_1.20_v2.5.4.zip.jar"));
        assert!(plan.expected.contains("datapacks/terralith_1.20_v2.5.4.zip"));
        let on_disk = vec!["mods/Terralith_1.20_v2.5.4.zip.jar".to_string()];
        assert_eq!(extras_of(&on_disk, &plan.expected, &[]), on_disk);
    }

    #[test]
    fn hashes_accept_base64_and_prefix() {
        use base64::Engine;
        let bytes = hex::decode(SHA_A).unwrap();
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        let files = vec![f("mods/x.jar", &b64, "both"), f("mods/y.jar", &format!("sha512:{}", SHA_B.to_uppercase()), "both")];
        let plan = plan_manifest(&files, &[], "full");
        assert_eq!(plan.files.len(), 2);
        assert_eq!(plan.files[0].sha512, SHA_A);
        assert_eq!(plan.files[1].sha512, SHA_B);
    }

    #[test]
    fn sha256_is_a_fallback_and_packs_are_flagged() {
        let mut only256 = f("shaderpacks/s.zip", "", "both");
        only256.sha256 = "c".repeat(64);
        let pack = f("_pack/build.zip", SHA_A, "both");
        let plan = plan_manifest(&[only256, pack], &[], "full");
        assert_eq!(plan.files.len(), 1);
        assert_eq!(plan.files[0].sha512, "c".repeat(64));
        assert_eq!(plan.rejected.len(), 1);
        assert!(plan.rejected[0].reason.contains("packed archive"));
        // The API can keep a stale SHA-256 next to a fresh SHA-512: only the SHA-512 counts.
        let mut both = f("mods/a.jar", SHA_A, "both");
        both.sha256 = "d".repeat(64);
        assert_eq!(digest_of(&both).as_deref(), Some(SHA_A));
    }

    #[test]
    fn play_mode_keeps_play_files_only() {
        let files = vec![f("mods/a.jar", SHA_A, "both"), f("config/a.toml", SHA_B, "both")];
        let plan = plan_manifest(&files, &[], "play");
        assert_eq!(plan.files.len(), 1);
        assert!(plan.rejected.is_empty());
    }

    #[test]
    fn same_bytes_download_once() {
        let files = vec![f("mods/a.jar", SHA_A, "both"), f("resourcepacks/a.jar", SHA_A, "both"), f("mods/b.jar", SHA_A, "both")];
        let plan = plan_manifest(&files, &[], "full");
        let groups = group_downloads(plan.files);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].len(), 2);
    }

    #[test]
    fn player_settings_survive_a_sync() {
        let plan = plan_manifest(&[f("config/Create.toml", SHA_A, "both")], &[], "full");
        let on_disk: Vec<String> = ["config/Create.toml", "config/jei/mine.ini", "shaderpacks/Mine.zip.txt", "shaderpacks/old.zip"].map(String::from).to_vec();
        assert_eq!(extras_of(&on_disk, &plan.expected, &[]), vec!["shaderpacks/old.zip".to_string()]);

        let root = std::env::temp_dir().join(format!("cf-settings-{}", std::process::id()));
        std::fs::create_dir_all(root.join("config")).unwrap();
        let file = root.join("config/Create.toml");
        let mut applied = HashMap::new();
        let key = "config/create.toml";
        assert_eq!(settings_state(&file, key, SHA_A, &applied), DiskState::Missing);
        std::fs::write(&file, "mine").unwrap();
        assert_eq!(settings_state(&file, key, SHA_A, &applied), DiskState::Different);
        applied.insert(key.to_string(), SHA_A.to_string());
        assert_eq!(settings_state(&file, key, SHA_A, &applied), DiskState::Ok);
        assert_eq!(settings_state(&file, key, SHA_B, &applied), DiskState::Different);
        assert_eq!(settings_state(&file, "options.txt", SHA_B, &applied), DiskState::Ok);
        keep_old_settings(&root, "config/Create.toml").unwrap();
        assert_eq!(std::fs::read_to_string(root.join(".cultforge/settings-backup/config/Create.toml")).unwrap(), "mine");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn prune_ignores_case_and_excludes() {
        let files = vec![f("mods/Sodium.jar", SHA_A, "both")];
        let plan = plan_manifest(&files, &[], "full");
        let on_disk = vec!["mods/sodium.jar".to_string(), "mods/old.jar".to_string(), "config/keep/me.toml".to_string()];
        let extras = extras_of(&on_disk, &plan.expected, &["config/keep/**".to_string()]);
        assert_eq!(extras, vec!["mods/old.jar".to_string()]);
    }

    #[test]
    fn protected_and_traversal_paths_refused() {
        assert!(manifest_parts("saves/x").is_err());
        assert!(manifest_parts(".cultforge/managed.json").is_err());
        assert!(manifest_parts("mods/../../x.jar").is_err());
        assert!(manifest_parts("C:/Windows/x.dll").is_err());
        assert!(manifest_parts("/mods/a.jar").is_ok());
        assert_eq!(manifest_parts("Mods\\a.jar").unwrap(), vec!["Mods".to_string(), "a.jar".to_string()]);
    }

    #[tokio::test]
    async fn disk_state_detects_missing_changed_and_ok() {
        use sha2::{Digest, Sha512};
        let dir = std::env::temp_dir().join(format!("cf-gsync-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(dir.join("mods")).unwrap();
        let body = b"hello guild";
        let sha = hex::encode(Sha512::digest(body));
        let p = dir.join("mods").join("a.jar");
        assert_eq!(disk_state(&p, &sha, body.len() as u64).await, DiskState::Missing);
        std::fs::write(&p, b"hello guilD").unwrap();
        assert_eq!(disk_state(&p, &sha, body.len() as u64).await, DiskState::Different);
        std::fs::write(&p, body).unwrap();
        assert_eq!(disk_state(&p, &sha, body.len() as u64).await, DiskState::Ok);
        assert_eq!(disk_state(&p, &sha, 999).await, DiskState::Different);

        let files = vec![
            GuildManifestSyncFile { path: "mods/a.jar".into(), name: "A".into(), url: "https://cdn.modrinth.com/a.jar".into(), size_bytes: body.len() as u64, sha512: sha.clone(), environment: "both".into(), sha256: String::new() },
            GuildManifestSyncFile { path: "mods/b.jar".into(), name: "B".into(), url: "https://cdn.modrinth.com/b.jar".into(), size_bytes: 3, sha512: sha.clone(), environment: "both".into(), sha256: String::new() },
        ];
        std::fs::write(dir.join("mods").join("extra.jar"), b"x").unwrap();
        let check = check_sync(&dir.to_string_lossy(), &files, &[], "full").await.unwrap();
        assert!(!check.synced);
        assert_eq!(check.missing, vec!["mods/b.jar".to_string()]);
        assert!(check.mismatched.is_empty());
        assert_eq!(check.extras, vec!["mods/extra.jar".to_string()]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
