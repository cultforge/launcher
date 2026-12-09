import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Ellipsis,
  FolderOpen,
  Gauge,
  Globe,
  HardDrive,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Trash,
  TriangleExclamationPoint,
} from "lucide-react";
import { GuildBadge, PlayButton, StatusChip } from "@/components/build/BuildBits";
import { Cover } from "@/components/ui/Art";
import { Button, HoldButton, IconButton } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { Card, Chip, Empty, Glyph, Input, Row, Segmented, SectionTitle, Slider, Stat, Switch, Tabs } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import type { Build, ContentItem, ContentKind, World } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago, CONTENT_KINDS, hours, KIND_LABEL, LOADER_LABEL, plural, size } from "@/lib/format";
import { useHotkey, useSavedFlash } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go, useNav, type BuildTab, type Route } from "@/stores/nav";
import { launch } from "@/stores/session";
import { toast } from "@/stores/ui";

type BuildRoute = Extract<Route, { to: "build" }>;

/* -------------------------------------------------------------------- header */

function EditableName({ build }: { build: Build }) {
  const patch = useApp((s) => s.patchBuild);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(build.name);
  useEffect(() => setValue(build.name), [build.name]);
  const commit = () => {
    const v = value.trim();
    if (v && v !== build.name) {
      patch(build.id, { name: v });
      toast({ title: `Renamed to ${v}`, tone: "ok" });
    }
    setEditing(false);
  };
  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setValue(build.name);
            setEditing(false);
          }
        }}
        className="w-full max-w-[640px] rounded-lg bg-black/40 px-2 text-[40px] font-semibold leading-tight tracking-[-0.03em] outline-none ring-2 ring-accent/60"
        aria-label="Build name"
      />
    );
  }
  return (
    <button type="button" onDoubleClick={() => setEditing(true)} className="group flex items-center gap-3 text-left" title="Double-click to rename">
      <h1 className="text-[40px] font-semibold leading-tight tracking-[-0.03em]">{build.name}</h1>
      <span
        role="button"
        tabIndex={0}
        aria-label="Rename"
        onClick={() => setEditing(true)}
        className="grid size-8 place-items-center rounded-lg text-fg-3 opacity-0 transition-opacity hover:bg-white/10 hover:text-fg group-hover:opacity-100"
      >
        <Pencil className="size-4" />
      </span>
    </button>
  );
}

function Header({ build }: { build: Build }) {
  const app = useApp.getState();
  return (
    <Cover hues={build.hues} seed={build.id} className="h-[236px] border-b border-line" markClassName="h-[88%] right-[26%] opacity-90">
      <div className="mx-auto flex h-full max-w-[1400px] flex-col justify-end px-8 pb-6">
        <div className="mb-2 flex items-center gap-2">
          <StatusChip build={build} />
          <GuildBadge build={build} />
        </div>
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            <EditableName build={build} />
            <div className="mt-1 flex items-center gap-3 text-[13px] text-fg-2">
              <span>
                {LOADER_LABEL[build.loader]} <span className="font-mono text-fg-3">{build.loader === "vanilla" ? "" : build.loaderVersion}</span>
              </span>
              <span className="text-fg-4">·</span>
              <span>
                Minecraft <span className="font-mono">{build.mc}</span>
              </span>
              <span className="text-fg-4">·</span>
              <span>Java {build.java}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PlayButton build={build} size="lg" />
            <Menu
              trigger={({ toggle, open }) => (
                <IconButton label="More" onClick={toggle} active={open} className="size-11 rounded-xl border border-line-2 bg-black/40 backdrop-blur">
                  <Ellipsis className="size-5" />
                </IconButton>
              )}
              items={[
                { label: "Open folder", icon: <FolderOpen />, onSelect: () => toast({ title: "Opened instance folder" }) },
                { label: "Back up now", icon: <Archive />, onSelect: () => app.createBackup(build.id, "full") },
                { label: "Duplicate", icon: <Copy />, hint: build.kind === "guild" ? "Makes a personal copy you can edit" : undefined, onSelect: () => app.duplicateBuild(build.id) },
                { label: "Export as .mrpack", icon: <ArrowUpRight />, onSelect: () => toast({ title: `Exported ${build.name}.mrpack`, tone: "ok" }) },
                ...(build.kind === "guild" ? [{ label: "Sync with guild", icon: <RefreshCw />, onSelect: () => app.syncBuild(build.id) }] : []),
                "sep",
                {
                  label: "Delete build",
                  icon: <Trash />,
                  danger: true,
                  onSelect: () => {
                    app.deleteBuild(build.id);
                    go({ to: "play" });
                  },
                },
              ]}
            />
          </div>
        </div>
      </div>
    </Cover>
  );
}

function ManagedNotice({ build }: { build: Build }) {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === build.guildId));
  const sync = useApp((s) => s.syncBuild);
  const duplicate = useApp((s) => s.duplicateBuild);
  if (build.kind !== "guild") return null;
  return (
    <div className="mb-6 flex items-center gap-4 rounded-2xl border border-line bg-ink-1 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
        <Shield className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">Managed by {guild?.name ?? "your guild"}</div>
        <div className="text-[12.5px] text-fg-3">Mods and packs follow the guild's release, so they're locked here. Launch settings are still yours.</div>
      </div>
      <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => duplicate(build.id)}>
        Make a personal copy
      </Button>
      <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => sync(build.id)} disabled={build.status === "syncing"}>
        Check & repair
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ overview */

function Overview({ build, onTab }: { build: Build; onTab: (t: BuildTab) => void }) {
  const sessions = useApp((s) => s.sessions);
  const content = useApp((s) => s.content);
  const worlds = useApp((s) => s.worlds);
  const patch = useApp((s) => s.patchBuild);
  const [notes, setNotes] = useState(build.notes);
  const saved = useSavedFlash(build.notes);
  useEffect(() => {
    const id = window.setTimeout(() => notes !== build.notes && patch(build.id, { notes }), 500);
    return () => window.clearTimeout(id);
  }, [notes, build.id, build.notes, patch]);

  const mine = sessions.filter((s) => s.buildId === build.id).sort((a, b) => b.startedAt - a.startedAt);
  const items = content.filter((c) => c.buildId === build.id);
  const updates = items.filter((c) => c.update).length;
  const disabled = items.filter((c) => !c.enabled).length;
  const memGB = build.memoryMB / 1024;
  const mods = items.filter((c) => c.kind === "mod").length;
  const memOk = memGB >= Math.min(12, 3 + mods * 0.12);
  const score = (memOk ? 0.4 : 0.2) + (updates ? 0.2 : 0.35) + (build.status === "ready" ? 0.25 : 0.1);
  const tips: { tone: "ok" | "warn" | "info"; text: string; action?: { label: string; run: () => void } }[] = [
    memOk
      ? { tone: "ok", text: `${memGB} GB of memory suits ${plural(mods, "mod")}.` }
      : { tone: "warn", text: `${memGB} GB is tight for ${plural(mods, "mod")}.`, action: { label: "Adjust", run: () => onTab("settings") } },
    updates ? { tone: "info", text: `${plural(updates, "update")} available.`, action: { label: "Review", run: () => onTab("content") } } : { tone: "ok", text: "All content is up to date." },
    disabled ? { tone: "info", text: `${plural(disabled, "item")} turned off.` } : { tone: "ok", text: "Every file passed its hash check." },
  ];

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 space-y-5 xl:col-span-8">
        <div className="grid grid-cols-4 gap-3">
          <Stat label="Playtime" value={hours(build.playtimeMin)} icon={<Clock className="size-3.5" />} />
          <Stat label="Last played" value={ago(build.lastPlayed)} icon={<Play className="size-3.5" />} />
          <Stat label="Content" value={items.length} sub={`${worlds.filter((w) => w.buildId === build.id).length} worlds`} icon={<Sparkles className="size-3.5" />} />
          <Stat label="On disk" value={size(build.sizeMB)} icon={<HardDrive className="size-3.5" />} />
        </div>
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Notes</span>
            <AnimatePresence>
              {saved && (
                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1 text-[11.5px] text-ok">
                  <Check className="size-3" /> Saved
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Plans, coordinates, seeds, to-dos… saved as you type."
            rows={7}
            className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4"
          />
        </Card>
        <Card className="p-5">
          <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Recent sessions</div>
          {mine.length ? (
            <div className="divide-y divide-line">
              {mine.slice(0, 6).map((s) => (
                <div key={s.id} className="flex items-center gap-3 py-2.5 text-[13px]">
                  <span className="w-28 text-fg-2">{ago(s.startedAt)}</span>
                  <span className="flex-1 text-fg-3">{s.server ?? "Singleplayer"}</span>
                  <span className="font-medium tabular">{hours(s.minutes)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-3 text-[13px] text-fg-3">No sessions yet. Press Play and they'll show up here.</div>
          )}
        </Card>
      </div>
      <div className="col-span-12 space-y-5 xl:col-span-4">
        <Card className="p-5">
          <div className="flex items-center gap-4">
            <Ring value={score} size={72} stroke={6} tone={score > 0.8 ? "ok" : score > 0.6 ? "accent" : "warn"}>
              <Gauge className="size-5 text-fg-2" />
            </Ring>
            <div>
              <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Health</div>
              <div className="text-[20px] font-semibold">{score > 0.8 ? "Excellent" : score > 0.6 ? "Good" : "Needs a look"}</div>
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {tips.map((t) => (
              <div key={t.text} className="flex items-center gap-2.5 text-[12.5px]">
                <span className={cn("size-1.5 shrink-0 rounded-full", t.tone === "ok" ? "bg-ok" : t.tone === "warn" ? "bg-warn" : "bg-info")} />
                <span className="flex-1 text-fg-2">{t.text}</span>
                {t.action && (
                  <button type="button" onClick={t.action.run} className="text-[12px] font-medium text-accent hover:underline">
                    {t.action.label}
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Details</div>
          {[
            ["Minecraft", build.mc],
            ["Loader", build.loader === "vanilla" ? "Vanilla" : `${LOADER_LABEL[build.loader]} ${build.loaderVersion}`],
            ["Java", `${build.java} (managed)`],
            ["Memory", `${memGB} GB`],
            ["Created", new Date(build.createdAt).toLocaleDateString()],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-line py-2 text-[12.5px] last:border-0">
              <span className="text-fg-3">{k}</span>
              <span className="text-fg">{v}</span>
            </div>
          ))}
          <button
            type="button"
            onClick={() => copy(`%APPDATA%\\CultForge\\instances\\${build.id}`, "Path copied")}
            className="mt-3 flex w-full items-center gap-2 rounded-lg border border-line bg-ink-2 px-2.5 py-2 text-left font-mono text-[11px] text-fg-3 hover:text-fg-2"
          >
            <FolderOpen className="size-3.5 shrink-0" />
            <span className="truncate">%APPDATA%\CultForge\instances\{build.id}</span>
            <Copy className="ml-auto size-3 shrink-0" />
          </button>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- content */

function ContentRow({ item, locked }: { item: ContentItem; locked: boolean }) {
  const toggle = useApp((s) => s.toggleContent);
  const remove = useApp((s) => s.removeContent);
  const update = useApp((s) => s.updateContent);
  return (
    <motion.div layout="position" className={cn("group flex items-center gap-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.03]", !item.enabled && "opacity-55")}>
      <Glyph name={item.name} hue={item.hue} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-medium">{item.name}</span>
          {item.update && (
            <Chip tone="info" className="h-5">
              Update
            </Chip>
          )}
        </div>
        <div className="truncate text-[12px] text-fg-3">
          {item.author} · {KIND_LABEL[item.kind].replace(/s$/, "")}
        </div>
      </div>
      <div className="hidden w-[180px] items-center gap-1.5 font-mono text-[11.5px] text-fg-3 md:flex">
        {item.version}
        {item.update && (
          <>
            <span className="text-fg-4">→</span>
            <span className="text-info">{item.update}</span>
          </>
        )}
      </div>
      <span className="hidden w-16 text-right text-[11.5px] text-fg-3 tabular lg:block">{size(item.sizeKB / 1024)}</span>
      <div className="flex w-[132px] items-center justify-end gap-1">
        {!locked && item.update && (
          <Button size="xs" variant="secondary" onClick={() => update([item.id])}>
            Update
          </Button>
        )}
        {!locked && (
          <Menu
            width={180}
            trigger={({ toggle: t, open }) => (
              <IconButton label="More" size="sm" onClick={t} active={open} className="opacity-0 group-hover:opacity-100 data-[open=true]:opacity-100">
                <Ellipsis className="size-4" />
              </IconButton>
            )}
            items={[
              { label: "View in Store", icon: <ArrowUpRight />, disabled: !item.projectId, onSelect: () => go({ to: "store", q: item.name }) },
              { label: "Show file", icon: <FolderOpen />, onSelect: () => toast({ title: `${item.name} file revealed` }) },
              "sep",
              { label: "Remove", icon: <Trash />, danger: true, onSelect: () => remove(item.id) },
            ]}
          />
        )}
        {locked ? <Lock className="mr-2 size-3.5 text-fg-4" /> : <Switch checked={item.enabled} onChange={() => toggle(item.id)} label={`Enable ${item.name}`} />}
      </div>
    </motion.div>
  );
}

function ContentTab({ build, initialKind, initialFilter, initialQuery }: { build: Build; initialKind?: ContentKind | "all"; initialFilter?: "updates"; initialQuery?: string }) {
  const all = useApp((s) => s.content);
  const update = useApp((s) => s.updateContent);
  const items = useMemo(() => all.filter((c) => c.buildId === build.id), [all, build.id]);
  const [kind, setKind] = useState<ContentKind | "all">(initialKind ?? "all");
  const [filter, setFilter] = useState<"all" | "on" | "off" | "updates">(initialFilter ?? "all");
  const [q, setQ] = useState(initialQuery ?? "");
  const searchRef = useRef<HTMLInputElement>(null);
  useHotkey("/", () => searchRef.current?.focus());
  const locked = build.kind === "guild";

  const shown = items
    .filter((c) => kind === "all" || c.kind === kind)
    .filter((c) => (filter === "on" ? c.enabled : filter === "off" ? !c.enabled : filter === "updates" ? !!c.update : true))
    .filter((c) => !q || `${c.name} ${c.author}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(!!b.update) - Number(!!a.update) || a.name.localeCompare(b.name));
  const updates = items.filter((c) => c.update);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: "all", label: "All", count: items.length },
            ...CONTENT_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], count: items.filter((c) => c.kind === k).length })),
          ]}
        />
        <Input
          ref={searchRef}
          icon={<Search className="size-3.5" />}
          placeholder="Filter"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          right={<Kbd>/</Kbd>}
          wrapClassName="w-[220px]"
        />
        <div className="flex-1" />
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "Any" },
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
            { value: "updates", label: "Updates", count: updates.length },
          ]}
        />
        {!locked && updates.length > 0 && (
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => update(updates.map((u) => u.id))}>
            Update all
          </Button>
        )}
        {!locked && (
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => go({ to: "store", target: build.id, kind: kind === "all" ? "mod" : kind })}>
            Add content
          </Button>
        )}
      </div>
      <Card className="p-1.5">
        {shown.length ? (
          shown.map((c) => <ContentRow key={c.id} item={c} locked={locked} />)
        ) : (
          <Empty
            icon={<Sparkles className="size-5" />}
            title={q ? `Nothing matches "${q}"` : filter === "updates" ? "No updates waiting" : "Nothing here yet"}
            body={locked ? "This build follows its guild release." : "Find mods, shaders and packs in the Store. They're checked against this build before install."}
            action={
              !locked && (
                <Button variant="primary" size="sm" onClick={() => go({ to: "store", target: build.id })}>
                  Browse the Store
                </Button>
              )
            }
          />
        )}
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- worlds */

function WorldCard({ w, build }: { w: World; build: Build }) {
  const backup = useApp((s) => s.createBackup);
  const mismatch = w.version !== build.mc;
  return (
    <Card className="group overflow-hidden">
      <div
        className="relative h-28"
        style={{
          background: `radial-gradient(90% 120% at 80% 0%, hsl(${w.hue} 80% 45% / .55), transparent 60%), linear-gradient(180deg, hsl(${w.hue} 40% 12%), #000)`,
        }}
      >
        <div className="absolute inset-0 opacity-40" style={{ backgroundImage: "linear-gradient(rgb(255 255 255/.06) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255/.06) 1px, transparent 1px)", backgroundSize: "16px 16px" }} />
        <div className="absolute bottom-3 left-4 flex gap-1.5">
          <Chip className="bg-black/50">{w.mode}</Chip>
          <Chip className="bg-black/50">{w.difficulty}</Chip>
        </div>
        <Button
          size="sm"
          variant="primary"
          className="absolute right-3 top-3 opacity-0 transition-opacity group-hover:opacity-100"
          icon={<Play className="size-3.5 fill-current" />}
          onClick={() => launch(build.id)}
        >
          Play
        </Button>
      </div>
      <div className="p-4">
        <div className="text-[14px] font-semibold">{w.name}</div>
        <div className="mt-1 flex items-center gap-2 text-[12px] text-fg-3">
          <span>{ago(w.lastPlayed)}</span>
          <span>·</span>
          <span>{size(w.sizeMB)}</span>
          {mismatch && (
            <span className="flex items-center gap-1 text-warn" title={`Last opened in ${w.version}`}>
              <TriangleExclamationPoint className="size-3" /> {w.version}
            </span>
          )}
        </div>
        <button type="button" onClick={() => copy(w.seed, "Seed copied")} className="mt-3 flex w-full items-center gap-2 rounded-lg border border-line bg-ink-2 px-2.5 py-1.5 font-mono text-[11.5px] text-fg-3 hover:text-fg-2">
          <Globe className="size-3.5" /> {w.seed}
          <Copy className="ml-auto size-3" />
        </button>
        <div className="mt-3 flex gap-1.5">
          <Button size="xs" variant="ghost" icon={<Archive className="size-3" />} onClick={() => backup(build.id, "worlds")}>
            Back up
          </Button>
          <Button size="xs" variant="ghost" icon={<FolderOpen className="size-3" />} onClick={() => toast({ title: `Opened saves/${w.name}` })}>
            Folder
          </Button>
        </div>
      </div>
    </Card>
  );
}

function WorldsTab({ build }: { build: Build }) {
  const worlds = useApp((s) => s.worlds);
  const mine = worlds.filter((w) => w.buildId === build.id);
  return (
    <div>
      <SectionTitle
        title={plural(mine.length, "world")}
        hint="Worlds stay on your PC. They're never uploaded."
        action={
          <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => toast({ title: "Pick a world folder or .zip to import" })}>
            Import world
          </Button>
        }
      />
      {mine.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {mine.map((w) => (
            <WorldCard key={w.id} w={w} build={build} />
          ))}
        </div>
      ) : (
        <Card>
          <Empty icon={<Globe className="size-5" />} title="No worlds yet" body="Play once and your singleplayer worlds show up here." />
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ settings */

const RESOLUTIONS = ["1280x720", "1600x900", "1920x1080", "2560x1440", "3440x1440"];

function SettingsTab({ build }: { build: Build }) {
  const patch = useApp((s) => s.patchBuild);
  const setOption = useApp((s) => s.setOption);
  const javaRuntimes = useApp((s) => s.java);
  const [advanced, setAdvanced] = useState(false);
  const saved = useSavedFlash(JSON.stringify([build.memoryMB, build.java, build.resolution, build.fullscreen, build.afterLaunch, build.jvmArgs, build.options]));
  const set = (p: Partial<Build>) => patch(build.id, p);
  const mods = useApp((s) => s.content.filter((c) => c.buildId === build.id && c.kind === "mod").length);
  const recommended: [number, number] = [Math.max(2048, Math.round((3 + mods * 0.1) * 2) * 512), Math.max(4096, Math.round((5 + mods * 0.16) * 2) * 512)];

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 space-y-5 xl:col-span-8">
        <Card className="px-5 py-1">
          <Row title="Memory" hint={`The green band is what we'd suggest for ${plural(mods, "mod")}.`}>
            <div className="w-[320px]">
              <div className="mb-1 text-right text-[13px] font-semibold tabular">{build.memoryMB / 1024} GB</div>
              <Slider
                value={build.memoryMB}
                min={2048}
                max={24576}
                step={512}
                band={recommended}
                onChange={(v) => set({ memoryMB: v })}
                marks={[2048, 8192, 16384, 24576]}
                format={(v) => `${v / 1024}G`}
              />
            </div>
          </Row>
          <Row title="Java" hint="Managed runtimes are downloaded and updated for you.">
            <Segmented
              size="sm"
              value={String(build.java)}
              onChange={(v) => set({ java: Number(v) })}
              options={[...new Map(javaRuntimes.map((j) => [j.major, j])).values()].map((j) => ({ value: String(j.major), label: `Java ${j.major}` }))}
            />
          </Row>
          <Row title="Window size">
            <Segmented
              size="sm"
              value={build.resolution}
              onChange={(v) => set({ resolution: v })}
              options={RESOLUTIONS.map((r) => ({ value: r, label: r.replace("x", "×") }))}
            />
          </Row>
          <Row title="Fullscreen">
            <Switch checked={build.fullscreen} onChange={(v) => set({ fullscreen: v })} />
          </Row>
          <Row title="While you play" hint="What CultForge does after the game window opens.">
            <Segmented
              size="sm"
              value={build.afterLaunch}
              onChange={(v) => set({ afterLaunch: v })}
              options={[
                { value: "hide", label: "Hide to tray" },
                { value: "minimize", label: "Minimize" },
                { value: "keep", label: "Stay open" },
              ]}
            />
          </Row>
        </Card>

        <Card className="overflow-hidden">
          <button type="button" onClick={() => setAdvanced((a) => !a)} className="flex w-full items-center justify-between px-5 py-4 text-left">
            <div>
              <div className="text-[13px] font-medium">Advanced</div>
              <div className="text-[12px] text-fg-3">JVM arguments and the game's options.txt</div>
            </div>
            <ChevronDown className={cn("size-4 text-fg-3 transition-transform", advanced && "rotate-180")} />
          </button>
          <AnimatePresence initial={false}>
            {advanced && (
              <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                <div className="space-y-5 border-t border-line px-5 py-5">
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] font-medium text-fg-2">JVM arguments</span>
                    <textarea
                      value={build.jvmArgs}
                      onChange={(e) => set({ jvmArgs: e.target.value })}
                      rows={2}
                      spellCheck={false}
                      className="w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 font-mono text-[12px] outline-none focus:border-accent/60"
                    />
                  </label>
                  <div>
                    <div className="mb-1.5 text-[12px] font-medium text-fg-2">options.txt</div>
                    <div className="divide-y divide-line rounded-[10px] border border-line">
                      {Object.entries(build.options).map(([k, v]) => (
                        <div key={k} className="flex items-center gap-3 px-3 py-1.5">
                          <span className="w-48 font-mono text-[12px] text-fg-3">{k}</span>
                          {v === "true" || v === "false" ? (
                            <Switch checked={v === "true"} onChange={(nv) => setOption(build.id, k, String(nv))} label={k} />
                          ) : (
                            <input
                              value={v}
                              onChange={(e) => setOption(build.id, k, e.target.value)}
                              spellCheck={false}
                              className="h-7 flex-1 rounded-md bg-transparent px-2 font-mono text-[12px] outline-none focus:bg-ink-2"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </div>
      <div className="col-span-12 xl:col-span-4">
        <Card className="sticky top-16 p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Launch preview</span>
            <AnimatePresence>
              {saved && (
                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1 text-[11.5px] text-ok">
                  <Check className="size-3" /> Saved
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <pre className="selectable mt-3 whitespace-pre-wrap break-all rounded-lg border border-line bg-ink-2 p-3 font-mono text-[11px] leading-relaxed text-fg-2">
            java{build.java} -Xmx{build.memoryMB}M {build.jvmArgs}
            {"\n"}--width {build.resolution.split("x")[0]} --height {build.resolution.split("x")[1]}
            {build.fullscreen ? " --fullscreen" : ""}
            {"\n"}--version {build.mc}
            {build.loader !== "vanilla" ? `-${build.loader}-${build.loaderVersion}` : ""}
          </pre>
          <p className="mt-3 text-[12px] leading-relaxed text-fg-3">Changes save as you make them and apply the next time you press Play.</p>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- backups */

function BackupsTab({ build }: { build: Build }) {
  const backups = useApp((s) => s.backups);
  const create = useApp((s) => s.createBackup);
  const restore = useApp((s) => s.restoreBackup);
  const remove = useApp((s) => s.deleteBackup);
  const mine = backups.filter((b) => b.buildId === build.id).sort((a, b) => b.createdAt - a.createdAt);
  return (
    <div className="max-w-[920px]">
      <SectionTitle
        title="Backups"
        hint="Snapshots of this build. Restoring keeps a copy of what's there now."
        action={
          <Menu
            trigger={({ toggle }) => (
              <Button size="sm" variant="primary" icon={<Archive className="size-3.5" />} iconRight={<ChevronDown className="size-3.5" />} onClick={toggle}>
                Back up now
              </Button>
            )}
            items={[
              { label: "Full backup", hint: `Everything · ${size(build.sizeMB)}`, icon: <Archive />, onSelect: () => create(build.id, "full") },
              { label: "Worlds only", hint: "Fast, small", icon: <Globe />, onSelect: () => create(build.id, "worlds") },
            ]}
          />
        }
      />
      <Card className="p-1.5">
        {mine.length ? (
          mine.map((bk) => (
            <div key={bk.id} className="group flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-white/[0.03]">
              <span className="grid size-9 place-items-center rounded-lg border border-line bg-ink-2 text-fg-3">
                <Archive className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium">{bk.label}</div>
                <div className="text-[12px] text-fg-3">
                  {new Date(bk.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {size(bk.sizeMB)}
                </div>
              </div>
              <Chip>{bk.scope === "full" ? "Full" : "Worlds"}</Chip>
              <HoldButton size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onConfirm={() => restore(bk.id)} title="Hold to restore">
                Hold to restore
              </HoldButton>
              <IconButton label="Delete" size="sm" onClick={() => remove(bk.id)}>
                <Trash className="size-4" />
              </IconButton>
            </div>
          ))
        ) : (
          <Empty icon={<Archive className="size-5" />} title="No backups yet" body="Back up before big changes. Worlds-only backups take seconds." />
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- page */

export function BuildPage({ route }: { route: BuildRoute }) {
  const build = useApp((s) => s.builds.find((b) => b.id === route.id));
  const replace = useNav((s) => s.replace);
  const select = useApp((s) => s.select);
  const updates = useApp((s) => s.content.reduce((a, c) => a + (c.buildId === route.id && c.update ? 1 : 0), 0));
  const tab = route.tab ?? "overview";
  useEffect(() => {
    if (build) select(build.id);
  }, [build, select]);

  if (!build) {
    return (
      <Empty
        className="h-full"
        icon={<Trash className="size-5" />}
        title="This build is gone"
        body="It may have been deleted."
        action={
          <Button variant="primary" onClick={() => go({ to: "play" })}>
            Back to Play
          </Button>
        }
      />
    );
  }
  const setTab = (t: BuildTab) => replace({ to: "build", id: build.id, tab: t });

  return (
    <div className="pb-36">
      <Header build={build} />
      <div className="sticky top-0 z-20 border-b border-line bg-void/85 backdrop-blur-xl">
        <div className="mx-auto max-w-[1400px] px-6">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "overview", label: "Overview" },
              { value: "content", label: "Content", badge: updates },
              { value: "worlds", label: "Worlds" },
              { value: "settings", label: "Settings" },
              { value: "backups", label: "Backups" },
            ]}
          />
        </div>
      </div>
      <div className="mx-auto max-w-[1400px] px-8 pt-6">
        <ManagedNotice build={build} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {tab === "overview" && <Overview build={build} onTab={setTab} />}
            {tab === "content" && <ContentTab key={route.q ?? ""} build={build} initialKind={route.contentKind} initialFilter={route.filter} initialQuery={route.q} />}
            {tab === "worlds" && <WorldsTab build={build} />}
            {tab === "settings" && <SettingsTab build={build} />}
            {tab === "backups" && <BackupsTab build={build} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
