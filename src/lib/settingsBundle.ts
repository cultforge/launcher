import { native } from "@/backend/tauri";
import { platformName } from "@/lib/platform";
import type { SkinSpec } from "@/lib/skin";
import { useApp } from "@/stores/app";
import { exportBuildSettings, importBuildSettings } from "@/stores/gameSettings";
import { useProfile } from "@/stores/profile";
import { useUi, type Prefs } from "@/stores/ui";

/**
 * One settings bundle for backups: launcher preferences, your space, small
 * local lists, and anything a module registers (game settings per build,
 * launch arguments, mod configs...). Restoring writes each part back.
 */
export interface SettingsBundle {
  app: "cultforge-gen3";
  kind: "settings";
  version: 1;
  createdAt: number;
  device: string;
  parts: Record<string, unknown>;
}

export interface BundlePart {
  id: string;
  label: string;
  export: () => Promise<unknown> | unknown;
  import: (data: unknown) => Promise<void> | void;
}

const parts = new Map<string, BundlePart>();

/** Let a module (e.g. game settings) take part in backups. */
export function registerBundlePart(p: BundlePart) {
  parts.set(p.id, p);
}

const LOCAL_KEYS = ["cf-gen3-recent-addresses", "cf-gen3-recent-emoji", "cf-gen3-guild-read", "cf-gen3-tray-open"];

registerBundlePart({
  id: "prefs",
  label: "Launcher preferences",
  export: () => {
    // The GIF key is a credential of sorts: keep it out of synced folders.
    const { tenorKey: _drop, ...rest } = useUi.getState().prefs;
    void _drop;
    return rest;
  },
  import: (d) => {
    const cur = useUi.getState().prefs;
    const next = { ...cur, ...(d as Partial<Prefs>), tenorKey: cur.tenorKey };
    useUi.setState({ prefs: next });
  },
});

registerBundlePart({
  id: "space",
  label: "Your space",
  export: () => {
    const { showcase, bio, room, skin } = useProfile.getState();
    return { showcase, bio, room, skin };
  },
  import: (d) => {
    const o = d as { showcase?: string[]; bio?: string; room?: "forge" | "night" | "sakura" | "deep"; skin?: SkinSpec };
    useProfile.setState({ showcase: o.showcase ?? [], bio: o.bio ?? "", room: o.room ?? "forge", ...(o.skin ? { skin: o.skin } : {}) });
  },
});

registerBundlePart({
  id: "local",
  label: "Recent addresses, emoji and read markers",
  export: () => Object.fromEntries(LOCAL_KEYS.map((k) => [k, localStorage.getItem(k)]).filter(([, v]) => v != null)),
  import: (d) => {
    for (const [k, v] of Object.entries(d as Record<string, string>)) if (LOCAL_KEYS.includes(k) && typeof v === "string") localStorage.setItem(k, v);
  },
});

export function bundleParts(): BundlePart[] {
  return [...parts.values()];
}

export async function makeBundle(): Promise<SettingsBundle> {
  const out: Record<string, unknown> = {};
  for (const p of parts.values()) {
    try {
      out[p.id] = await p.export();
    } catch (e) {
      console.warn(`[backup] ${p.id} export failed`, e);
    }
  }
  return { app: "cultforge-gen3", kind: "settings", version: 1, createdAt: Date.now(), device: `${platformName}${native ? "" : " (preview)"}`, parts: out };
}

export function parseBundle(text: string): SettingsBundle {
  const o = JSON.parse(text) as Partial<SettingsBundle>;
  if (o.app !== "cultforge-gen3" || o.kind !== "settings" || typeof o.parts !== "object" || !o.parts) throw new Error("This isn't a CultForge settings backup.");
  return o as SettingsBundle;
}

/** Restore the chosen parts (all by default). Returns the labels restored. */
export async function restoreBundle(b: SettingsBundle, only?: string[]): Promise<string[]> {
  const done: string[] = [];
  for (const p of parts.values()) {
    if (!(p.id in b.parts) || (only && !only.includes(p.id))) continue;
    await p.import(b.parts[p.id]);
    done.push(p.label);
  }
  return done;
}

export function bundleName(at = Date.now()): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `cultforge-settings-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
}

registerBundlePart({
  id: "builds",
  label: "Game settings, launch arguments and mod configs for each build",
  export: async () => {
    const out: Record<string, unknown> = {};
    for (const b of useApp.getState().builds) {
      try {
        out[b.id] = { name: b.name, settings: await exportBuildSettings(b.id) };
      } catch (e) {
        console.warn(`[backup] build ${b.id} skipped`, e);
      }
    }
    return out;
  },
  import: async (d) => {
    const builds = useApp.getState().builds;
    for (const [id, v] of Object.entries(d as Record<string, { name: string; settings: Parameters<typeof importBuildSettings>[1] }>)) {
      // Same build id, or a build with the same name (e.g. restored on another PC).
      const target = builds.find((b) => b.id === id) ?? builds.find((b) => b.name === v.name);
      if (target) await importBuildSettings(target.id, v.settings);
    }
  },
});
