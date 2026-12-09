/**
 * Settings files inside a build instance (src-tauri/src/instance_files.rs):
 * options.txt, shader options and mod configs. Paths are relative to the
 * instance with forward slashes. The backend snapshots a file to
 * `{instance}/cultforge/defaults/` the first time it's read; reset restores it.
 */
import { call } from "./tauri";

export interface InstanceFileInfo {
  path: string;
  sizeBytes: number;
  modifiedMs: number | null;
  hasDefault: boolean;
}

export interface InstanceFileText {
  text: string;
  /** The snapshot taken the first time the file was read (null if the file never existed). */
  defaultText: string | null;
  exists: boolean;
}

export const instanceFiles = {
  list: (buildId: string) => call<InstanceFileInfo[]>("list_instance_config_files", { buildId }),
  read: (buildId: string, relPath: string) => call<InstanceFileText>("read_instance_file", { buildId, relPath }),
  write: (buildId: string, relPath: string, text: string) => call<void>("write_instance_file", { buildId, relPath, text }),
  reset: (buildId: string, relPath: string) => call<string>("reset_instance_file", { buildId, relPath }),
};
