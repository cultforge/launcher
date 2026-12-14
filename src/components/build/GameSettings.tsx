/**
 * Per-build "game settings centre": launcher options, JVM arguments,
 * options.txt, shaders and mod configs, with search across all of them,
 * per-setting and per-file reset, and export / import.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Boxes, Check, Download, Gamepad2, Info, Play, Search, SlidersHorizontal, Sun, Terminal, Upload, X } from "lucide-react";
import { Button, HoldButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Input } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import type { Build } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { parseConfig } from "@/lib/configFormats";
import { plural, size } from "@/lib/format";
import { useHotkey, useSavedFlash } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import {
  DEFAULT_EXTRAS,
  exportBuildSettings,
  importBuildSettings,
  isModConfig,
  loadExtras,
  loadMany,
  useGameSettings,
  type BuildSettingsBundle,
} from "@/stores/gameSettings";
import { useSession } from "@/stores/session";
import { toast } from "@/stores/ui";
import { ArgsSection } from "./settings/ArgsSection";
import { LauncherSection } from "./settings/LauncherSection";
import { LaunchPreview } from "./settings/LaunchPreview";
import { countArgs, countLauncher, countMinecraft, countMods, countShaders } from "./settings/logic";
import { MinecraftSection } from "./settings/MinecraftSection";
import { OverridesSection } from "./settings/OverridesSection";
import { ModConfigsSection } from "./settings/ModConfigsSection";
import { ShadersSection } from "./settings/ShadersSection";
import { useFile, useFileList } from "./settings/useSettings";

type SectionId = "launcher" | "args" | "overrides" | "minecraft" | "shaders" | "mods";

const SECTIONS: { id: SectionId; label: string; icon: ReactNode }[] = [
  { id: "launcher", label: "Launcher", icon: <Play className="size-4" /> },
  { id: "args", label: "Launch arguments", icon: <Terminal className="size-4" /> },
  { id: "overrides", label: "Profiles & overrides", icon: <SlidersHorizontal className="size-4" /> },
  { id: "minecraft", label: "Minecraft", icon: <Gamepad2 className="size-4" /> },
  { id: "shaders", label: "Shaders", icon: <Sun className="size-4" /> },
  { id: "mods", label: "Mod configs", icon: <Boxes className="size-4" /> },
];

export function GameSettings({ build }: { build: Build }) {
  const [section, setSection] = useState<SectionId>("launcher");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<"export" | "import" | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const q = query.trim();

  const extras = useGameSettings((s) => s.byBuild[build.id]?.extras) ?? DEFAULT_EXTRAS;
  const savedRev = useGameSettings((s) => s.savedRev);
  const files = useGameSettings((s) => s.byBuild[build.id]?.files);
  const content = useApp((s) => s.content);
  const { list } = useFileList(build.id);
  const { file: options } = useFile(build.id, "options.txt");
  const running = useSession((s) => s.phase !== "idle" && s.buildId === build.id);
  const saved = useSavedFlash(JSON.stringify([build.memoryMB, build.java, build.resolution, build.fullscreen, build.afterLaunch, build.jvmArgs, savedRev]));

  useEffect(() => {
    void loadExtras(build.id);
  }, [build.id]);
  useEffect(() => {
    if (q.length >= 2 && list) void loadMany(build.id, list.filter((f) => isModConfig(f.path)).map((f) => f.path));
  }, [q, list, build.id]);
  useHotkey("mod+f", () => searchRef.current?.focus());

  const packs = useMemo(() => content.filter((c) => c.buildId === build.id && c.kind === "shader"), [content, build.id]);
  const optionEntries = useMemo(() => (options?.exists ? parseConfig("options.txt", options.text).entries : []), [options]);
  const counts: Record<SectionId, number> = {
    launcher: countLauncher(q),
    args: countArgs(build.jvmArgs, q),
    overrides: q && "profiles overrides key binds java path ignore".includes(q.toLowerCase()) ? 1 : 0,
    minecraft: countMinecraft(options?.text, optionEntries, q),
    shaders: countShaders(packs, q),
    mods: countMods(list, files, q),
  };
  const searching = q.length > 0;
  const visible = searching ? SECTIONS.filter((s) => counts[s.id] > 0) : SECTIONS.filter((s) => s.id === section);

  const savedChip = (
    <AnimatePresence>
      {saved && (
        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1 text-[11.5px] text-ok">
          <Check className="size-3" /> Saved
        </motion.span>
      )}
    </AnimatePresence>
  );

  const renderSection = (id: SectionId) => {
    switch (id) {
      case "launcher":
        return (
          <div className="grid grid-cols-12 gap-5">
            <div className="col-span-12 xl:col-span-8">
              <LauncherSection build={build} q={q} extras={extras} />
            </div>
            {!searching && (
              <div className="col-span-12 xl:col-span-4">
                <LaunchPreview build={build} extras={extras} className="sticky top-16" saved={savedChip} />
              </div>
            )}
          </div>
        );
      case "args":
        return (
          <div className="grid grid-cols-12 gap-5">
            <div className="col-span-12 xl:col-span-8">
              <ArgsSection build={build} q={q} />
            </div>
            {!searching && (
              <div className="col-span-12 xl:col-span-4">
                <LaunchPreview build={build} extras={extras} className="sticky top-16" saved={savedChip} />
              </div>
            )}
          </div>
        );
      case "overrides":
        return <OverridesSection build={build} />;
      case "minecraft":
        return <MinecraftSection build={build} q={q} />;
      case "shaders":
        return <ShadersSection build={build} q={q} />;
      case "mods":
        return <ModConfigsSection build={build} q={q} />;
    }
  };

  return (
    <div className="grid grid-cols-12 gap-6">
      <aside className="col-span-12 lg:col-span-3 2xl:col-span-2">
        <div className="sticky top-16 space-y-3">
          <Input
            ref={searchRef}
            icon={<Search className="size-3.5" />}
            placeholder="Search all settings"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            right={
              query ? (
                <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="text-fg-3 hover:text-fg">
                  <X className="size-3.5" />
                </button>
              ) : null
            }
          />
          <nav className="space-y-0.5" aria-label="Settings sections">
            {SECTIONS.map((s) => {
              const on = !searching && s.id === section;
              const n = counts[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSection(s.id);
                    setQuery("");
                  }}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "relative flex h-9 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[13px] font-medium transition-colors",
                    on ? "text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2",
                    searching && n === 0 && "opacity-40",
                  )}
                >
                  {on && <motion.span layoutId={`gs-nav-${build.id}`} className="absolute inset-0 rounded-[10px] border border-line bg-ink-2" transition={{ type: "spring", bounce: 0.15, duration: 0.35 }} />}
                  <span className="relative">{s.icon}</span>
                  <span className="relative flex-1 truncate">{s.label}</span>
                  {searching && n > 0 && <span className="relative rounded-full bg-white/[0.08] px-1.5 text-[10.5px] font-semibold text-fg-2 tabular">{n}</span>}
                </button>
              );
            })}
          </nav>
          <div className="flex items-center gap-1.5 border-t border-line pt-3">
            <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => setModal("export")}>
              Export
            </Button>
            <Button size="sm" variant="ghost" icon={<Upload className="size-3.5" />} onClick={() => setModal("import")}>
              Import
            </Button>
            <span className="ml-auto">{savedChip}</span>
          </div>
        </div>
      </aside>

      <main className="col-span-12 min-w-0 lg:col-span-9 2xl:col-span-10">
        {running && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-warn/25 bg-warn/10 px-3 py-2 text-[12.5px] text-warn">
            <Info className="size-3.5 shrink-0" />
            This build is running. Minecraft and some mods save their settings when the game closes, which can undo changes made here now.
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={searching ? "search" : section}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="space-y-10"
          >
            {visible.length === 0 ? (
              <Card className="px-6 py-14 text-center">
                <div className="text-[14px] font-semibold text-fg">No settings match "{q}"</div>
                <div className="mt-1 text-[12.5px] text-fg-3">Search looks at names, keys, hints and mod config files.</div>
              </Card>
            ) : (
              visible.map((s) => <section key={s.id}>{renderSection(s.id)}</section>)
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <ExportModal open={modal === "export"} build={build} onClose={() => setModal(null)} />
      <ImportModal open={modal === "import"} build={build} onClose={() => setModal(null)} />
    </div>
  );
}

/* ------------------------------------------------------------ export/import */

function bundleSize(text: string) {
  return size(new Blob([text]).size / 1_048_576);
}

function ExportModal({ open, build, onClose }: { open: boolean; build: Build; onClose: () => void }) {
  const [state, setState] = useState<{ json: string; bundle: BuildSettingsBundle } | { error: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    exportBuildSettings(build.id)
      .then((bundle) => live && setState({ bundle, json: JSON.stringify(bundle, null, 1) }))
      .catch((e) => live && setState({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
      setState(null);
    };
  }, [open, build.id]);
  const save = (json: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = `${build.name.replace(/[^\w.-]+/g, "_")}-settings.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <Modal open={open} onClose={onClose} label="Export settings">
      <ModalHeader title="Export settings" sub={`${build.name} · launcher, arguments, options, shaders and mod configs`} onClose={onClose} />
      <div className="space-y-3 px-5 pb-5">
        {!state ? (
          <div className="grid h-28 place-items-center text-fg-3">
            <Spinner />
          </div>
        ) : "error" in state ? (
          <div className="rounded-lg border border-bad/25 bg-bad/10 px-3 py-2 text-[12.5px] text-bad">{state.error}</div>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Chip>{plural(state.bundle.files.length, "file")}</Chip>
              <Chip>{bundleSize(state.json)}</Chip>
              {state.bundle.shader?.pack && <Chip>Shader: {state.bundle.shader.pack}</Chip>}
              {state.bundle.skipped.length > 0 && <Chip tone="warn">{state.bundle.skipped.length} too big, left out</Chip>}
            </div>
            <pre className="selectable max-h-48 overflow-auto rounded-lg border border-line bg-ink-2 p-3 font-mono text-[10.5px] leading-relaxed text-fg-3">
              {state.json.slice(0, 2400)}
              {state.json.length > 2400 ? "\n…" : ""}
            </pre>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => copy(state.json, "Settings copied")}>
                Copy
              </Button>
              <Button size="sm" variant="primary" icon={<Download className="size-3.5" />} onClick={() => save(state.json)}>
                Save file
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function ImportModal({ open, build, onClose }: { open: boolean; build: Build; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const parsed = useMemo((): { bundle?: BuildSettingsBundle; error?: string } => {
    if (!text.trim()) return {};
    try {
      const b = JSON.parse(text) as BuildSettingsBundle;
      if (b?.kind !== "cultforge.build-settings" || !Array.isArray(b.files)) return { error: "That isn't a CultForge settings export." };
      return { bundle: b };
    } catch {
      return { error: "That isn't valid JSON." };
    }
  }, [text]);
  const b = parsed.bundle;
  const close = () => {
    setText("");
    onClose();
  };
  const run = async () => {
    if (!b) return;
    setBusy(true);
    try {
      await importBuildSettings(build.id, b);
      toast({ title: `Imported settings into ${build.name}`, body: plural(b.files.length, "file"), tone: "ok" });
      close();
    } catch (e) {
      toast({ title: "Couldn't import settings", body: e instanceof Error ? e.message : String(e), tone: "bad" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={close} label="Import settings">
      <ModalHeader title="Import settings" sub={`Overwrites matching files in ${build.name}. Each file can still be reset to its default.`} onClose={close} />
      <div className="space-y-3 px-5 pb-5">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste an export here, or choose a file."
          spellCheck={false}
          rows={6}
          className="w-full resize-none rounded-lg border border-line bg-ink-2 p-3 font-mono text-[11.5px] text-fg outline-none placeholder:font-sans placeholder:text-fg-4 focus:border-accent/60"
        />
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then(setText);
            e.target.value = "";
          }}
        />
        {parsed.error && <div className="text-[12px] text-bad">{parsed.error}</div>}
        {b && (
          <div className="flex flex-wrap gap-1.5">
            <Chip>{plural(b.files.length, "file")}</Chip>
            <Chip>Minecraft {b.mc}</Chip>
            {b.mc !== build.mc && <Chip tone="warn">This build is on {build.mc}</Chip>}
            {b.loader !== build.loader && <Chip tone="warn">Made for {b.loader}</Chip>}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <Button size="sm" variant="ghost" icon={<Upload className="size-3.5" />} onClick={() => fileRef.current?.click()}>
            Choose file
          </Button>
          <HoldButton size="sm" variant="secondary" disabled={!b || busy} onConfirm={() => void run()} title="Hold to import">
            {busy ? "Importing…" : "Hold to import"}
          </HoldButton>
        </div>
      </div>
    </Modal>
  );
}
