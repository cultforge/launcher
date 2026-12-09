/** Non-UI helpers shared by the settings sections (search counts, defaults, naming). */
import { javaForMc } from "@/backend/native";
import type { InstanceFileInfo } from "@/backend/instanceFiles";
import type { Build, ContentItem } from "@/data/types";
import { parseConfig, type ConfigEntry } from "@/lib/configFormats";
import { isModConfig, type FileState } from "@/stores/gameSettings";
import { tokenize } from "./jvm";
import { keybindInfo, keyLabel, MC_OPTION } from "./mcOptions";

export const matches = (q: string, ...parts: (string | undefined | null)[]) => {
  if (!q) return true;
  const n = q.toLowerCase();
  return parts.some((p) => p && p.toLowerCase().includes(n));
};

/** "fanParticleDensity" → "Fan particle density". */
export function humanize(key: string): string {
  const s = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[_\-.]+/g, " ")
    .trim();
  if (!s) return key;
  const lower = s === s.toUpperCase() && s.length > 3 ? s.toLowerCase() : s;
  return lower
    .split(" ")
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : /^[A-Z0-9]{2,}$/.test(w) ? w : w.toLowerCase()))
    .join(" ");
}

/** Number to write back, keeping floats looking like floats (Forge rejects 1 for a double). */
export function fileNumber(n: number, type: "int" | "float", digits = 3): string {
  if (type === "int") return String(Math.round(n));
  const s = String(Number(n.toFixed(digits)));
  return /[.eE]/.test(s) ? s : `${s}.0`;
}

export function entryMatches(e: ConfigEntry, q: string) {
  return matches(q, e.key, humanize(e.key), e.section, e.hint, e.type === "string" ? e.value : undefined);
}

/* ---------------------------------------------------------------- launcher */

export const RESOLUTIONS = ["1280x720", "1600x900", "1920x1080", "2560x1440", "3440x1440"];

export const LAUNCHER_ROWS = [
  { id: "memory", title: "Memory", hint: "RAM for the game (-Xmx)" },
  { id: "xms", title: "Start memory", hint: "Memory reserved at start (-Xms)" },
  { id: "java", title: "Java", hint: "Runtime version" },
  { id: "window", title: "Window size", hint: "Resolution width height" },
  { id: "fullscreen", title: "Fullscreen", hint: "Start in fullscreen" },
  { id: "after", title: "While you play", hint: "Hide tray minimize after launch" },
  { id: "gpu", title: "Use the dedicated GPU", hint: "Graphics card laptops" },
  { id: "wrapper", title: "Wrapper command", hint: "gamemoderun prime-run mangohud" },
  { id: "cpu", title: "Pin to a CPU core", hint: "Experimental priority affinity" },
] as const;

export type LauncherRowId = (typeof LAUNCHER_ROWS)[number]["id"];

export const countLauncher = (q: string) => (q ? LAUNCHER_ROWS.filter((r) => matches(q, r.title, r.hint)).length : 0);

export function recommendedMemory(mods: number): [number, number] {
  return [Math.max(2048, Math.round((3 + mods * 0.1) * 2) * 512), Math.max(4096, Math.round((5 + mods * 0.16) * 2) * 512)];
}

export function launcherDefaults(build: Build, mods: number, afterLaunch: Build["afterLaunch"]) {
  const [lo, hi] = recommendedMemory(mods);
  return {
    memoryMB: Math.max(2048, Math.round((lo + hi) / 2 / 1024) * 1024),
    java: javaForMc(build.mc),
    resolution: "1920x1080",
    fullscreen: false,
    afterLaunch,
  };
}

/* ------------------------------------------------------------------ counts */

export const countArgs = (jvmArgs: string, q: string) =>
  q ? tokenize(jvmArgs).filter((t) => matches(q, t)).length + (matches(q, "jvm arguments flags garbage collector preset") ? 1 : 0) : 0;

export function countMinecraft(text: string | undefined, entries: ConfigEntry[], q: string): number {
  if (!q || text === undefined) return 0;
  let n = 0;
  for (const e of entries) {
    const o = MC_OPTION.get(e.key);
    if (o) n += matches(q, o.label, o.key, o.hint) ? 1 : 0;
    else if (e.key.startsWith("key_")) n += matches(q, keybindInfo(e.key).label, e.key, keyLabel(e.value)) ? 1 : 0;
    else n += matches(q, e.key) ? 1 : 0;
  }
  return n;
}

export const countShaders = (packs: ContentItem[], q: string) =>
  q ? packs.filter((p) => matches(q, p.name, p.fileName)).length + (matches(q, "shaders shader pack") ? 1 : 0) : 0;

/* ------------------------------------------------------------- mod configs */

const SUFFIX = /[-_.](client|common|server|options|config|settings|startup|main|general)$/i;

/** "config/create-client.toml" → "create"; "config/jei/jei-client.ini" → "jei". */
export function modKey(path: string): string {
  const parts = path.split("/");
  if (parts.length > 2) return parts[1].toLowerCase();
  let stem = parts[parts.length - 1].replace(/\.[^.]+$/, "");
  while (SUFFIX.test(stem)) stem = stem.replace(SUFFIX, "");
  return stem.toLowerCase();
}

export function modLabel(key: string): string {
  if (key.length <= 3) return key.toUpperCase();
  return key
    .split(/[-_ ]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** How many keys/files in loaded mod configs match the search. */
export function countMods(list: InstanceFileInfo[] | null, files: Record<string, FileState> | undefined, q: string): number {
  if (!q || !list) return 0;
  let n = 0;
  for (const f of list) {
    if (!isModConfig(f.path)) continue;
    const st = files?.[f.path];
    const keyHits = st ? parseConfig(f.path, st.text).entries.filter((e) => entryMatches(e, q)).length : 0;
    n += keyHits || (matches(q, f.path, modLabel(modKey(f.path))) ? 1 : 0);
  }
  return n;
}
