/**
 * Per-build game settings: options.txt, shader selection and options, mod
 * configs and the launcher extras that live only in config.json (dedicated
 * GPU, wrapper, CPU pinning, start memory).
 *
 * Desktop: files come from the instance folder via instance_files.rs; writes
 * are debounced per file. Browser preview: a sample set held in memory.
 */
import { create } from "zustand";
import { instanceFiles, type InstanceFileInfo } from "@/backend/instanceFiles";
import { nb } from "@/backend/native";
import { native } from "@/backend/tauri";
import type { Build, Loader } from "@/data/types";
import { parseConfig, upsertFlat } from "@/lib/configFormats";
import { sampleFiles, shaderFileName } from "@/components/build/settings/sample";
import { useApp } from "./app";
import { toast } from "./ui";

export interface FileState {
  text: string;
  /** Contents before CultForge first touched the file (null: unknown). */
  defaultText: string | null;
  exists: boolean;
}

export interface LauncherExtras {
  memoryMinMB: number;
  dedicatedGpu: boolean;
  wrapper: string;
  cpuPin: boolean;
}

export const DEFAULT_EXTRAS: LauncherExtras = { memoryMinMB: 2048, dedicatedGpu: true, wrapper: "", cpuPin: false };

interface BuildSettings {
  list: InstanceFileInfo[] | null;
  listError?: string;
  files: Record<string, FileState>;
  errors: Record<string, string>;
  loading: Record<string, boolean>;
  extras: LauncherExtras | null;
}

interface GameSettingsState {
  byBuild: Record<string, BuildSettings>;
  /** Bumps after every successful save; drives the "Saved" flash. */
  savedRev: number;
}

const EMPTY: BuildSettings = { list: null, files: {}, errors: {}, loading: {}, extras: null };

export const useGameSettings = create<GameSettingsState>()(() => ({ byBuild: {}, savedRev: 0 }));

const get = () => useGameSettings.getState();
const slot = (buildId: string) => get().byBuild[buildId] ?? EMPTY;
function patch(buildId: string, fn: (b: BuildSettings) => Partial<BuildSettings>) {
  useGameSettings.setState((s) => {
    const cur = s.byBuild[buildId] ?? EMPTY;
    return { byBuild: { ...s.byBuild, [buildId]: { ...cur, ...fn(cur) } } };
  });
}
const bumpSaved = () => useGameSettings.setState((s) => ({ savedRev: s.savedRev + 1 }));
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Files the settings centre treats as mod configs. */
export const isModConfig = (path: string) => path.startsWith("config/") || path.startsWith("defaultconfigs/");
const SAFE_PATH = /^(options\.txt|optionsshaders\.txt|optionsof\.txt|shaderpacks\/[^/]+\.txt|(config|defaultconfigs)\/.+\.(toml|json|json5|properties|cfg|txt|ya?ml|ini|snbt))$/i;
export const isSettingsPath = (path: string) => SAFE_PATH.test(path) && !path.split("/").some((p) => p === ".." || p === "." || p === "");

/* ------------------------------------------------------------ browser sample */

function ensureSample(buildId: string) {
  if (native || get().byBuild[buildId]?.list) return;
  const build = useApp.getState().builds.find((b) => b.id === buildId);
  if (!build) return;
  const shaders = useApp.getState().content.filter((c) => c.buildId === buildId && c.kind === "shader");
  const texts = sampleFiles(build, shaders);
  const files: Record<string, FileState> = {};
  for (const [p, text] of Object.entries(texts)) files[p] = { text, defaultText: text, exists: true };
  patch(buildId, () => ({ files, list: listFromFiles(files), extras: { ...DEFAULT_EXTRAS } }));
}

function listFromFiles(files: Record<string, FileState>): InstanceFileInfo[] {
  return Object.entries(files)
    .filter(([, f]) => f.exists)
    .map(([path, f]) => ({ path, sizeBytes: new Blob([f.text]).size, modifiedMs: Date.now(), hasDefault: f.defaultText !== null }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/* ----------------------------------------------------------------- loading */

export async function loadList(buildId: string, force = false) {
  if (!native) return ensureSample(buildId);
  if (slot(buildId).list && !force) return;
  try {
    const list = await instanceFiles.list(buildId);
    patch(buildId, () => ({ list, listError: undefined }));
  } catch (e) {
    patch(buildId, (b) => ({ list: b.list ?? [], listError: errMsg(e) }));
  }
}

const inflight = new Map<string, Promise<FileState | undefined>>();

export function loadFile(buildId: string, path: string, force = false): Promise<FileState | undefined> {
  if (!native) {
    ensureSample(buildId);
    const f = slot(buildId).files[path];
    if (!f) patch(buildId, (b) => ({ files: { ...b.files, [path]: { text: "", defaultText: null, exists: false } } }));
    return Promise.resolve(slot(buildId).files[path]);
  }
  const have = slot(buildId).files[path];
  if (have && !force) return Promise.resolve(have);
  const key = `${buildId}\n${path}`;
  const running = inflight.get(key);
  if (running) return running;
  patch(buildId, (b) => ({ loading: { ...b.loading, [path]: true } }));
  const p = instanceFiles
    .read(buildId, path)
    .then((r) => {
      const f: FileState = { text: r.text, defaultText: r.defaultText, exists: r.exists };
      patch(buildId, (b) => ({
        files: { ...b.files, [path]: f },
        errors: omit(b.errors, path),
        loading: omit(b.loading, path),
        list: b.list?.map((x) => (x.path === path ? { ...x, hasDefault: r.defaultText !== null } : x)) ?? b.list,
      }));
      return f;
    })
    .catch((e) => {
      patch(buildId, (b) => ({ errors: { ...b.errors, [path]: errMsg(e) }, loading: omit(b.loading, path) }));
      return undefined;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

function omit<T>(rec: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _drop, ...rest } = rec;
  void _drop;
  return rest;
}

/** Load many files (for search and export), a few at a time. Skips big ones. */
export async function loadMany(buildId: string, paths: string[], maxBytes = 256 * 1024) {
  const list = slot(buildId).list ?? [];
  const sizes = new Map(list.map((f) => [f.path, f.sizeBytes]));
  const todo = paths.filter((p) => !slot(buildId).files[p] && (sizes.get(p) ?? 0) <= maxBytes);
  for (let i = 0; i < todo.length; i += 6) await Promise.all(todo.slice(i, i + 6).map((p) => loadFile(buildId, p)));
}

/* ----------------------------------------------------------------- writing */

const timers = new Map<string, number>();

async function flush(buildId: string, path: string) {
  timers.delete(`${buildId}\n${path}`);
  const f = slot(buildId).files[path];
  if (!f) return;
  try {
    await instanceFiles.write(buildId, path, f.text);
    if (!f.exists || f.defaultText === null) {
      // The backend snapshots on first write; pick that up.
      const r = await instanceFiles.read(buildId, path).catch(() => null);
      patch(buildId, (b) => ({
        files: { ...b.files, [path]: { ...(b.files[path] ?? f), exists: true, defaultText: r?.defaultText ?? b.files[path]?.defaultText ?? null } },
      }));
      void loadList(buildId, true);
    }
    bumpSaved();
  } catch (e) {
    toast({ title: `Couldn't save ${path.split("/").pop()}`, body: errMsg(e), tone: "bad" });
  }
}

/** Update a file's text now and save it shortly after (immediately with `now`). */
export function writeFile(buildId: string, path: string, text: string, now = false): Promise<void> {
  const prev = slot(buildId).files[path];
  patch(buildId, (b) => ({ files: { ...b.files, [path]: { text, defaultText: prev?.defaultText ?? null, exists: prev?.exists ?? false } } }));
  if (!native) {
    patch(buildId, (b) => ({
      files: { ...b.files, [path]: { ...b.files[path], exists: true, defaultText: prev?.defaultText ?? (prev?.exists ? prev.text : "") } },
    }));
    patch(buildId, (b) => ({ list: listFromFiles(b.files) }));
    if (path === "options.txt") syncSampleOptions(buildId, text);
    bumpSaved();
    return Promise.resolve();
  }
  const key = `${buildId}\n${path}`;
  window.clearTimeout(timers.get(key));
  if (now) return flush(buildId, path);
  timers.set(key, window.setTimeout(() => void flush(buildId, path), 450));
  return Promise.resolve();
}

/** Browser preview: keep build.options (shown elsewhere) in step with options.txt. */
function syncSampleOptions(buildId: string, text: string) {
  const b = useApp.getState().builds.find((x) => x.id === buildId);
  if (!b) return;
  const { entries } = parseConfig("options.txt", text);
  for (const e of entries) if (e.key in b.options && b.options[e.key] !== e.value) useApp.getState().setOption(buildId, e.key, e.value);
}

/** Restore a file to its snapshot (or empty if it never existed). */
export async function resetFile(buildId: string, path: string) {
  const f = slot(buildId).files[path];
  if (!native) {
    await writeFile(buildId, path, f?.defaultText ?? "");
    return;
  }
  const key = `${buildId}\n${path}`;
  window.clearTimeout(timers.get(key));
  timers.delete(key);
  try {
    const text = f?.defaultText === null || f?.defaultText === undefined ? await writeEmpty(buildId, path) : await instanceFiles.reset(buildId, path);
    patch(buildId, (b) => ({ files: { ...b.files, [path]: { text, defaultText: b.files[path]?.defaultText ?? text, exists: true } } }));
    bumpSaved();
  } catch (e) {
    toast({ title: "Couldn't reset that file", body: errMsg(e), tone: "bad" });
  }
}

async function writeEmpty(buildId: string, path: string) {
  await instanceFiles.write(buildId, path, "");
  return "";
}

/* -------------------------------------------------------- launcher extras */

export async function loadExtras(buildId: string) {
  if (slot(buildId).extras) return;
  if (!native) return patch(buildId, () => ({ extras: { ...DEFAULT_EXTRAS } }));
  try {
    const cfg = await nb.readConfig(buildId);
    patch(buildId, () => ({
      extras: { memoryMinMB: Math.round(cfg.memoryMinGb * 1024), dedicatedGpu: cfg.dedicatedGpu, wrapper: cfg.wrapper ?? "", cpuPin: cfg.cpuPin ?? false },
    }));
  } catch {
    patch(buildId, () => ({ extras: { ...DEFAULT_EXTRAS } }));
  }
}

const extraTimers = new Map<string, number>();

export function setExtras(buildId: string, p: Partial<LauncherExtras>) {
  patch(buildId, (b) => ({ extras: { ...(b.extras ?? DEFAULT_EXTRAS), ...p } }));
  if (!native) return bumpSaved();
  window.clearTimeout(extraTimers.get(buildId));
  extraTimers.set(
    buildId,
    window.setTimeout(async () => {
      const x = slot(buildId).extras;
      if (!x) return;
      try {
        const cfg = await nb.readConfig(buildId);
        await nb.writeConfig(buildId, { ...cfg, memoryMinGb: x.memoryMinMB / 1024, dedicatedGpu: x.dedicatedGpu, wrapper: x.wrapper.trim(), cpuPin: x.cpuPin });
        bumpSaved();
      } catch (e) {
        toast({ title: "Couldn't save launcher settings", body: errMsg(e), tone: "bad" });
      }
    }, 500),
  );
}

/* ----------------------------------------------------------------- shaders */

export type ShaderBackend = "iris" | "oculus" | "optifine" | "none";

/** Which shader loader this build uses and where it keeps the active pack. */
export function shaderBackend(loader: Loader, paths: string[], modNames: string[] = []): { kind: ShaderBackend; file: string | null } {
  const has = (p: string) => paths.includes(p);
  const mod = (re: RegExp) => modNames.some((n) => re.test(n));
  if (has("config/oculus.properties") || (loader === "forge" && mod(/oculus/i))) return { kind: "oculus", file: "config/oculus.properties" };
  if (has("config/iris.properties") || mod(/\biris\b/i)) return { kind: "iris", file: "config/iris.properties" };
  if (has("optionsshaders.txt") || mod(/optifine|optifabric/i)) return { kind: "optifine", file: "optionsshaders.txt" };
  if (loader === "fabric" || loader === "quilt" || loader === "neoforge") return { kind: "iris", file: "config/iris.properties" };
  if (loader === "forge") return { kind: "oculus", file: "config/oculus.properties" };
  return { kind: "none", file: null };
}

/** Active pack from the backend file text (null = shaders off). */
export function activeShader(kind: ShaderBackend, text: string, file: string): string | null {
  const entries = parseConfig(file, text).entries;
  const val = (k: string) => entries.find((e) => e.key === k)?.value?.trim() ?? "";
  const pack = val("shaderPack");
  if (kind === "optifine") return !pack || pack === "OFF" || pack === "(internal)" ? null : pack;
  if (kind === "iris" || kind === "oculus") return val("enableShaders") === "false" || !pack ? null : pack;
  return null;
}

export async function setActiveShader(buildId: string, kind: ShaderBackend, file: string, pack: string | null) {
  const cur = (await loadFile(buildId, file))?.text ?? "";
  let text = cur;
  if (kind === "optifine") text = upsertFlat(text, file, "shaderPack", pack ?? "OFF");
  else {
    if (pack) text = upsertFlat(text, file, "shaderPack", pack);
    text = upsertFlat(text, file, "enableShaders", pack ? "true" : "false");
  }
  await writeFile(buildId, file, text, true);
}

/* ---------------------------------------------------------- export / import */

export interface BuildSettingsBundle {
  kind: "cultforge.build-settings";
  version: 1;
  buildId: string;
  mc: string;
  loader: Loader;
  exportedAt: number;
  jvmArgs: string;
  launcher: Pick<Build, "memoryMB" | "java" | "resolution" | "fullscreen" | "afterLaunch"> & Partial<LauncherExtras>;
  shader: { backend: ShaderBackend; pack: string | null } | null;
  /** Settings files relative to the instance (options, shader options, mod configs). */
  files: { path: string; text: string }[];
  /** Files left out because they were too big or over the bundle budget. */
  skipped: string[];
}

const FILE_CAP = 256 * 1024;
const BUNDLE_CAP = 2 * 1024 * 1024;

export async function exportBuildSettings(buildId: string): Promise<BuildSettingsBundle> {
  const build = useApp.getState().builds.find((b) => b.id === buildId);
  if (!build) throw new Error("Build not found");
  await Promise.all([loadList(buildId), loadExtras(buildId)]);
  const list = slot(buildId).list ?? [];
  const skipped: string[] = [];
  const wanted = list.filter((f) => {
    if (f.sizeBytes > FILE_CAP) skipped.push(f.path);
    return f.sizeBytes <= FILE_CAP;
  });
  await loadMany(buildId, wanted.map((f) => f.path), FILE_CAP);
  const files: { path: string; text: string }[] = [];
  let total = 0;
  // options.txt and shader files first so they survive the budget.
  const rank = (p: string) => (p === "options.txt" ? 0 : isModConfig(p) && !/(iris|oculus)\.properties$/.test(p) ? 2 : 1);
  for (const f of [...wanted].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path))) {
    const st = slot(buildId).files[f.path];
    if (!st?.exists) continue;
    const bytes = new Blob([st.text]).size;
    if (total + bytes > BUNDLE_CAP) {
      skipped.push(f.path);
      continue;
    }
    total += bytes;
    files.push({ path: f.path, text: st.text });
  }
  const mods = useApp.getState().content.filter((c) => c.buildId === buildId && c.kind === "mod").map((c) => `${c.name} ${c.fileName ?? ""}`);
  const sb = shaderBackend(build.loader, list.map((f) => f.path), mods);
  const sbText = sb.file ? slot(buildId).files[sb.file]?.text : undefined;
  const x = slot(buildId).extras ?? DEFAULT_EXTRAS;
  return {
    kind: "cultforge.build-settings",
    version: 1,
    buildId,
    mc: build.mc,
    loader: build.loader,
    exportedAt: Date.now(),
    jvmArgs: build.jvmArgs,
    launcher: { memoryMB: build.memoryMB, java: build.java, resolution: build.resolution, fullscreen: build.fullscreen, afterLaunch: build.afterLaunch, ...x },
    shader: sb.file && sbText !== undefined ? { backend: sb.kind, pack: activeShader(sb.kind, sbText, sb.file) } : null,
    files,
    skipped,
  };
}

export async function importBuildSettings(buildId: string, bundle: BuildSettingsBundle): Promise<void> {
  if (!bundle || bundle.kind !== "cultforge.build-settings" || !Array.isArray(bundle.files)) throw new Error("That isn't a CultForge settings export");
  const app = useApp.getState();
  if (!app.builds.some((b) => b.id === buildId)) throw new Error("Build not found");
  const l = bundle.launcher;
  if (l) {
    const p: Partial<Build> = {};
    if (typeof l.memoryMB === "number" && l.memoryMB >= 512) p.memoryMB = l.memoryMB;
    if (typeof l.java === "number") p.java = l.java;
    if (typeof l.resolution === "string" && /^\d+x\d+$/.test(l.resolution)) p.resolution = l.resolution;
    if (typeof l.fullscreen === "boolean") p.fullscreen = l.fullscreen;
    if (l.afterLaunch === "hide" || l.afterLaunch === "minimize" || l.afterLaunch === "keep") p.afterLaunch = l.afterLaunch;
    if (typeof bundle.jvmArgs === "string") p.jvmArgs = bundle.jvmArgs;
    app.patchBuild(buildId, p);
    const x: Partial<LauncherExtras> = {};
    if (typeof l.dedicatedGpu === "boolean") x.dedicatedGpu = l.dedicatedGpu;
    if (typeof l.wrapper === "string") x.wrapper = l.wrapper;
    if (typeof l.cpuPin === "boolean") x.cpuPin = l.cpuPin;
    if (typeof l.memoryMinMB === "number") x.memoryMinMB = l.memoryMinMB;
    if (Object.keys(x).length) {
      await loadExtras(buildId);
      setExtras(buildId, x);
    }
  } else if (typeof bundle.jvmArgs === "string") app.patchBuild(buildId, { jvmArgs: bundle.jvmArgs });

  await loadList(buildId);
  const bad: string[] = [];
  for (const f of bundle.files) {
    if (typeof f?.path !== "string" || typeof f.text !== "string" || !isSettingsPath(f.path) || f.text.length > 1024 * 1024) {
      bad.push(String(f?.path));
      continue;
    }
    await loadFile(buildId, f.path); // takes the defaults snapshot before overwriting
    await writeFile(buildId, f.path, f.text, true);
  }
  await loadList(buildId, true);
  if (bad.length) toast({ title: `Skipped ${bad.length} file${bad.length === 1 ? "" : "s"}`, body: "They aren't settings files CultForge can write.", tone: "warn" });
}

/** For shader option files: `shaderpacks/<pack>.txt`. */
export const shaderOptionsPath = (packFile: string) => `shaderpacks/${packFile}.txt`;
export { shaderFileName };
