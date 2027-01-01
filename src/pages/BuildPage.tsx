import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  Copy,
  Ellipsis,
  FolderOpen,
  Gauge,
  Globe,
  HardDrive,
  Info,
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
import { MotionIcon } from "@/components/ui/MotionIcon";
import { GuildBadge, GuildUpdateButton, GuildUpdateChip, PlayButton, StatusChip } from "@/components/build/BuildBits";
import { native } from "@/backend/tauri";
import { nb } from "@/backend/native";
import { reportLine, updateReason, useGuildUpdate } from "@/lib/guildBuild";
import { ReleaseIcon } from "@/components/guilds/ReleaseArt";
import { useBuildJob } from "@/stores/jobs";
import { deleteBuild, openFolder } from "@/stores/native";
import { useConfirm } from "@/components/servers/Confirm";
import { Cover } from "@/components/ui/Art";
import { Button, HoldButton, IconButton, Spinner } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { LaunchProfileNote } from "@/components/build/LaunchProfileNote";
import { PackOrder } from "@/components/build/PackOrder";
import { Card, Chip, Empty, Glyph, Input, Progress, Segmented, SectionTitle, Stat, Switch, Tabs } from "@/components/ui/kit";
import { GameSettings } from "@/components/build/GameSettings";
import { addFiles, desktopOnly, exportPack, importWorld, type ContentKind as FileKind } from "@/lib/instanceActions";

const FILE_KIND: Record<string, FileKind> = { mod: "mods", resourcepack: "resourcepacks", shader: "shaderpacks", datapack: "datapacks" };
import { HostedBadge, HostWorldButton } from "@/components/build/HostWorld";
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

/** A guild build's banner from the server, laid over the generated cover; gone quietly if it fails. */
function BannerLayer({ src }: { src: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (broken === src) return null;
  return (
    <div className="pointer-events-none absolute inset-0">
      <img src={src} alt="" draggable={false} onError={() => setBroken(src)} className="size-full object-cover opacity-45" />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/55 to-black/10" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 to-transparent" />
    </div>
  );
}

function Header({ build }: { build: Build }) {
  const app = useApp.getState();
  const release = useGuildUpdate(build).release;
  const [confirmNode, ask] = useConfirm();
  return (
    <Cover hues={build.hues} seed={build.id} className="h-[236px] border-b border-line" markClassName="h-[88%] right-[26%] opacity-90" mark={!release?.banner}>
      {release?.banner && <BannerLayer src={release.banner} />}
      {confirmNode}
      <div className="relative mx-auto flex h-full max-w-[1400px] flex-col justify-end px-8 pb-6">
        <div className="mb-2 flex items-center gap-2">
          <StatusChip build={build} />
          <GuildBadge build={build} />
          <GuildUpdateChip build={build} />
          <HostedBadge buildId={build.id} />
        </div>
        <div className="flex items-end justify-between gap-6">
          {release && <ReleaseIcon release={release} size={64} className="mb-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.9)]" />}
          <div className="min-w-0 flex-1">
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
            <div className="-ml-2 mt-1.5">
              <LaunchProfileNote build={build} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PlayButton build={build} size="lg" />
            <Menu
              trigger={({ toggle, open }) => (
                <IconButton label="More" onClick={toggle} active={open} className="size-11 rounded-xl border border-line-2 bg-black/40">
                  <Ellipsis className="size-5" />
                </IconButton>
              )}
              items={[
                { label: "Open folder", icon: <FolderOpen />, onSelect: () => (native ? void openFolder(build.location ?? "") : desktopOnly("Opening folders")) },
                { label: "Back up now", icon: <Archive />, onSelect: () => app.createBackup(build.id, "full") },
                { label: "Export as .zip", hint: "Mods and settings", icon: <ArrowUpRight />, onSelect: () => void exportPack(build, { mods: true, config: true, worlds: false }) },
                { label: "Export with worlds", hint: "Mods, settings and saves", icon: <ArrowUpRight />, onSelect: () => void exportPack(build, { mods: true, config: true, worlds: true }) },
                "sep",
                ...(build.kind === "guild" ? [] : [{ label: "Add mods from disk…", icon: <Plus />, onSelect: () => void addFiles(build, "mods") }]),
                { label: "Add resource packs…", icon: <Plus />, onSelect: () => void addFiles(build, "resourcepacks") },
                { label: "Add shader packs…", icon: <Plus />, onSelect: () => void addFiles(build, "shaderpacks") },
                ...(build.kind === "guild" ? [{ label: "Sync with guild", icon: <RefreshCw />, onSelect: () => app.syncBuild(build.id) }] : []),
                "sep",
                {
                  label: "Delete build…",
                  icon: <Trash />,
                  danger: true,
                  onSelect: async () => {
                    if (!native) return desktopOnly("Deleting builds");
                    const ok = await ask({
                      title: `Delete ${build.name}?`,
                      body: `Its mods, packs, settings and ${build.kind === "guild" ? "guild files" : "installed version"} are removed from this PC (${size(build.sizeMB)}). Worlds aren't deleted: they move to CultForge's deleted-worlds folder. Backups stay.`,
                      confirm: "Delete build",
                      danger: true,
                    });
                    if (ok && (await deleteBuild(build))) go({ to: "play" });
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
  const u = useGuildUpdate(build);
  const job = useBuildJob(build.id);
  const [showFiles, setShowFiles] = useState(false);
  if (build.kind !== "guild") return null;
  const busy = !!job || build.status === "syncing" || build.status === "installing";
  const report = build.guildReport;
  const problems = (report?.failed.length ?? 0) + (report?.unavailable.length ?? 0);
  return (
    <div className={cn("mb-6 overflow-hidden rounded-2xl border", u.needed && !busy ? "border-info/30 bg-info/[0.06]" : "border-line bg-ink-1")}>
      <div className="flex items-center gap-4 p-4">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", u.needed ? "bg-info/15 text-info" : "bg-accent/10 text-accent")}>
          {u.needed ? <RefreshCw className="size-5" /> : <Shield className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            Managed by {guild?.name ?? "your guild"} <Lock className="size-3 text-fg-3" />
            {build.releaseVersion && <span className="font-mono text-[11.5px] font-normal text-fg-3">release {build.releaseVersion}</span>}
          </div>
          <div className="text-[12.5px] text-fg-3">
            {u.needed ? `${updateReason(u)}. Updating fetches only what changed; your worlds and settings stay.` : "Mods and packs follow the guild's release, so you can't add or remove them here. Launch settings are still yours."}
          </div>
        </div>
        {busy ? (
          <Button size="sm" variant="secondary" disabled icon={<Spinner className="size-3.5" />}>
            {build.status === "installing" ? "Installing" : "Working"}
          </Button>
        ) : u.needed ? (
          <GuildUpdateButton build={build} size="sm" className="min-w-0" />
        ) : (
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => sync(build.id)} title="Hash every file, download anything missing or changed">
            Check & repair
          </Button>
        )}
      </div>

      {job && (
        <div className="border-t border-line px-4 py-3" aria-live="polite">
          <div className="mb-2 flex items-center justify-between gap-3 text-[12px]">
            <span className="truncate text-fg-2">{job.detail || "Working…"}</span>
            <span className="shrink-0 font-mono text-fg-3 tabular">{Math.round(job.progress * 100)}%</span>
          </div>
          <Progress value={job.progress} indeterminate={job.indeterminate} />
        </div>
      )}

      {!job && report && (
        <div className="border-t border-line">
          <button
            type="button"
            onClick={() => problems && setShowFiles((v) => !v)}
            className={cn("flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[12px]", problems ? "text-warn hover:bg-warn/[0.05]" : "cursor-default text-fg-3")}
          >
            {problems ? <TriangleExclamationPoint className="size-3.5 shrink-0" /> : <CircleCheck className="size-3.5 shrink-0 text-ok" />}
            <span className="min-w-0 flex-1 truncate">
              {reportLine(report)}
              {report.unavailable.length > 0 && ` · ${report.unavailable.length} unavailable from the guild`}
            </span>
            <span className="shrink-0 text-fg-4">Last run {ago(report.at)}</span>
            {problems > 0 && <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", showFiles && "rotate-180")} />}
          </button>
          <AnimatePresence initial={false}>
            {showFiles && problems > 0 && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                <ul className="max-h-[220px] space-y-1 overflow-y-auto px-4 pb-3">
                  {report.failed.map((f) => (
                    <li key={`${f.path}-${f.reason}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11.5px]">
                      <span className="truncate font-mono text-fg-2" title={f.path}>
                        {f.path || f.name}
                      </span>
                      <span className="text-fg-3">{f.reason}</span>
                    </li>
                  ))}
                  {report.unavailable.map((n) => (
                    <li key={`u-${n}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11.5px]">
                      <span className="truncate text-fg-2">{n}</span>
                      <span className="text-fg-3">The guild lists it, but its server found no download. Tell an officer.</span>
                    </li>
                  ))}
                </ul>
                {report.failed.length > 0 && (
                  <div className="flex justify-end px-4 pb-3">
                    <Button size="xs" variant="secondary" icon={<RefreshCw className="size-3" />} onClick={() => sync(build.id)}>
                      Retry {report.failed.length === 1 ? "this file" : `these ${report.failed.length} files`}
                    </Button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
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
    ...(updates ? [{ tone: "info" as const, text: `${plural(updates, "update")} available.`, action: { label: "Review", run: () => onTab("content") } }] : []),
    ...(disabled ? [{ tone: "info" as const, text: `${plural(disabled, "item")} turned off.` }] : []),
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
              <IconButton label="More" size="sm" onClick={t} active={open} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [[data-open=true]>&]:opacity-100">
                <Ellipsis className="size-4" />
              </IconButton>
            )}
            items={[
              { label: "View in Store", icon: <ArrowUpRight />, disabled: !item.projectId, onSelect: () => go({ to: "store", q: item.name }) },
              { label: "Show in folder", icon: <FolderOpen />, onSelect: () => (native ? void nb.openSubdir(item.buildId, FILE_KIND[item.kind]).catch(() => {}) : desktopOnly("Opening folders")) },
            ]}
          />
        )}
        {item.kind === "datapack" ? (
          <span className="mr-1 text-[11px] text-fg-4" title="Data packs load per world. Servers load their own; for a single-player world, add it from Create World → More → Data Packs, or put it in the world's datapacks folder.">
            Per world
          </span>
        ) : locked && item.kind === "mod" ? (
          <Lock className="mr-2 size-3.5 text-fg-4" />
        ) : (
          // Packs are only switched on in options.txt (the player's own), so guild builds can switch them too.
          <Switch checked={item.enabled} onChange={() => toggle(item.id)} label={`Enable ${item.name}`} />
        )}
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
          ]}
        />
        {!locked && updates.length > 0 && (
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => update(updates.map((u) => u.id))}>
            Update all
          </Button>
        )}
        {(!locked || kind === "resourcepack" || kind === "shader") && (
          <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => void addFiles(build, FILE_KIND[kind === "all" ? "mod" : kind] ?? "mods")}>
            From file
          </Button>
        )}
        {!locked && (
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => go({ to: "store", target: build.id, kind: kind === "all" ? "mod" : kind })}>
            Add content
          </Button>
        )}
      </div>
      {(kind === "all" || kind === "resourcepack") && <PackOrder buildId={build.id} />}
      {(kind === "all" || kind === "datapack") && items.some((c) => c.kind === "datapack") && (
        <p className="mb-3 flex items-start gap-2 text-[12px] leading-relaxed text-fg-3">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          {locked ? "The guild's data packs run on its servers. " : ""}Minecraft doesn't load the datapacks folder on its own: for a single-player world, add them in Create World → More → Data Packs (drag the files in), or copy them into that world's datapacks folder.
        </p>
      )}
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
  const mismatch = !!w.version && w.version !== build.mc;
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
        <button type="button" disabled={!w.seed} title={w.seed ? "Copy the seed" : undefined} onClick={() => copy(w.seed, "Seed copied")} className="mt-3 flex w-full items-center gap-2 rounded-lg border border-line bg-ink-2 px-2.5 py-1.5 font-mono text-[11.5px] text-fg-3 enabled:hover:text-fg-2">
          <Globe className="size-3.5" /> {w.seed ? `Seed ${w.seed}` : "Seed not readable"}
          <Copy className="ml-auto size-3" />
        </button>
        <div className="mt-3 flex gap-1.5">
          <Button size="xs" variant="ghost" icon={<Archive className="size-3" />} onClick={() => backup(build.id, "worlds")}>
            Back up
          </Button>
          <Button size="xs" variant="ghost" icon={<FolderOpen className="size-3" />} onClick={() => (native ? void nb.openSubdir(build.id, "saves").catch(() => {}) : desktopOnly("Opening folders"))}>
            Folder
          </Button>
          <HostWorldButton build={build} world={w} />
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
          <Menu
            align="end"
            trigger={({ toggle }) => (
              <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={toggle}>
                Import world
              </Button>
            )}
            items={[
              { label: "From a folder…", icon: <FolderOpen />, onSelect: () => void importWorld(build, "folder") },
              { label: "From a .zip…", icon: <Archive />, onSelect: () => void importWorld(build, "zip") },
            ]}
          />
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
          <Empty art={<MotionIcon name="moon" size={88} />} title="No worlds yet" body="Play once and your singleplayer worlds show up here." />
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ settings */

function SettingsTab({ build }: { build: Build }) {
  return <GameSettings build={build} />;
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
              {bk.scope === "worlds" ? (
                <span className="text-[11.5px] text-fg-3" title="Restoring replaces the whole build folder, so only full backups can be restored here. The worlds are inside the zip.">
                  Copy worlds from the zip
                </span>
              ) : (
              <HoldButton size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onConfirm={() => restore(bk.id)} title="Hold to restore">
                Hold to restore
              </HoldButton>
              )}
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
      <div className="sticky top-0 z-20 border-b border-line bg-void/85">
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
