/** Rust commands behind launcher options (src-tauri/src/launcher_options.rs, net_limits.rs). */
import { call, on } from "./tauri";

export interface StorageItem {
  id: "instances" | "cache" | "logs" | "natives" | "runtimes" | "backups" | "minecraft";
  path: string;
  bytes: number;
}

export type DataFolder = "data" | "instances" | "runtimes" | "backups" | "minecraft" | "logs";

export const opts = {
  setDownloadLimits: (parallel: number, kbps: number) => call<void>("set_download_limits", { parallel, kbps }),
  setWindowBehaviour: (closeToTray: boolean, confirmQuit: boolean) => call<void>("set_window_behaviour", { closeToTray, confirmQuit }),
  setAutostart: (enabled: boolean) => call<boolean>("set_autostart", { enabled }),
  autostartEnabled: () => call<boolean>("autostart_enabled"),
  launchedAtLogin: () => call<boolean>("launched_at_login"),
  storage: () => call<StorageItem[]>("storage_overview"),
  clean: (kind: "logs" | "cache" | "natives", days?: number) => call<number>("storage_clean", { kind, days }),
  openFolder: (which: DataFolder) => call<void>("open_data_folder", { which }),
  newScreenshots: (buildId: string, sinceMs: number) => call<number>("count_new_screenshots", { buildId, sinceMs }),
  openScreenshots: (buildId: string) => call<void>("open_build_screenshots", { buildId }),
  lastWorld: (buildId: string) => call<string | null>("last_played_world", { buildId }),
  osNotify: (title: string, body: string, tag: string) => call<void>("show_os_notification", { args: { title, body, tag } }),
  checkJava: (path: string) => call<string>("check_java", { path }),
  quitNow: () => call<void>("quit_now"),
  onQuitRequested: (fn: () => void) => on<null>("quit-requested", () => fn()),
};
