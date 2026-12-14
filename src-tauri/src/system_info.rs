//! Live machine stats for the launcher's System widget and status tray.

use serde::Serialize;
use sysinfo::{Disks, System};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStats {
    pub total_memory_mb: u64,
    pub available_memory_mb: u64,
    pub cpu_threads: u32,
    pub cpu_brand: String,
    /// Free and total space on the disk that holds the CultForge data folder.
    pub disk_free_mb: u64,
    pub disk_total_mb: u64,
    pub disk_mount: String,
    pub os: String,
    pub os_version: String,
    pub arch: String,
}

const MB: u64 = 1024 * 1024;

#[tauri::command(async)]
pub fn system_stats() -> SystemStats {
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_cpu_all();
    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .unwrap_or_default();

    let root = crate::paths::cultforge_data_root();
    let disks = Disks::new_with_refreshed_list();
    // Longest mount point that prefixes the data root wins.
    let disk = disks
        .list()
        .iter()
        .filter(|d| root.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len());
    let (disk_free_mb, disk_total_mb, disk_mount) = disk
        .map(|d| {
            (
                d.available_space() / MB,
                d.total_space() / MB,
                d.mount_point().to_string_lossy().to_string(),
            )
        })
        .unwrap_or((0, 0, String::new()));

    SystemStats {
        total_memory_mb: sys.total_memory() / MB,
        available_memory_mb: sys.available_memory() / MB,
        cpu_threads: std::thread::available_parallelism()
            .map(|n| n.get() as u32)
            .unwrap_or(1),
        cpu_brand,
        disk_free_mb,
        disk_total_mb,
        disk_mount,
        os: System::name().unwrap_or_else(|| std::env::consts::OS.to_string()),
        os_version: System::os_version().unwrap_or_default(),
        arch: std::env::consts::ARCH.to_string(),
    }
}
