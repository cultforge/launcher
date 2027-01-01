use once_cell::sync::Lazy;
use std::fs::OpenOptions;
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use serde::Serialize;
use tauri::{Manager, RunEvent, WindowEvent};

mod content_cache;
mod downloads;
mod cultstore;
mod instances;
mod instance_files;
mod launch;
mod java_runtime;
mod mojang_install;
mod loader_install;
mod minecraft_bootstrap;
mod minecraft_options;
mod scanner;
mod build_meta;
mod backups;
mod display;
mod windows_game;
mod secrets;
mod local_assistant;
mod mping;
mod win_proc;
mod servers_dat;
mod os_toast;
mod cpu_pin;
mod paths;
mod pets;
mod world_piece;
mod system_info;
mod settings_backup;
mod world_host;
mod lan_lobby;
mod cultagent_local;
mod cultagent_relay;
mod launcher_options;
mod net_limits;

static PORT: Lazy<Mutex<u16>> = Lazy::new(|| {
    let listener = TcpListener::bind("127.0.0.1:0").expect("Failed to bind to free port");
    let port = listener.local_addr().unwrap().port();
    drop(listener);
    Mutex::new(port)
});

/// Per-launch secret handoff to client.py; React reads via get_loopback_secret.
static LOOPBACK_SECRET: Lazy<Mutex<String>> = Lazy::new(|| {
    Mutex::new(format!("{}{}", uuid::Uuid::new_v4(), uuid::Uuid::new_v4()))
});

static CLIENT_CHILD: Lazy<Mutex<Option<Child>>> = Lazy::new(|| Mutex::new(None));

/// Runs a blocking command body (disk, processes, zips) on the blocking pool,
/// so it never stalls the window (sync commands run on the main thread) or
/// the async workers that serve downloads and the helper.
pub(crate) async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Background task failed: {e}"))?
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn get_port() -> u16 {
    *PORT.lock().unwrap()
}

#[tauri::command]
fn get_loopback_secret() -> String {
    LOOPBACK_SECRET.lock().unwrap().clone()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SidecarInfo {
    port: u16,
    loopback_secret: String,
}

#[tauri::command]
fn get_sidecar_info() -> SidecarInfo {
    SidecarInfo {
        port: *PORT.lock().unwrap(),
        loopback_secret: LOOPBACK_SECRET.lock().unwrap().clone(),
    }
}

const SIDECAR_EXE_NAME: &str = "client.exe";
/// Legacy freeze name — still accepted if present next to the app.
const SIDECAR_EXE_LEGACY: &str = "cultforge-sidecar.exe";
#[cfg(not(windows))]
const SIDECAR_UNIX_NAME: &str = "client";
const CLIENT_PY_NAME: &str = "client.py";

fn look_for_sidecar_named(name: &str) -> Option<PathBuf> {
    if let Ok(p) = std::env::var("CULTFORGE_CLIENT_PY") {
        let path = PathBuf::from(p);
        if path.is_file() {
            return Some(path);
        }
    }

    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    // Dev builds run Gen3's own helper source (sidecar/client.py) first.
    #[cfg(debug_assertions)]
    if name == CLIENT_PY_NAME {
        let own = manifest.join("..").join("sidecar").join(name);
        if own.is_file() {
            return Some(own);
        }
    }
    let mut extras = vec![
        manifest.join("..").join(name),
        manifest.join("resources").join(name),
    ];
    let check_dist = name == SIDECAR_EXE_NAME
        || name == SIDECAR_EXE_LEGACY
        || name == CLIENT_PY_NAME
        || name == "client";
    if check_dist {
        extras.push(manifest.join("..").join("dist-sidecar").join(name));
    }
    paths::find_companion_named(name, &extras)
}

fn prepare_sidecar_binary(path: &std::path::Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let meta = std::fs::metadata(path)
            .map_err(|e| format!("sidecar metadata {}: {e}", path.display()))?;
        let mut perms = meta.permissions();
        let mode = perms.mode();
        if mode & 0o111 == 0 {
            perms.set_mode(mode | 0o755);
            std::fs::set_permissions(path, perms)
                .map_err(|e| format!("chmod +x {}: {e}", path.display()))?;
        }
        let _ = Command::new("xattr")
            .args(["-d", "com.apple.quarantine"])
            .arg(path)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = path;
    Ok(())
}

/// Prefer frozen sidecar in release. In debug, prefer `client.py` so local
/// Python/SDK edits (e.g. branding uploads) apply without re-freezing.
fn resolve_sidecar() -> Result<(PathBuf, bool), String> {
    #[cfg(all(windows, debug_assertions))]
    {
        if let Some(py) = look_for_sidecar_named(CLIENT_PY_NAME) {
            return Ok((py, false));
        }
    }
    // Prefer platform-native name first on unix so fetch installs win.
    #[cfg(not(windows))]
    {
        if let Some(bin) = look_for_sidecar_named(SIDECAR_UNIX_NAME) {
            return Ok((bin, true));
        }
    }
    if let Some(exe) = look_for_sidecar_named(SIDECAR_EXE_NAME) {
        return Ok((exe, true));
    }
    if let Some(exe) = look_for_sidecar_named(SIDECAR_EXE_LEGACY) {
        return Ok((exe, true));
    }
    #[cfg(not(windows))]
    {
        if let Some(py) = look_for_sidecar_named(CLIENT_PY_NAME) {
            return Ok((py, false));
        }
    }
    #[cfg(windows)]
    {
        Err(format!(
            "{SIDECAR_EXE_NAME} not found next to CultForge / resources. Run `npm run companions:fetch` or `npm run sidecar:freeze`."
        ))
    }
    #[cfg(not(windows))]
    {
        Err(format!(
            "{SIDECAR_UNIX_NAME} / {CLIENT_PY_NAME} not found next to CultForge. Run `npm run companions:fetch` or place client beside the app."
        ))
    }
}

fn find_python() -> Option<&'static str> {
    // Prefer python3 on unix; `py` is the Windows launcher.
    #[cfg(windows)]
    let candidates: &[&str] = &["py", "python", "python3"];
    #[cfg(not(windows))]
    let candidates: &[&str] = &["python3", "python"];
    for candidate in candidates {
        let ok = Command::new(candidate)
            .arg("--version")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        if ok {
            return Some(candidate);
        }
    }
    None
}

fn client_log_path(workdir: &std::path::Path) -> PathBuf {
    workdir.join("client.sidecar.log")
}

fn spawn_client(port: u16) -> Result<(), String> {
    let (sidecar, is_frozen) = resolve_sidecar()?;
    if is_frozen {
        prepare_sidecar_binary(&sidecar)?;
    }
    eprintln!(
        "[cultforge] Resolving sidecar → {} ({})",
        sidecar.display(),
        if is_frozen { "frozen exe" } else { "python script" }
    );

    // Never use .app Contents/Resources as cwd/log dir (read-only under /Applications).
    let workdir = paths::cultforge_data_root();
    paths::ensure_dir(&workdir);

    let log_path = client_log_path(&workdir);
    let log_file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|e| format!("Failed to open sidecar log {}: {e}", log_path.display()))?;
    let log_err = log_file
        .try_clone()
        .map_err(|e| format!("Failed to clone sidecar log handle: {e}"))?;

    let loopback_secret = LOOPBACK_SECRET.lock().unwrap().clone();
    let data_home = workdir.to_string_lossy().to_string();

    let child = if is_frozen {
        eprintln!(
            "[cultforge] Spawning {} on 127.0.0.1:{port} (cwd {}, log {})",
            sidecar.display(),
            workdir.display(),
            log_path.display()
        );
        let mut cmd = Command::new(&sidecar);
        cmd.arg(port.to_string())
            .env("CULTFORGE_LOOPBACK_SECRET", loopback_secret)
            .env("CULTFORGE_HOME", &data_home)
            .current_dir(&workdir)
            .stdout(Stdio::from(log_file))
            .stderr(Stdio::from(log_err));
        win_proc::apply_no_window(&mut cmd);
        cmd.spawn()
            .map_err(|e| format!("Failed to spawn {SIDECAR_EXE_NAME}: {e}"))?
    } else {
        let python =
            find_python().ok_or_else(|| "No Python interpreter found (py/python)".to_string())?;
        eprintln!(
            "[cultforge] Spawning {} {} on 127.0.0.1:{port} (cwd {}, log {})",
            python,
            sidecar.display(),
            workdir.display(),
            log_path.display()
        );
        let mut cmd = Command::new(python);
        cmd.arg(&sidecar)
            .arg(port.to_string())
            .env("CULTFORGE_LOOPBACK_SECRET", loopback_secret)
            .env("CULTFORGE_HOME", &data_home)
            .current_dir(&workdir)
            .stdout(Stdio::from(log_file))
            .stderr(Stdio::from(log_err));
        win_proc::apply_no_window(&mut cmd);
        cmd.spawn()
            .map_err(|e| format!("Failed to spawn client.py: {e}"))?
    };

    *CLIENT_CHILD.lock().unwrap() = Some(child);
    println!(
        "Spawned sidecar on 127.0.0.1:{port} via {}",
        if is_frozen {
            SIDECAR_EXE_NAME
        } else {
            "python"
        }
    );
    Ok(())
}

fn kill_client() {
    if let Some(mut child) = CLIENT_CHILD.lock().unwrap().take() {
        win_proc::kill_tree(&mut child);
    }
    // Nuitka onefile / orphans from previous crashes
    win_proc::kill_image("client.exe");
    win_proc::kill_image("cultforge-sidecar.exe");
    win_proc::kill_image("client");
}

/// Called by the update flow before it installs: the helpers would otherwise
/// keep resources/client.exe, scanner.exe and ctfgbroker.exe locked.
#[tauri::command(async)]
fn stop_helpers() {
    cleanup_helpers();
}

fn cleanup_helpers() {
    kill_client();
    mping::kill_mping_broker();
    scanner::kill_scanner();
    win_proc::kill_image("scanner.exe");
    win_proc::kill_image("ctfgbroker.exe");
}

/// Quit after the player confirmed it (closing while Minecraft runs).
#[tauri::command]
fn quit_now(app: tauri::AppHandle) {
    quit_app(&app);
}

/// Hide UI immediately, tear down helpers off-thread, then exit.
fn quit_app(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        let _ = launch::stop_minecraft();
        world_host::stop_all_hosts();
        lan_lobby::stop_lobby();
        cleanup_helpers();
        // Give taskkill a beat to detach, then exit without blocking the UI.
        std::thread::sleep(std::time::Duration::from_millis(150));
        handle.exit(0);
    });
}

fn start_background_helpers(app: tauri::AppHandle, port: u16) {
    std::thread::spawn(move || {
        windows_game::register_process_as_game();
        if let Err(e) = spawn_client(port) {
            eprintln!("[cultforge] {e}");
        }
        scanner::warm_scanner(&app);
        if let Err(e) = mping::ensure_mping_broker() {
            eprintln!("[cultforge] mping broker: {e}");
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let port = *PORT.lock().unwrap();

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // Registered first so a second launch (e.g. a cultforge:// link) reaches this
        // instance; with the "deep-link" feature it forwards the URL to the plugin below.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            eprintln!("[cultforge] secondary instance argv={argv:?}");
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        // Remote CultAgent panels: each request becomes a relay call (cultagent_relay.rs).
        .register_asynchronous_uri_scheme_protocol(cultagent_relay::SCHEME, |ctx, request, responder| {
            cultagent_relay::handle(ctx.webview_label(), request, responder)
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            get_port,
            get_loopback_secret,
            get_sidecar_info,
            stop_helpers,
            downloads::start_modrinth_install,
            downloads::start_guild_manifest_sync,
            downloads::check_guild_manifest_sync,
            downloads::mark_guild_instance_synced,
            downloads::take_guild_sync_report,
            downloads::list_managed_instances,
            downloads::cancel_download,
            downloads::list_download_jobs,
            scanner::scanner_call,
            scanner::get_minecraft_root,
            scanner::list_local_builds,
            scanner::list_local_content,
            content_cache::content_hash_file,
            content_cache::cache_get_meta,
            content_cache::cache_put_meta,
            content_cache::cache_ensure_image,
            minecraft_options::set_mod_enabled,
            minecraft_options::read_minecraft_options,
            minecraft_options::write_minecraft_options,
            instances::get_instances_root,
            instances::ensure_build_instance,
            instances::open_instance_folder,
            instances::open_instance_subdir,
            instances::pick_content_files,
            instances::import_instance_files,
            instances::import_world,
            instances::import_content_url,
            instances::duplicate_build_instance,
            instances::delete_build,
            cultstore::cultstore_vouchers,
            cultstore::cultstore_voucher_done,
            cultstore::cultstore_deliver,
            instances::export_build_pack,
            instance_files::list_instance_config_files,
            instance_files::read_instance_file,
            instance_files::write_instance_file,
            instance_files::reset_instance_file,
            build_meta::read_build_notes,
            build_meta::write_build_notes,
            build_meta::read_build_config,
            build_meta::write_build_config,
            build_meta::read_build_meta,
            build_meta::add_build_playtime_minutes,
            build_meta::touch_build_last_played,
            backups::list_build_backups,
            backups::create_build_backup,
            backups::restore_build_backup,
            backups::delete_build_backup,
            world_piece::list_page_worlds,
            world_piece::read_world_piece,
            world_piece::pick_structure,
            pets::read_pets,
            pets::pet_skins,
            display::list_display_resolutions,
            launch::resolve_java,
            launch::set_java_gpu_preference,
            java_runtime::ensure_java,
            java_runtime::list_java_runtimes,
            mojang_install::list_mojang_versions,
            mojang_install::install_mojang_version,
            loader_install::list_loader_versions,
            loader_install::install_loader_build,
            launch::launch_minecraft,
            launch::get_launch_status,
            launch::stop_minecraft,
            launch::read_instance_log_tail,
            launch::list_instance_session_logs,
            launch::system_snapshot,
            launch::write_crash_report,
            launch::minimize_to_tray,
            launch::restore_from_tray,
            os_toast::show_os_notification,
            secrets::secret_has,
            secrets::secret_set,
            secrets::secret_clear,
            secrets::secret_status,
            local_assistant::local_assistant_chat,
            mping::get_cultforge_home,
            mping::get_mping_port,
            mping::write_mping_servers,
            mping::read_mping_servers,
            mping::ensure_mping_broker,
            world_host::host_prepare,
            world_host::host_mods,
            world_host::host_start,
            world_host::host_send_command,
            world_host::host_stop,
            world_host::host_status,
            world_host::host_logs,
            world_host::host_free_port,
            world_host::host_lan_addresses,
            lan_lobby::lobby_start,
            lan_lobby::lobby_update,
            lan_lobby::lobby_stop,
            lan_lobby::lobby_peers,
            lan_lobby::lobby_status,
            system_info::system_stats,
            settings_backup::detect_backup_targets,
            settings_backup::write_settings_backup,
            settings_backup::list_settings_backups,
            settings_backup::read_settings_backup,
            settings_backup::delete_settings_backup,
            cultagent_local::cultagent_local_probe,
            cultagent_relay::cultagent_relay_open,
            quit_now,
            net_limits::set_download_limits,
            launcher_options::set_window_behaviour,
            launcher_options::set_autostart,
            launcher_options::autostart_enabled,
            launcher_options::launched_at_login,
            launcher_options::storage_overview,
            launcher_options::storage_clean,
            launcher_options::open_data_folder,
            launcher_options::count_new_screenshots,
            launcher_options::open_build_screenshots,
            launcher_options::last_played_world,
            launcher_options::check_java,
        ])
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            // Keep setup tiny: AUMID + tray only. Heavy helpers start off-thread
            // so the webview paints instead of "(Not Responding)".
            windows_game::set_app_user_model_id();
            if let Err(e) = setup_tray(app.handle()) {
                eprintln!("[cultforge] tray setup failed: {e}");
            }
            start_background_helpers(app.handle().clone(), port);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building CultForge Gen3")
        .run(|app_handle, event| match event {
            // Decorations-false UI calls window.close(); with a tray that would
            // leave the app (and Nuitka client.exe tree) alive forever.
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::CloseRequested { api, .. },
                ..
            } if label == "main" => {
                api.prevent_close();
                match launcher_options::close_action() {
                    launcher_options::CloseAction::Hide => {
                        let _ = launch::minimize_to_tray(app_handle.clone());
                    }
                    launcher_options::CloseAction::Ask => {
                        use tauri::Emitter;
                        let _ = app_handle.emit("quit-requested", ());
                    }
                    launcher_options::CloseAction::Quit => quit_app(&app_handle),
                }
            }
            RunEvent::Exit => {
                // Best-effort if something else triggered exit.
                let _ = launch::stop_minecraft();
                world_host::stop_all_hosts();
                lan_lobby::stop_lobby();
                cleanup_helpers();
            }
            _ => {}
        });
}

fn setup_tray(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let show = MenuItem::with_id(app, "show", "Show CultForge", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;

    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("missing default window icon")?;

    let _tray = TrayIconBuilder::new()
        .icon(icon)
        .menu(&menu)
        .tooltip("CultForge")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                let _ = launch::restore_from_tray(app.clone());
            }
            "quit" => {
                quit_app(&app);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let _ = launch::restore_from_tray(app.clone());
            }
        })
        .build(app)?;

    Ok(())
}
