pub mod fetch;
pub mod guild_sync;
pub mod install;
pub mod plan;
pub mod verify;

use once_cell::sync::Lazy;
use plan::{
    DownloadJobSnapshot, DownloadProgressEvent, GuildManifestSyncFile, GuildManifestSyncPlan,
    GuildSyncCheckResult, ModrinthInstallPlan,
};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

struct JobHandle {
    cancel_tx: watch::Sender<bool>,
    phase: String,
    item_count: usize,
    /// What the job writes into (guild syncs: the instance), so two jobs can't race on it.
    scope: Option<String>,
}

static JOBS: Lazy<Mutex<HashMap<String, JobHandle>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

fn emit_progress(app: &AppHandle, event: DownloadProgressEvent) {
    let _ = app.emit("download-progress", event);
}

fn set_job_phase(job_id: &str, phase: &str) {
    if let Ok(mut jobs) = JOBS.lock() {
        if let Some(job) = jobs.get_mut(job_id) {
            job.phase = phase.to_string();
        }
    }
}

fn remove_job(job_id: &str) {
    if let Ok(mut jobs) = JOBS.lock() {
        jobs.remove(job_id);
    }
}

async fn run_install_job(app: AppHandle, plan: ModrinthInstallPlan) {
    let job_id = plan.job_id.clone();
    let cancel_rx = {
        let jobs = JOBS.lock().unwrap();
        jobs.get(&job_id)
            .map(|job| job.cancel_tx.subscribe())
            .expect("job missing cancel channel")
    };

    let client = match reqwest::Client::builder()
        .user_agent("CultForge/2.4.0 (launcher)")
        .build()
    {
        Ok(client) => client,
        Err(err) => {
            emit_progress(
                &app,
                DownloadProgressEvent {
                    job_id: job_id.clone(),
                    item_id: "job".into(),
                    name: "Install".into(),
                    phase: "error".into(),
                    downloaded_bytes: 0,
                    total_bytes: 0,
                    error: Some(format!("Failed to create HTTP client: {err}")),
                },
            );
            remove_job(&job_id);
            return;
        }
    };

    // Each file is fetched (with retries) and verified on its own: one failure no longer leaves the
    // rest of the plan (often the dependencies) uninstalled. Failures are reported together.
    let mut failed: Vec<String> = Vec::new();
    for item in &plan.items {
        if *cancel_rx.borrow() {
            emit_progress(&app, item_event(&job_id, item, "cancelled", 0, None));
            set_job_phase(&job_id, "cancelled");
            remove_job(&job_id);
            return;
        }
        emit_progress(&app, item_event(&job_id, item, "downloading", 0, None));
        set_job_phase(&job_id, "downloading");

        let mut done = 0u64;
        let result = fetch::download_verified(
            &client,
            &item.url,
            &plan.cache_root,
            &item.sha512,
            &item.filename,
            item.size_bytes,
            &cancel_rx,
            None,
            |n| {
                done = (done + n).min(item.size_bytes.max(1));
                emit_progress(&app, item_event(&job_id, item, "downloading", done, None));
            },
        )
        .await;
        let result = match result {
            Err(e) if e == "cancelled" => {
                emit_progress(&app, item_event(&job_id, item, "cancelled", 0, None));
                set_job_phase(&job_id, "cancelled");
                remove_job(&job_id);
                return;
            }
            Err(e) => Err(e),
            Ok(cached) => {
                emit_progress(&app, item_event(&job_id, item, "installing", item.size_bytes, None));
                set_job_phase(&job_id, "installing");
                install::install_cached_file(&cached, &plan.build_location, &item.dest_kind, &item.filename).await.map(|_| ())
            }
        };
        match result {
            Ok(()) => emit_progress(&app, item_event(&job_id, item, "done", item.size_bytes, None)),
            Err(e) => failed.push(failure_line(item, &e)),
        }
    }

    let total_bytes: u64 = plan.items.iter().map(|item| item.size_bytes).sum();
    let name = plan.items.first().map(|item| item.name.clone()).unwrap_or_else(|| "Modrinth install".into());
    let (phase, error) = if failed.is_empty() {
        ("done", None)
    } else {
        ("error", Some(failure_summary(&failed, plan.items.len())))
    };
    emit_progress(
        &app,
        DownloadProgressEvent {
            job_id: job_id.clone(),
            item_id: "job".into(),
            name,
            phase: phase.into(),
            downloaded_bytes: total_bytes,
            total_bytes: total_bytes.max(1),
            error,
        },
    );
    set_job_phase(&job_id, phase);
    remove_job(&job_id);
}

fn item_event(job_id: &str, item: &plan::ModrinthInstallItem, phase: &str, done: u64, error: Option<String>) -> DownloadProgressEvent {
    DownloadProgressEvent {
        job_id: job_id.to_string(),
        item_id: item.version_id.clone(),
        name: item.name.clone(),
        phase: phase.into(),
        downloaded_bytes: done,
        total_bytes: item.size_bytes.max(1),
        error,
    }
}

/// "Fabric API (needed by Sodium Extra): <why>".
fn failure_line(item: &plan::ModrinthInstallItem, err: &str) -> String {
    match item.required_by.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(by) => format!("{} (needed by {by}): {err}", item.name),
        None => format!("{}: {err}", item.name),
    }
}

fn failure_summary(failed: &[String], total: usize) -> String {
    let ok = total.saturating_sub(failed.len());
    let head = failed.iter().take(3).cloned().collect::<Vec<_>>().join(" · ");
    let more = if failed.len() > 3 { format!(" · and {} more", failed.len() - 3) } else { String::new() };
    format!("{head}{more}. {ok} of {total} files installed; Retry fetches the rest.")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(name: &str, by: Option<&str>) -> plan::ModrinthInstallItem {
        plan::ModrinthInstallItem {
            project_id: "p".into(),
            version_id: "v".into(),
            name: name.into(),
            filename: "f.jar".into(),
            url: "https://cdn.modrinth.com/f.jar".into(),
            size_bytes: 1,
            sha512: "00".into(),
            dest_kind: "mods".into(),
            required_by: by.map(Into::into),
        }
    }

    #[test]
    fn failures_name_the_mod_that_needed_them() {
        assert_eq!(failure_line(&item("Fabric API", Some("Sodium Extra")), "timed out"), "Fabric API (needed by Sodium Extra): timed out");
        assert_eq!(failure_line(&item("Sodium", Some(" ")), "x"), "Sodium: x");
        let all: Vec<String> = (1..=5).map(|i| format!("m{i}: x")).collect();
        assert_eq!(failure_summary(&all, 7), "m1: x · m2: x · m3: x · and 2 more. 2 of 7 files installed; Retry fetches the rest.");
    }
}

#[tauri::command]
pub async fn start_modrinth_install(
    app: AppHandle,
    plan: ModrinthInstallPlan,
) -> Result<String, String> {
    if plan.items.is_empty() {
        return Err("Install plan has no files".into());
    }
    if plan.build_location.trim().is_empty() {
        return Err("Build location is required".into());
    }
    crate::downloads::fetch::assert_usable_cache_root(&plan.cache_root)?;

    let job_id = if plan.job_id.trim().is_empty() {
        uuid::Uuid::new_v4().to_string()
    } else {
        plan.job_id.clone()
    };

    {
        let mut jobs = JOBS.lock().map_err(|_| "Job registry poisoned".to_string())?;
        if jobs.contains_key(&job_id) {
            return Err(format!("Job {job_id} already running"));
        }
        let (cancel_tx, _) = watch::channel(false);
        jobs.insert(
            job_id.clone(),
            JobHandle {
                cancel_tx,
                phase: "queued".into(),
                item_count: plan.items.len(),
                scope: None,
            },
        );
    }

    let mut plan = plan;
    plan.job_id = job_id.clone();

    emit_progress(
        &app,
        DownloadProgressEvent {
            job_id: job_id.clone(),
            item_id: "job".into(),
            name: plan
                .items
                .first()
                .map(|item| item.name.clone())
                .unwrap_or_else(|| "Modrinth install".into()),
            phase: "queued".into(),
            downloaded_bytes: 0,
            total_bytes: plan.items.iter().map(|item| item.size_bytes).sum(),
            error: None,
        },
    );

    tauri::async_runtime::spawn(run_install_job(app, plan));
    Ok(job_id)
}

#[tauri::command]
pub async fn start_guild_manifest_sync(
    app: AppHandle,
    plan: GuildManifestSyncPlan,
) -> Result<String, String> {
    if plan.build_location.trim().is_empty() {
        return Err("Build location is required".into());
    }
    crate::downloads::fetch::assert_usable_cache_root(&plan.cache_root)?;
    if plan.instance_id.trim().is_empty() {
        return Err("Instance id is required".into());
    }

    // Ensure instance dirs exist for the loader profile.
    let _ = crate::instances::ensure_instance_dir(&plan.instance_id, &plan.loader)?;

    let job_id = if plan.job_id.trim().is_empty() {
        uuid::Uuid::new_v4().to_string()
    } else {
        plan.job_id.clone()
    };

    let item_count = plan
        .files
        .iter()
        .filter(|f| guild_sync::is_client_file(&f.environment))
        .count();

    {
        let mut jobs = JOBS.lock().map_err(|_| "Job registry poisoned".to_string())?;
        if jobs.contains_key(&job_id) {
            return Err(format!("Job {job_id} already running"));
        }
        // Two syncs into one build would race on the same files.
        let scope = format!("guild:{}", plan.instance_id.trim().to_ascii_lowercase());
        if jobs.values().any(|j| j.scope.as_deref() == Some(scope.as_str())) {
            return Err(format!("{} is already being installed or repaired", plan.name));
        }
        let (cancel_tx, _) = watch::channel(false);
        jobs.insert(
            job_id.clone(),
            JobHandle {
                cancel_tx,
                phase: "queued".into(),
                item_count,
                scope: Some(scope),
            },
        );
    }

    let mut plan = plan;
    plan.job_id = job_id.clone();

    emit_progress(
        &app,
        DownloadProgressEvent {
            job_id: job_id.clone(),
            item_id: "job".into(),
            name: plan.name.clone(),
            phase: "queued".into(),
            downloaded_bytes: 0,
            total_bytes: plan.files.iter().map(|f| f.size_bytes).sum(),
            error: None,
        },
    );

    let job_id_for_spawn = job_id.clone();
    tauri::async_runtime::spawn(async move {
        let cancel_rx = {
            let jobs = JOBS.lock().unwrap();
            jobs.get(&job_id_for_spawn)
                .map(|job| job.cancel_tx.subscribe())
                .expect("job missing cancel channel")
        };
        let job_key = job_id_for_spawn.clone();
        guild_sync::run_guild_sync_job(app, plan, cancel_rx, move |phase| {
            set_job_phase(&job_key, phase);
        })
        .await;
        remove_job(&job_id_for_spawn);
    });

    Ok(job_id)
}

#[tauri::command]
pub async fn check_guild_manifest_sync(
    build_location: String,
    files: Vec<GuildManifestSyncFile>,
    excludes: Vec<String>,
    sync_mode: Option<String>,
) -> Result<GuildSyncCheckResult, String> {
    let mode = sync_mode.unwrap_or_else(|| "full".into());
    guild_sync::check_sync(&build_location, &files, &excludes, &mode).await
}

#[tauri::command]
pub async fn mark_guild_instance_synced(plan: GuildManifestSyncPlan) -> Result<(), String> {
    guild_sync::persist_managed_meta(&plan, "synced").await
}

/// What a finished guild sync did (counts, and every file that isn't installed with the reason).
/// Each report can be taken once.
#[tauri::command(async)]
pub fn take_guild_sync_report(job_id: String) -> Option<plan::GuildSyncReport> {
    guild_sync::take_report(&job_id)
}

#[tauri::command(async)]
pub fn list_managed_instances() -> Result<Vec<guild_sync::ManagedInstanceMeta>, String> {
    guild_sync::list_managed_instances()
}

#[tauri::command(async)]
pub fn cancel_download(job_id: String) -> Result<(), String> {
    let jobs = JOBS.lock().map_err(|_| "Job registry poisoned".to_string())?;
    let job = jobs
        .get(&job_id)
        .ok_or_else(|| format!("Unknown job {job_id}"))?;
    let _ = job.cancel_tx.send(true);
    Ok(())
}

#[tauri::command(async)]
pub fn list_download_jobs() -> Result<Vec<DownloadJobSnapshot>, String> {
    let jobs = JOBS.lock().map_err(|_| "Job registry poisoned".to_string())?;
    Ok(jobs
        .iter()
        .map(|(job_id, handle)| DownloadJobSnapshot {
            job_id: job_id.clone(),
            phase: handle.phase.clone(),
            item_count: handle.item_count,
        })
        .collect())
}
