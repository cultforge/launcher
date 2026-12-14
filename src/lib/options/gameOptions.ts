/**
 * Game options CultForge writes into a build's options.txt at launch: the
 * curated keys shown in global defaults, profiles and per-build overrides,
 * value validation, and the performance presets. Values are kept in the
 * file's own format ("true", "0.5", "12"), as the build editor does.
 * Pure: imported by node tests (scripts/options.test.mjs).
 */
import { MC_OPTION, type McOption } from "../../components/build/settings/mcOptions.ts";

export type GameValues = Record<string, string>;

const LANGS: [string, string][] = [
  ["en_us", "English (US)"],
  ["en_gb", "English (UK)"],
  ["de_de", "Deutsch"],
  ["fr_fr", "Français"],
  ["es_es", "Español"],
  ["pt_br", "Português (Brasil)"],
  ["it_it", "Italiano"],
  ["nl_nl", "Nederlands"],
  ["pl_pl", "Polski"],
  ["ru_ru", "Русский"],
  ["uk_ua", "Українська"],
  ["tr_tr", "Türkçe"],
  ["sv_se", "Svenska"],
  ["ja_jp", "日本語"],
  ["ko_kr", "한국어"],
  ["zh_cn", "简体中文"],
  ["zh_tw", "繁體中文"],
];

const LANG_OPTION: McOption = {
  key: "lang",
  label: "Language",
  group: "other",
  def: "en_us",
  control: { kind: "choice", options: LANGS.map(([value, label]) => ({ value, label })) },
};

/** The options profiles and defaults can set, in display order. */
export const PROFILE_KEYS = [
  "renderDistance",
  "simulationDistance",
  "fov",
  "maxFps",
  "enableVsync",
  "guiScale",
  "gamma",
  "graphicsMode",
  "particles",
  "renderClouds",
  "entityShadows",
  "entityDistanceScaling",
  "biomeBlendRadius",
  "ao",
  "bobView",
  "mouseSensitivity",
  "rawMouseInput",
  "autoJump",
  "toggleSprint",
  "toggleCrouch",
  "chatVisibility",
  "chatScale",
  "chatOpacity",
  "onlyShowSecureChat",
  "soundCategory_master",
  "soundCategory_music",
  "soundCategory_ambient",
  "soundCategory_hostile",
  "soundCategory_player",
  "narrator",
  "lang",
] as const;

export const gameOption = (key: string): McOption | undefined => (key === "lang" ? LANG_OPTION : MC_OPTION.get(key));

export const PROFILE_OPTIONS: McOption[] = PROFILE_KEYS.map((k) => gameOption(k)).filter((o): o is McOption => !!o);

/** File value → display number for sliders. */
export function toDisplay(o: McOption, file: string): number {
  const c = o.control;
  const n = Number(file);
  if (c.kind !== "slider") return n;
  return c.toDisplay ? c.toDisplay(n) : n;
}

/** Turn a display value back into the file format, keeping floats looking like floats. */
export function toFile(o: McOption, display: number): string {
  const c = o.control;
  if (c.kind !== "slider") return String(display);
  if (c.toFile) return c.toFile(display);
  if (/\./.test(o.def)) {
    const s = String(Number(display.toFixed(3)));
    return /[.eE]/.test(s) ? s : `${s}.0`;
  }
  return String(Math.round(display));
}

/** A valid file value for `key`, clamped into range; null when it can't be used. */
export function cleanValue(key: string, raw: unknown): string | null {
  const o = gameOption(key);
  if (!o || (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean")) return null;
  const v = String(raw).trim().replace(/^"(.*)"$/, "$1");
  const c = o.control;
  if (c.kind === "toggle") return v === "true" || v === "false" ? v : null;
  if (c.kind === "choice") return c.options.some((x) => x.value === v) ? v : null;
  const n = Number(v);
  if (!v || !Number.isFinite(n)) return null;
  const d = toDisplay(o, v);
  const clamped = Math.min(c.max, Math.max(c.min, d));
  return clamped === d ? v : toFile(o, clamped);
}

/** Keep only known keys with valid values. */
export function cleanValues(raw: unknown): GameValues {
  const out: GameValues = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = cleanValue(k, v);
    if (c !== null) out[k] = c;
  }
  return out;
}

/** Human value for previews ("Fancy", "12 chunks", "On"). */
export function describe(key: string, file: string | undefined): string {
  const o = gameOption(key);
  if (file === undefined) return "Game default";
  if (!o) return file;
  const c = o.control;
  if (c.kind === "toggle") return file === "true" ? "On" : "Off";
  if (c.kind === "choice") return c.options.find((x) => x.value === file)?.label ?? file;
  const d = toDisplay(o, file);
  return c.format ? c.format(Math.round(d * 100) / 100) : String(Math.round(d * 100) / 100);
}

/* ------------------------------------------------------------------ presets */

export type PresetId = "potato" | "balanced" | "ultra";

export const PRESETS: { id: PresetId; label: string; hint: string; values: GameValues; jvm: string; memoryMB: number }[] = [
  {
    id: "potato",
    label: "Potato",
    hint: "Old laptops and integrated graphics: short view, no frills.",
    values: {
      renderDistance: "6",
      simulationDistance: "5",
      maxFps: "60",
      enableVsync: "false",
      graphicsMode: "0",
      particles: "2",
      renderClouds: "false",
      entityShadows: "false",
      entityDistanceScaling: "0.5",
      biomeBlendRadius: "0",
      ao: "false",
      bobView: "false",
    },
    jvm: "-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions -XX:G1NewSizePercent=20 -XX:MaxGCPauseMillis=50",
    memoryMB: 3072,
  },
  {
    id: "balanced",
    label: "Balanced",
    hint: "Most PCs: a good view with steady frames.",
    values: {
      renderDistance: "12",
      simulationDistance: "10",
      maxFps: "120",
      enableVsync: "true",
      graphicsMode: "1",
      particles: "1",
      renderClouds: "fast",
      entityShadows: "true",
      entityDistanceScaling: "1.0",
      biomeBlendRadius: "2",
      ao: "true",
      bobView: "true",
    },
    jvm: "-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions -XX:G1NewSizePercent=20",
    memoryMB: 6144,
  },
  {
    id: "ultra",
    label: "Ultra",
    hint: "Gaming PCs: far view, every effect, no frame cap.",
    values: {
      renderDistance: "24",
      simulationDistance: "12",
      maxFps: "260",
      enableVsync: "false",
      graphicsMode: "2",
      particles: "0",
      renderClouds: "true",
      entityShadows: "true",
      entityDistanceScaling: "1.5",
      biomeBlendRadius: "5",
      ao: "true",
      bobView: "true",
    },
    jvm: "-XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M",
    memoryMB: 8192,
  },
];

/** What a preset would change, row by row ("Render distance: 12 chunks → 24 chunks"). */
export function presetDiff(current: GameValues, preset: GameValues): { key: string; label: string; from: string; to: string }[] {
  return Object.entries(preset)
    .filter(([k, v]) => current[k] !== v)
    .map(([k, v]) => ({ key: k, label: gameOption(k)?.label ?? k, from: describe(k, current[k]), to: describe(k, v) }));
}

/** "Lite mode" for busy servers: fewer entities, particles and chunks to draw. */
export const LITE_VALUES: GameValues = {
  particles: "2",
  renderClouds: "false",
  entityShadows: "false",
  entityDistanceScaling: "0.5",
  biomeBlendRadius: "0",
};
export const LITE_RENDER_CAP = 8;

/** Memory presets from the PC's RAM: [label, MB] with the suggested one first. */
export function memoryPresets(totalMB: number): { label: string; mb: number; hint: string }[] {
  const half = Math.floor(totalMB / 2 / 512) * 512;
  const cap = (mb: number) => Math.max(1024, Math.min(mb, half || mb));
  const list = [
    { label: "Light", mb: cap(3072), hint: "Vanilla and small packs" },
    { label: "Recommended", mb: cap(totalMB >= 16384 ? 6144 : totalMB >= 8192 ? 4096 : 3072), hint: "Most modpacks" },
    { label: "Heavy", mb: cap(totalMB >= 32768 ? 12288 : 8192), hint: "Big modpacks, shaders" },
  ];
  return list.filter((p, i) => list.findIndex((q) => q.mb === p.mb) === i);
}
