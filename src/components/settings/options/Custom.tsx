/**
 * Option rows that need more than a switch: accent, surfaces, background,
 * memory, Java, JVM arguments, wrapper, window size; plus the storage card
 * and the advanced tools (folders, export / import, reset everything).
 */
import { useEffect, useRef, useState } from "react";
import { Coffee, Download, FolderOpen, ImagePlus, RotateCcw, Trash, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip, Row, Segmented, Slider } from "@/components/ui/kit";
import { Select, TextField } from "@/components/build/settings/controls";
import { JVM_PRESETS } from "@/components/build/settings/jvm";
import { RESOLUTIONS } from "@/components/build/settings/logic";
import { confirmAction } from "@/components/adminkit/confirm";
import { opts, type DataFolder, type StorageItem } from "@/backend/options";
import { native } from "@/backend/tauri";
import { cn } from "@/lib/cn";
import { size } from "@/lib/format";
import { desktopOnly } from "@/lib/instanceActions";
import { checkJavaPath, checkJvmArgs, checkWrapper, splitArgs } from "@/lib/options/args";
import { memoryPresets } from "@/lib/options/gameOptions";
import { DEFAULT_PREFS, sanitizePrefs } from "@/lib/options/prefsSchema";
import { testChime } from "@/lib/notify";
import { useApp } from "@/stores/app";
import { installJava } from "@/stores/native";
import { useSystemStats } from "@/stores/system";
import { ACCENTS, toast, useUi } from "@/stores/ui";
import { CUSTOM } from "./PrefRows";

const err = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Accent() {
  const accent = useUi((s) => s.prefs.accent);
  const custom = useUi((s) => s.prefs.accentCustom);
  const set = useUi((s) => s.setPref);
  const swatch = (id: string, name: string, hex: string, onClick: () => void) => {
    const on = accent === id;
    return (
      <button key={id} type="button" onClick={onClick} className="group flex flex-col items-center gap-2" aria-pressed={on}>
        <span
          className={cn("relative grid size-11 place-items-center rounded-2xl transition-transform group-hover:scale-105", on && "ring-2 ring-offset-4 ring-offset-ink-1")}
          style={{ background: `radial-gradient(120% 120% at 30% 20%, ${hex}, color-mix(in oklab, ${hex} 40%, black))`, ...(on ? { ["--tw-ring-color" as string]: hex } : {}) }}
        >
          {on && <span className="size-2 rounded-full bg-black/70" />}
        </span>
        <span className={cn("text-[11.5px]", on ? "font-semibold text-fg" : "text-fg-3")}>{name}</span>
      </button>
    );
  };
  return (
    <div className="border-b border-line py-5">
      <div className="text-[13px] font-medium">Accent colour</div>
      <div className="mt-0.5 text-[12px] text-fg-3">Used for Play, progress and anything you can act on.</div>
      <div className="mt-4 flex flex-wrap items-start gap-3">
        {ACCENTS.map((a) => swatch(a.id, a.name, a.hex, () => set("accent", a.id)))}
        <label className="relative">
          {swatch("custom", "Custom", custom, () => set("accent", "custom"))}
          <input
            type="color"
            value={custom}
            aria-label="Custom accent colour"
            onChange={(e) => {
              set("accentCustom", e.target.value);
              set("accent", "custom");
            }}
            className="absolute inset-0 size-11 cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

function Surface() {
  const surface = useUi((s) => s.prefs.surface);
  const theme = useUi((s) => s.prefs.theme);
  const set = useUi((s) => s.setPref);
  if (theme === "light") return null;
  return (
    <div className="border-b border-line py-5">
      <div className="text-[13px] font-medium">Dark surfaces</div>
      <div className="mt-0.5 text-[12px] text-fg-3">Pure black turns pixels fully off on OLED displays.</div>
      <div className="mt-4 grid max-w-[520px] grid-cols-2 gap-3">
        {(
          [
            ["oled", "Pure black", "#000000", "#0c0c0f"],
            ["dim", "Dim", "#0b0b0e", "#17171c"],
          ] as const
        ).map(([id, label, bg, card]) => (
          <button key={id} type="button" onClick={() => set("surface", id)} className={cn("overflow-hidden rounded-xl border text-left transition-colors", surface === id ? "border-accent" : "border-line-2 hover:border-fg-4")}>
            <div className="h-16 p-3" style={{ background: bg }}>
              <div className="h-3 w-16 rounded" style={{ background: card }} />
              <div className="mt-2 h-5 rounded-lg" style={{ background: card }} />
            </div>
            <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12.5px]">
              {label}
              {surface === id && (
                <Chip tone="accent" className="h-5">
                  On
                </Chip>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Downscale a picked image to at most 1920 px wide, JPEG, so it fits in settings. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1920 / img.naturalWidth, 1200 / img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.82, 0.7, 0.55]) {
      const out = c.toDataURL("image/jpeg", q);
      if (out.length < 1_400_000) return out;
    }
    throw new Error("That picture is too detailed to keep; try a smaller one.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Background() {
  const bg = useUi((s) => s.prefs.background);
  const image = useUi((s) => s.prefs.backgroundImage);
  const set = useUi((s) => s.setPref);
  const input = useRef<HTMLInputElement>(null);
  return (
    <Row title="Background" hint="Behind every page. A picture stays on this PC, downscaled.">
      {bg === "image" && image && <img src={image} alt="" className="h-9 w-16 rounded-md object-cover" />}
      <Segmented
        size="sm"
        value={bg}
        onChange={(v) => (v === "image" && !image ? input.current?.click() : set("background", v))}
        options={[
          { value: "none", label: "None" },
          { value: "aurora", label: "Aurora" },
          { value: "grid", label: "Grid" },
          { value: "image", label: "Picture" },
        ]}
      />
      <Button size="sm" variant="ghost" icon={<ImagePlus className="size-3.5" />} onClick={() => input.current?.click()}>
        Choose
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            set("backgroundImage", await shrink(f));
            set("background", "image");
          } catch (x) {
            toast({ title: "Couldn't use that picture", body: err(x), tone: "bad" });
          }
        }}
      />
    </Row>
  );
}

function Memory() {
  const mem = useUi((s) => s.prefs.defaultMemoryMB);
  const set = useUi((s) => s.setPref);
  const stats = useSystemStats();
  const presets = stats ? memoryPresets(stats.totalMemoryMb) : [];
  const max = Math.max(16384, Math.floor((stats?.totalMemoryMb ?? 16384) / 1024) * 1024);
  return (
    <Row title="Memory for new builds" hint={stats ? `This PC has ${size(stats.totalMemoryMb)}. Leave about half for Windows and the launcher.` : "Each build can change it."}>
      {presets.map((p) => (
        <Button key={p.label} size="xs" variant={mem === p.mb ? "primary" : "ghost"} title={p.hint} onClick={() => set("defaultMemoryMB", p.mb)}>
          {p.label} · {p.mb / 1024} GB
        </Button>
      ))}
      <div className="w-[220px]">
        <div className="mb-1 text-right text-[12px] font-semibold tabular">{mem / 1024} GB</div>
        <Slider value={Math.min(mem, max)} min={1024} max={max} step={512} onChange={(v) => set("defaultMemoryMB", v)} format={(v) => `${v / 1024} GB`} />
      </div>
    </Row>
  );
}

/** A custom Java path as the launcher sees it: the shape check here, then Rust runs `java -version`. */
export function useJavaCheck(path: string): { error: string | null; version: string | null } {
  const shape = checkJavaPath(path);
  const [res, setRes] = useState<{ path: string; error: string | null; version: string | null } | null>(null);
  useEffect(() => {
    if (!native || !path || shape) return;
    let live = true;
    opts.checkJava(path).then(
      (version) => live && setRes({ path, error: null, version }),
      (e) => live && setRes({ path, error: err(e), version: null }),
    );
    return () => {
      live = false;
    };
  }, [path, shape]);
  if (shape) return { error: shape, version: null };
  return res?.path === path ? { error: res.error, version: res.version } : { error: null, version: null };
}

function JavaPath() {
  const path = useUi((s) => s.prefs.javaPath);
  const set = useUi((s) => s.setPref);
  const runtimes = useApp((s) => s.java);
  const { error: bad, version } = useJavaCheck(path);
  const missing = [21, 17, 8].filter((m) => !runtimes.some((j) => j.major === m));
  return (
    <div className="border-b border-line py-4">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-[13px] font-medium">Custom Java</div>
          <div className="mt-0.5 text-[12px] text-fg-3">{bad ? <span className="text-bad">{bad}</span> : path ? `${version ? `${version}. ` : ""}Every build uses this Java unless it sets its own.` : "Empty: CultForge picks the right Java for each build."}</div>
        </div>
        <div className="flex items-center gap-2">
          <TextField value={path} mono placeholder="C:\…\bin\javaw.exe" className="w-[300px]" ariaLabel="Custom Java path" onCommit={(v) => set("javaPath", v.trim())} />
          {path && (
            <Button size="xs" variant="ghost" onClick={() => set("javaPath", "")}>
              Clear
            </Button>
          )}
        </div>
      </div>
      <div className="mt-3 divide-y divide-line rounded-xl border border-line">
        {runtimes.map((j) => (
          <div key={j.path} className="flex items-center gap-3 px-3 py-2 text-[12.5px]">
            <Coffee className="size-4 text-fg-3" />
            <span className="w-16 font-medium">Java {j.major}</span>
            <span className="flex-1 truncate font-mono text-[11px] text-fg-4">{j.path}</span>
            <Chip className="h-5" tone={j.managed ? "ok" : "neutral"}>
              {j.managed ? "Managed" : "System"}
            </Chip>
            <Button size="xs" variant={path === j.path ? "primary" : "ghost"} onClick={() => set("javaPath", path === j.path ? "" : j.path)}>
              {path === j.path ? "In use" : "Use for all"}
            </Button>
          </div>
        ))}
        {!runtimes.length && <div className="px-3 py-3 text-[12.5px] text-fg-3">No Java found yet. CultForge downloads one the first time you play.</div>}
      </div>
      {missing.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {missing.map((m) => (
            <Button key={m} size="xs" variant="secondary" onClick={() => (native ? void installJava(m) : desktopOnly("Installing Java"))}>
              Get Java {m}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function JvmArgs() {
  const args = useUi((s) => s.prefs.defaultJvmArgs);
  const set = useUi((s) => s.setPref);
  const { refused } = checkJvmArgs(splitArgs(args));
  return (
    <div className="border-b border-line py-4">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-[13px] font-medium">JVM arguments for new builds</div>
          <div className="mt-0.5 text-[12px] text-fg-3">{refused.length ? <span className="text-bad">{refused.map((r) => `${r.arg} ${r.reason}`).join("; ")}</span> : "Pick a preset or type your own. Quotes keep spaces inside one argument."}</div>
        </div>
        <Select value={JVM_PRESETS.find((p) => p.args === args)?.id ?? ""} ariaLabel="JVM preset" options={[{ value: "", label: "Custom" }, ...JVM_PRESETS.map((p) => ({ value: p.id, label: p.label }))]} onChange={(id) => { const p = JVM_PRESETS.find((x) => x.id === id); if (p) set("defaultJvmArgs", p.args); }} />
      </div>
      <TextField value={args} mono className="mt-3 w-full" ariaLabel="JVM arguments" validate={(v) => !checkJvmArgs(splitArgs(v)).refused.length} onCommit={(v) => set("defaultJvmArgs", v.trim())} />
    </div>
  );
}

function Wrapper() {
  const w = useUi((s) => s.prefs.wrapper);
  const set = useUi((s) => s.setPref);
  const bad = checkWrapper(splitArgs(w));
  return (
    <Row title="Launch wrapper" hint={bad ? <span className="text-bad">{`${bad.arg} ${bad.reason}`}</span> : "Runs the game through a program, e.g. gamemoderun, prime-run or mangohud. Used when a build has none. Never a shell."}>
      <TextField value={w} mono placeholder="gamemoderun" className="w-[260px]" ariaLabel="Launch wrapper" validate={(v) => !checkWrapper(splitArgs(v))} onCommit={(v) => set("wrapper", v.trim())} />
    </Row>
  );
}

function Resolution() {
  const res = useUi((s) => s.prefs.defaultResolution);
  const set = useUi((s) => s.setPref);
  const screenRes = `${Math.round(window.screen.availWidth * window.devicePixelRatio)}x${Math.round(window.screen.availHeight * window.devicePixelRatio)}`;
  const options = [...new Set([...RESOLUTIONS.slice(0, 3), screenRes, ...(RESOLUTIONS.includes(res) || res === screenRes ? [] : [res])])];
  return (
    <Row title="Window size for new builds" hint={`${screenRes.replace("x", "×")} fills this screen without going fullscreen.`}>
      <Select value={res} ariaLabel="Window size" options={options.map((r) => ({ value: r, label: r === screenRes ? `${r.replace("x", "×")} (this screen)` : r.replace("x", "×") }))} onChange={(v) => set("defaultResolution", v)} />
    </Row>
  );
}

function SoundTest() {
  const on = useUi((s) => s.prefs.sounds);
  if (!on) return null;
  return (
    <Row title="Try the sound" hint="Each press plays the next notification type's chime at this volume.">
      <Button size="sm" variant="secondary" onClick={testChime}>
        Play
      </Button>
    </Row>
  );
}

Object.assign(CUSTOM, { accent: () => <Accent />, surface: () => <Surface />, background: () => <Background />, defaultMemoryMB: () => <Memory />, javaPath: () => <JavaPath />, defaultJvmArgs: () => <JvmArgs />, wrapper: () => <Wrapper />, defaultResolution: () => <Resolution /> });

export { SoundTest };

/* ------------------------------------------------------------------ storage */

const STORAGE_LABEL: Record<StorageItem["id"], [string, string, DataFolder | null]> = {
  instances: ["Builds", "Every build's files, worlds and settings", "instances"],
  cache: ["Download cache", "Mod files kept for re-installs; downloaded again when needed", null],
  logs: ["Game logs and crash reports", "", null],
  natives: ["Native libraries", "Unpacked again at each launch", null],
  runtimes: ["Java runtimes", "Downloaded by CultForge", "runtimes"],
  backups: ["Backups", "World and build backups", "backups"],
  minecraft: ["Minecraft files", "Versions, libraries and assets, shared with the official launcher (not measured)", "minecraft"],
};

export function StorageCard() {
  const [items, setItems] = useState<StorageItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const days = useUi((s) => s.prefs.logRetentionDays);
  const load = () => {
    if (!native) return;
    setBusy(true);
    opts
      .storage()
      .then(setItems, (e) => toast({ title: "Couldn't measure storage", body: err(e), tone: "bad" }))
      .finally(() => setBusy(false));
  };
  useEffect(load, []);
  const clean = (kind: "logs" | "cache" | "natives", label: string, effects: string[]) =>
    confirmAction({
      title: `Clean ${label.toLowerCase()}?`,
      target: label,
      effects,
      confirmLabel: "Clean",
      run: async () => {
        try {
          const freed = await opts.clean(kind, days);
          toast({ title: `Freed ${size(freed / 1_048_576)}`, tone: "ok" });
          load();
        } catch (e) {
          toast({ title: "Couldn't clean up", body: err(e), tone: "bad" });
          return false;
        }
      },
    });
  if (!native) return <div className="py-4 text-[12.5px] text-fg-3">Folder sizes and clean-up work in the desktop app.</div>;
  return (
    <div className="py-2">
      {!items && <div className="py-3 text-[12.5px] text-fg-3">{busy ? "Measuring folders…" : "—"}</div>}
      {items?.map((it) => {
        const [label, hint, folder] = STORAGE_LABEL[it.id];
        const action = it.id === "cache" ? () => clean("cache", label, ["Deletes each build's .cultforge-cache folder", "Builds and worlds aren't touched"]) : it.id === "natives" ? () => clean("natives", label, ["Deletes each build's natives folder", "They're unpacked again at the next launch"]) : it.id === "logs" ? () => clean("logs", label, [`Deletes game logs older than ${days} days`, "latest.log and crash reports stay"]) : null;
        return (
          <Row key={it.id} title={label} hint={<span>{hint}{hint && " · "}<span className="font-mono text-[11px]">{it.path}</span></span>}>
            {it.id !== "minecraft" && <span className="text-[12.5px] text-fg-2 tabular">{size(it.bytes / 1_048_576)}</span>}
            {folder && (
              <Button size="xs" variant="ghost" icon={<FolderOpen className="size-3" />} onClick={() => void opts.openFolder(folder).catch((e) => toast({ title: "Couldn't open the folder", body: err(e), tone: "bad" }))}>
                Open
              </Button>
            )}
            {action && (
              <Button size="xs" variant="ghost" icon={<Trash className="size-3" />} disabled={!it.bytes} onClick={action}>
                Clean
              </Button>
            )}
          </Row>
        );
      })}
      {items && (
        <div className="py-2 text-right">
          <Button size="xs" variant="ghost" icon={<RotateCcw className="size-3" />} onClick={load} disabled={busy}>
            Measure again
          </Button>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- advanced */

export function AdvancedTools() {
  const input = useRef<HTMLInputElement>(null);
  const exportFile = () => {
    const { tenorKey: _k, ...prefs } = useUi.getState().prefs;
    void _k;
    const json = JSON.stringify({ kind: "cultforge.launcher-settings", version: 2, exportedAt: Date.now(), prefs }, null, 2);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = "cultforge-settings.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const importFile = async (f: File) => {
    try {
      if (f.size > 4_000_000) throw new Error("That file is too big for a settings file.");
      const data = JSON.parse(await f.text()) as { kind?: string; prefs?: unknown };
      if (data?.kind !== "cultforge.launcher-settings") throw new Error("That isn't a CultForge settings file.");
      const cur = useUi.getState().prefs;
      // Validated like stored settings: bad values fall back to defaults; the Tenor key stays.
      useUi.setState({ prefs: { ...sanitizePrefs(data.prefs), tenorKey: cur.tenorKey } });
      toast({ title: "Settings imported", tone: "ok" });
    } catch (e) {
      toast({ title: "Couldn't import settings", body: err(e), tone: "bad" });
    }
  };
  const folder = (which: DataFolder) => (native ? void opts.openFolder(which).catch((e) => toast({ title: "Couldn't open the folder", body: err(e), tone: "bad" })) : desktopOnly("Opening folders"));
  return (
    <>
      <Row title="Folders" hint="CultForge's data and the launcher's own logs.">
        <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => folder("data")}>
          Data
        </Button>
        <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => folder("logs")}>
          Logs
        </Button>
        <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => folder("instances")}>
          Builds
        </Button>
      </Row>
      <Row title="Export settings" hint="Every launcher setting and play profile as a file (not your Tenor key).">
        <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={exportFile}>
          Export
        </Button>
      </Row>
      <Row title="Import settings" hint="Values are checked; anything out of range goes back to its default.">
        <Button size="sm" variant="secondary" icon={<Upload className="size-3.5" />} onClick={() => input.current?.click()}>
          Import
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importFile(f);
          }}
        />
      </Row>
      <Row title="Reset every setting" hint="Launcher options and play profiles go back to their defaults. Builds, accounts and the Tenor key stay.">
        <Button
          size="sm"
          variant="ghost"
          icon={<RotateCcw className="size-3.5" />}
          onClick={() =>
            confirmAction({
              title: "Reset every setting?",
              target: "All launcher settings",
              effects: ["Appearance, behaviour, downloads, notifications, privacy and accessibility", "Game defaults, play profiles, server overrides and key bind profiles"],
              confirmLabel: "Reset",
              danger: true,
              run: () => useUi.setState((s) => ({ prefs: { ...DEFAULT_PREFS, tenorKey: s.prefs.tenorKey, discordSource: s.prefs.discordSource } })),
            })
          }
        >
          Reset all
        </Button>
      </Row>
    </>
  );
}
