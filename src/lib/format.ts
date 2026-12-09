import type { ContentKind, Loader, ProjectKind } from "@/data/types";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function ago(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return "Never";
  const d = now - ts;
  if (d < MIN) return "Just now";
  if (d < HOUR) return `${Math.floor(d / MIN)}m ago`;
  if (d < DAY) return `${Math.floor(d / HOUR)}h ago`;
  if (d < 2 * DAY) return "Yesterday";
  if (d < 7 * DAY) return `${Math.floor(d / DAY)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function until(ts: number, now = Date.now()): string {
  const d = ts - now;
  if (d <= 0) return "Live now";
  if (d < HOUR) return `${Math.ceil(d / MIN)}m`;
  if (d < DAY) return `${Math.floor(d / HOUR)}h ${Math.floor((d % HOUR) / MIN)}m`;
  return `${Math.floor(d / DAY)}d ${Math.floor((d % DAY) / HOUR)}h`;
}

export function countdown(ts: number, now = Date.now()) {
  const d = Math.max(0, ts - now);
  return {
    days: Math.floor(d / DAY),
    hours: Math.floor((d % DAY) / HOUR),
    minutes: Math.floor((d % HOUR) / MIN),
    seconds: Math.floor((d % MIN) / 1000),
  };
}

export function hours(min: number): string {
  if (min < 60) return `${Math.round(min)}m`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

export function size(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)} GB`;
  if (mb < 1) return `${Math.max(1, Math.round(mb * 1024))} KB`;
  return `${Math.round(mb)} MB`;
}

export function compact(n: number): string {
  return Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function dayTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

export function timeOfDay(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 5) return "Late night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export const LOADER_LABEL: Record<Loader, string> = {
  vanilla: "Vanilla",
  fabric: "Fabric",
  forge: "Forge",
  neoforge: "NeoForge",
  quilt: "Quilt",
};

export const KIND_LABEL: Record<ProjectKind, string> = {
  mod: "Mods",
  shader: "Shaders",
  resourcepack: "Resource packs",
  datapack: "Datapacks",
  modpack: "Modpacks",
};

export const KIND_SINGULAR: Record<ProjectKind, string> = {
  mod: "mod",
  shader: "shader",
  resourcepack: "resource pack",
  datapack: "datapack",
  modpack: "modpack",
};

export const CONTENT_KINDS: ContentKind[] = ["mod", "resourcepack", "shader", "datapack"];

export function plural(n: number, word: string, many = `${word}s`) {
  return `${n} ${n === 1 ? word : many}`;
}
