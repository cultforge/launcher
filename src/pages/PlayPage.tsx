import { useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronRight,
  Copy,
  Ellipsis,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  Image,
  LayoutGrid,
  List,
  Lock,
  Palette,
  Pencil,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Star,
  Sun,
  Trash,
} from "lucide-react";
import { GuildBadge, GuildUpdateChip, PlayButton, StatusChip } from "@/components/build/BuildBits";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, AvatarStack, Card, Chip, Dot, Empty, Input, Segmented } from "@/components/ui/kit";
import { LobbyWidget } from "@/components/lobby/LobbyWidget";
import { BuildSwitchStrip, ChallengesWidget, RecentDownloadsWidget } from "@/components/home/Mx03Widgets";
import { Menu } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import { native } from "@/backend/tauri";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { useGuildUpdate } from "@/lib/guildBuild";
import { ago, hours, LOADER_LABEL, plural } from "@/lib/format";
import { useHotkey } from "@/lib/hooks";
import { sortBuilds, useApp } from "@/stores/app";
import { sectionsFor, sortWith, useBuildGroups, type LibraryView, type Section } from "@/stores/buildGroups";
import { useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { openFolder } from "@/stores/native";
import { go } from "@/stores/nav";
import { launch } from "@/stores/session";
import { useSocial } from "@/stores/social";
import { toast, useUi } from "@/stores/ui";

/* ---------------------------------------------------------------------- hero */

export function BuildMenu({ build, className }: { build: Build; className?: string }) {
  const app = useApp.getState();
  const groups = useBuildGroups((s) => s.groups);
  const inGroup = groups.find((g) => g.buildIds.includes(build.id));
  const groupItems = [
    ...groups
      .filter((g) => g.id !== inGroup?.id)
      .slice(0, 6)
      .map((g) => ({ label: `Move to ${g.name}`, icon: <FolderInput />, onSelect: () => useBuildGroups.getState().moveBuild(build.id, g.id) })),
    ...(inGroup ? [{ label: `Remove from ${inGroup.name}`, icon: <FolderInput />, onSelect: () => useBuildGroups.getState().moveBuild(build.id, null) }] : []),
    { label: "New group with this build", icon: <FolderPlus />, onSelect: () => useBuildGroups.getState().createGroup(build.name.split(" ")[0] || "New group", [build.id]) },
  ];
  return (
    <Menu
      trigger={({ toggle, open }) => (
        <IconButton label="More" onClick={toggle} active={open} className={cn("size-11 rounded-xl border border-line-2 bg-black/40", className)}>
          <Ellipsis className="size-5" />
        </IconButton>
      )}
      items={[
        { label: "Open build", icon: <ArrowUpRight />, onSelect: () => go({ to: "build", id: build.id }) },
        {
          label: "Open folder",
          icon: <FolderOpen />,
          onSelect: () => (native && build.location ? void openFolder(build.location) : toast({ title: "Opened instance folder", body: `instances/${build.id}` })),
        },
        { label: "Back up now", icon: <Archive />, onSelect: () => app.createBackup(build.id, "full") },
        { label: "Duplicate", icon: <Copy />, hint: build.kind === "guild" ? "Makes a personal copy you can edit" : undefined, onSelect: () => app.duplicateBuild(build.id) },
        "sep",
        ...groupItems,
        ...(build.kind === "guild" ? [{ label: "Check & repair", icon: <RefreshCw />, hint: "Compare files with the guild release", onSelect: () => app.syncBuild(build.id) }] : []),
        "sep",
        { label: "Delete build", icon: <Trash />, danger: true, onSelect: () => app.deleteBuild(build.id) },
      ]}
    />
  );
}

/** Guild builds: who manages it, what that means, and whether an update is waiting. */
function ManagedLine({ build }: { build: Build }) {
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === build.guildId));
  if (build.kind !== "guild") return null;
  return (
    <div className="mt-3 flex max-w-[640px] items-center gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-[12.5px] text-fg-2">
      <Lock className="size-3.5 shrink-0 text-fg-3" />
      <span>
        Managed by <span className="font-medium text-fg">{guild?.name ?? "your guild"}</span>. Its mods come from the guild, so you can't add or remove them here.
      </span>
    </div>
  );
}

function Hero({ build }: { build: Build }) {
  const mods = useApp((s) => s.content.reduce((a, c) => a + (c.buildId === build.id && c.kind === "mod" ? 1 : 0), 0));
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.section
        key={build.id}
        initial={{ opacity: 0, scale: 0.99 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="relative overflow-hidden rounded-[28px] border border-line"
      >
        <Cover hues={build.hues} seed={build.id} className="h-[360px]" markClassName="h-[92%] right-[5%]">
          <div className="relative flex h-full flex-col justify-end p-8">
            <BuildSwitchStrip current={build} className="absolute left-8 top-7" />
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusChip build={build} />
              <GuildBadge build={build} />
              <GuildUpdateChip build={build} />
              {build.tags
                .filter((t) => t !== "Guild")
                .map((t) => (
                  <Chip key={t}>{t}</Chip>
                ))}
            </div>
            <div className="flex items-center gap-3">
              <h1 className="text-[52px] font-semibold leading-none tracking-[-0.035em]">{build.name}</h1>
              <button
                type="button"
                aria-label={build.favorite ? "Unfavorite" : "Favorite"}
                onClick={() => toggleFavorite(build.id)}
                className={cn("mt-2 grid size-9 place-items-center rounded-full transition-colors hover:bg-white/10", build.favorite ? "text-accent" : "text-fg-3")}
              >
                <Star className={cn("size-5", build.favorite && "fill-current")} />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-2">
              <span>
                {LOADER_LABEL[build.loader]} {build.loader !== "vanilla" && <span className="font-mono text-fg-3">{build.loaderVersion}</span>}
              </span>
              <span className="text-fg-4">·</span>
              <span>
                Minecraft <span className="font-mono">{build.mc}</span>
              </span>
              {build.releaseVersion && (
                <>
                  <span className="text-fg-4">·</span>
                  <span>
                    Release <span className="font-mono">{build.releaseVersion}</span>
                  </span>
                </>
              )}
              <span className="text-fg-4">·</span>
              <span>{plural(mods, "mod")}</span>
              <span className="text-fg-4">·</span>
              <span>{hours(build.playtimeMin)} played</span>
              <span className="text-fg-4">·</span>
              <span>Last played {ago(build.lastPlayed).toLowerCase()}</span>
            </div>
            <ManagedLine build={build} />
            <div className="mt-5 flex items-center gap-2.5">
              <PlayButton build={build} />
              <Button size="xl" variant="outline" className="border-line-2 bg-black/40 px-5" icon={<Settings className="size-4" />} onClick={() => go({ to: "build", id: build.id })}>
                Manage
              </Button>
              <BuildMenu build={build} className="size-14 rounded-2xl" />
            </div>
          </div>
        </Cover>
      </motion.section>
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------- library */

function useDragBuild() {
  return {
    draggable: true,
    onDragStart: (id: string) => (e: DragEvent) => {
      e.dataTransfer.setData("application/x-cf-build", id);
      e.dataTransfer.effectAllowed = "move";
    },
  };
}

function BuildCard({ build, selected, onSelect }: { build: Build; selected: boolean; onSelect: () => void }) {
  const job = useBuildJob(build.id);
  const update = useGuildUpdate(build);
  const drag = useDragBuild();
  return (
    <motion.button
      layout="position"
      type="button"
      onClick={onSelect}
      onDoubleClick={() => launch(build.id)}
      draggable={drag.draggable}
      onDragStartCapture={drag.onDragStart(build.id)}
      title="Double-click to play · drag onto a group"
      className={cn(
        "group relative w-full overflow-hidden rounded-2xl border text-left transition-[border-color,transform] duration-200 hover:-translate-y-0.5",
        selected ? "border-accent/70 ring-1 ring-accent/60" : "border-line hover:border-line-2",
      )}
    >
      <Cover hues={build.hues} seed={build.id} className="h-[104px]" markClassName="h-[110%] right-[2%]">
        <div className="flex h-full items-start justify-between p-2.5">
          {build.kind === "guild" ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-full border border-white/15 bg-black/55 px-1.5 text-[10.5px] font-medium text-fg-2" title="Managed by the guild: mods are locked">
              <Shield className="size-2.5" /> Guild <Lock className="size-2.5 opacity-70" />
            </span>
          ) : (
            <span />
          )}
          {update.needed && !job && (
            <span className="inline-flex h-5 items-center rounded-full border border-info/40 bg-info/20 px-1.5 text-[10.5px] font-semibold text-info">Update</span>
          )}
        </div>
        <span
          role="button"
          tabIndex={-1}
          aria-label={`Play ${build.name}`}
          onClick={(e) => {
            e.stopPropagation();
            launch(build.id);
          }}
          className="absolute bottom-2.5 right-2.5 grid size-9 translate-y-1 place-items-center rounded-full bg-accent text-accent-fg opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-y-0 group-hover:opacity-100"
        >
          <Play className="size-4 fill-current" />
        </span>
      </Cover>
      <div className="bg-ink-1 p-3.5">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-semibold">{build.name}</span>
          {build.favorite && <Star className="size-3 shrink-0 fill-accent text-accent" />}
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-fg-3">
          <Dot tone={update.needed ? "info" : build.status === "ready" ? "ok" : build.status === "update" ? "info" : build.status === "drift" ? "warn" : "accent"} pulse={!!job} />
          <span className="truncate">
            {LOADER_LABEL[build.loader]} {build.mc} · {job ? `${Math.round(job.progress * 100)}%` : ago(build.lastPlayed)}
          </span>
        </div>
      </div>
      {job && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${job.progress * 100}%` }} />
        </div>
      )}
    </motion.button>
  );
}

function BuildRow({ build, selected, onSelect }: { build: Build; selected: boolean; onSelect: () => void }) {
  const job = useBuildJob(build.id);
  const update = useGuildUpdate(build);
  const drag = useDragBuild();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
      onDoubleClick={() => launch(build.id)}
      draggable={drag.draggable}
      onDragStartCapture={drag.onDragStart(build.id)}
      className={cn(
        "group grid cursor-default grid-cols-[44px_minmax(0,1.6fr)_minmax(0,1fr)_90px_110px_40px] items-center gap-3 rounded-xl border px-2.5 py-2 transition-colors",
        selected ? "border-accent/60 bg-accent/[0.06]" : "border-transparent hover:border-line hover:bg-white/[0.02]",
      )}
    >
      <Cover hues={build.hues} seed={build.id} className="size-11 rounded-lg" mark={false} fade={false} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-semibold">{build.name}</span>
          {build.favorite && <Star className="size-3 shrink-0 fill-accent text-accent" />}
          {build.kind === "guild" && <Shield className="size-3 shrink-0 text-fg-3" />}
          {update.needed && !job && <span className="rounded-full bg-info/15 px-1.5 text-[10px] font-semibold text-info">Update</span>}
        </div>
        <div className="truncate text-[11.5px] text-fg-3">{job ? `${job.title} · ${Math.round(job.progress * 100)}%` : build.tags.filter((t) => t !== "Guild").join(" · ") || "No tags"}</div>
      </div>
      <div className="truncate text-[12px] text-fg-2">
        {LOADER_LABEL[build.loader]} <span className="font-mono text-fg-3">{build.mc}</span>
      </div>
      <div className="text-[12px] text-fg-3 tabular">{hours(build.playtimeMin)}</div>
      <div className="text-[12px] text-fg-3">{ago(build.lastPlayed)}</div>
      <IconButton
        label={`Play ${build.name}`}
        onClick={(e) => {
          e.stopPropagation();
          launch(build.id);
        }}
        className="size-8 rounded-full bg-accent/0 text-fg-3 group-hover:bg-accent group-hover:text-accent-fg"
      >
        <Play className="size-3.5 fill-current" />
      </IconButton>
    </div>
  );
}

const HUE_CHOICES = [268, 200, 150, 90, 30, 0, 330, 240];

function SectionHeader({ section, collapsed, editing, setEditing }: { section: Section; collapsed: boolean; editing: boolean; setEditing: (v: boolean) => void }) {
  const g = useBuildGroups();
  const group = section.group;
  const [name, setName] = useState(section.title);
  const index = group ? g.groups.findIndex((x) => x.id === group.id) : -1;
  return (
    <div className="group/h flex h-8 items-center gap-2">
      <button type="button" onClick={() => g.toggleCollapsed(section.key)} className="flex min-w-0 items-center gap-2 text-left" aria-expanded={!collapsed}>
        <ChevronRight className={cn("size-3.5 shrink-0 text-fg-3 transition-transform", !collapsed && "rotate-90")} />
        {section.hue !== undefined && <span className="size-2.5 shrink-0 rounded-[4px]" style={{ background: `hsl(${section.hue} 85% 62%)` }} />}
        {editing && group ? null : <span className="truncate text-[13px] font-semibold tracking-tight">{section.title}</span>}
      </button>
      {editing && group && (
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            g.renameGroup(group.id, name);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditing(false);
          }}
          className="h-7 w-48 rounded-lg border border-accent/60 bg-ink-2 px-2 text-[13px] font-semibold outline-none"
        />
      )}
      <span className="text-[11.5px] text-fg-4 tabular">{section.builds.length}</span>
      <span className="h-px flex-1 bg-line" />
      {group && (
        <Menu
          width={200}
          trigger={({ toggle, open }) => (
            <IconButton label="Group options" onClick={toggle} active={open} className={cn("size-7", !open && "opacity-0 group-hover/h:opacity-100")}>
              <Ellipsis className="size-4" />
            </IconButton>
          )}
          items={[
            { label: "Rename", icon: <Pencil />, onSelect: () => setEditing(true) },
            { label: "Change colour", icon: <Palette />, onSelect: () => g.recolorGroup(group.id, HUE_CHOICES[(HUE_CHOICES.indexOf(group.hue) + 1) % HUE_CHOICES.length]) },
            { label: "Move up", icon: <ArrowUp />, disabled: index <= 0, onSelect: () => g.moveGroup(group.id, -1) },
            { label: "Move down", icon: <ArrowDown />, disabled: index >= g.groups.length - 1, onSelect: () => g.moveGroup(group.id, 1) },
            "sep",
            { label: "Delete group", icon: <Trash />, danger: true, hint: "Builds stay; they move to Not in a group", onSelect: () => g.deleteGroup(group.id) },
          ]}
        />
      )}
    </div>
  );
}

function SectionBlock({ section, selectedId, view, droppable, editing, setEditing }: { section: Section; selectedId: string; view: LibraryView; droppable: boolean; editing: boolean; setEditing: (v: boolean) => void }) {
  const select = useApp((s) => s.select);
  const collapsed = useBuildGroups((s) => s.collapsed.includes(section.key));
  const moveBuild = useBuildGroups((s) => s.moveBuild);
  const [over, setOver] = useState(false);
  const dropProps = droppable
    ? {
        onDragOver: (e: DragEvent) => {
          if (!e.dataTransfer.types.includes("application/x-cf-build")) return;
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: DragEvent) => {
          const id = e.dataTransfer.getData("application/x-cf-build");
          setOver(false);
          if (id) moveBuild(id, section.group?.id ?? null);
        },
      }
    : {};
  return (
    <div {...dropProps} className={cn("rounded-2xl transition-[background-color,box-shadow]", over && "bg-accent/[0.05] ring-1 ring-accent/40")}>
      <SectionHeader section={section} collapsed={collapsed} editing={editing} setEditing={setEditing} />
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="pb-2 pt-2">
              {section.builds.length === 0 ? (
                <div className="grid h-20 place-items-center rounded-2xl border border-dashed border-line-2 text-[12px] text-fg-4">Drag builds here</div>
              ) : view === "grid" ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
                  {section.builds.map((b) => (
                    <BuildCard key={b.id} build={b} selected={b.id === selectedId} onSelect={() => select(b.id)} />
                  ))}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {section.builds.map((b) => (
                    <BuildRow key={b.id} build={b} selected={b.id === selectedId} onSelect={() => select(b.id)} />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type Filter = "all" | "personal" | "guild" | "favorites";

function Library({ builds, selectedId }: { builds: Build[]; selectedId: string }) {
  const openModal = useUi((s) => s.openModal);
  const g = useBuildGroups();
  const guilds = useGuilds((s) => s.guilds);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useHotkey("/", () => search.current?.focus());
  const shown = useMemo(
    () =>
      sortWith(
        builds
          .filter((b) => (filter === "guild" ? b.kind === "guild" : filter === "personal" ? b.kind === "local" : filter === "favorites" ? b.favorite : true))
          .filter((b) => !q || `${b.name} ${b.mc} ${b.loader} ${b.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())),
        g.sortBy,
      ),
    [builds, filter, q, g.sortBy],
  );
  const sections = useMemo(
    () => sectionsFor(shown, g.groupBy, g.groups, (id) => guilds.find((x) => x.id === id)?.name ?? "Guild"),
    [shown, g.groupBy, g.groups, guilds],
  );
  const visible = q || filter !== "all" ? sections.filter((s) => s.builds.length) : sections;
  const newGroup = () => {
    const id = g.createGroup("New group", selectedId && g.groupBy === "custom" && !g.groups.some((x) => x.buildIds.includes(selectedId)) ? [selectedId] : []);
    g.set({ groupBy: "custom" });
    setEditing(id);
  };
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <div className="mr-auto">
          <h2 className="text-[15px] font-semibold tracking-tight">Your builds</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-3">Click to select, double-click to play, drag onto a group to file it.</p>
        </div>
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: builds.length },
            { value: "personal", label: "Personal", count: builds.filter((b) => b.kind === "local").length },
            { value: "guild", label: "Guild", count: builds.filter((b) => b.kind === "guild").length },
            { value: "favorites", label: "Favorites", count: builds.filter((b) => b.favorite).length },
          ]}
        />
        <Input ref={search} icon={<Search className="size-3.5" />} placeholder="Find a build" value={q} onChange={(e) => setQ(e.target.value)} right={<Kbd>/</Kbd>} wrapClassName="w-[200px] h-8" />
        <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => openModal("new-build")}>
          New build
        </Button>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-ink-1 px-2 py-1.5">
        <span className="pl-1 text-[11.5px] text-fg-4">Group</span>
        <Segmented
          size="sm"
          value={g.groupBy}
          onChange={(v) => g.set({ groupBy: v })}
          options={[
            { value: "custom", label: "My groups" },
            { value: "loader", label: "Loader" },
            { value: "version", label: "Version" },
            { value: "source", label: "Source" },
            { value: "none", label: "None" },
          ]}
        />
        <span className="ml-2 text-[11.5px] text-fg-4">Sort</span>
        <Segmented
          size="sm"
          value={g.sortBy}
          onChange={(v) => g.set({ sortBy: v })}
          options={[
            { value: "recent", label: "Recent" },
            { value: "name", label: "Name" },
            { value: "playtime", label: "Playtime" },
            { value: "created", label: "Newest" },
          ]}
        />
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" icon={<FolderPlus className="size-3.5" />} onClick={newGroup}>
            New group
          </Button>
          <IconButton label="Grid" active={g.view === "grid"} onClick={() => g.set({ view: "grid" })} className="size-7">
            <LayoutGrid className="size-3.5" />
          </IconButton>
          <IconButton label="List" active={g.view === "list"} onClick={() => g.set({ view: "list" })} className="size-7">
            <List className="size-3.5" />
          </IconButton>
        </div>
      </div>
      {shown.length ? (
        <div className="space-y-2">
          {visible.map((s) => (
            <SectionBlock
              key={s.key}
              section={s}
              selectedId={selectedId}
              view={g.view}
              droppable={g.groupBy === "custom"}
              editing={editing === s.key}
              setEditing={(v) => setEditing(v ? s.key : null)}
            />
          ))}
        </div>
      ) : (
        <Card>
          <Empty
            icon={filter === "guild" ? <Shield className="size-5" /> : <Search className="size-5" />}
            title={q ? `No build matches "${q}"` : filter === "guild" ? "No guild builds yet" : filter === "favorites" ? "No favorites yet" : "No builds yet"}
            body={filter === "guild" ? "Install one from your guild's Builds page. It stays in sync with the guild." : undefined}
            action={
              filter === "guild" ? (
                <Button size="sm" variant="primary" onClick={() => go({ to: "guilds", tab: "builds" })}>
                  Open guild builds
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ insights */

const DAY = 86_400_000;

function ActivityCard({ build }: { build: Build }) {
  const sessions = useApp((s) => s.sessions);
  const days = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = today.getTime() - 13 * DAY;
    const arr = Array.from({ length: 14 }, () => 0);
    for (const s of sessions) {
      if (s.buildId !== build.id || s.startedAt < start) continue;
      arr[Math.min(13, Math.floor((s.startedAt - start) / DAY))] += s.minutes;
    }
    return arr;
  }, [sessions, build.id]);
  const max = Math.max(30, ...days);
  const total = days.reduce((a, b) => a + b, 0);
  const count = sessions.filter((s) => s.buildId === build.id).length;
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-[12.5px] font-semibold">Last two weeks</span>
        <span className="text-[11.5px] text-fg-4 tabular">{hours(total)}</span>
      </div>
      <div className="mt-3 flex h-16 items-end gap-1" role="img" aria-label={`Playtime per day for the last 14 days, ${hours(total)} in total`}>
        {days.map((m, i) => (
          <div key={i} className="flex h-full flex-1 flex-col justify-end overflow-hidden rounded-[3px] bg-white/[0.06]" title={`${new Date(Date.now() - (13 - i) * DAY).toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}: ${hours(m)}`}>
            <div className="w-full rounded-[3px] bg-accent" style={{ height: `${(m / max) * 100}%`, opacity: m ? 0.9 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <MiniStat label="Sessions" value={count} />
        <MiniStat label="Total" value={hours(build.playtimeMin)} />
        <MiniStat label="Avg" value={count ? hours(Math.round(build.playtimeMin / count)) : "–"} />
      </div>
    </Card>
  );
}

function MiniStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg bg-white/[0.03] py-1.5">
      <div className="text-[13px] font-semibold tabular">{value}</div>
      <div className="text-[10.5px] text-fg-4">{label}</div>
    </div>
  );
}

function ContentCard({ build }: { build: Build }) {
  const content = useApp((s) => s.content);
  const backups = useApp((s) => s.backups);
  const mine = content.filter((c) => c.buildId === build.id);
  const by = (k: string) => mine.filter((c) => c.kind === k).length;
  const updates = mine.filter((c) => c.update).length;
  const last = backups.filter((b) => b.buildId === build.id).sort((a, b) => b.createdAt - a.createdAt)[0];
  const rows: [ReactNode, string, number | string, () => void][] = [
    [<Puzzle key="m" className="size-3.5" />, "Mods", by("mod"), () => go({ to: "build", id: build.id, tab: "content" })],
    [<Image key="r" className="size-3.5" />, "Resource packs", by("resourcepack"), () => go({ to: "build", id: build.id, tab: "content" })],
    [<Sun key="s" className="size-3.5" />, "Shaders", by("shader"), () => go({ to: "build", id: build.id, tab: "content" })],
    [<Archive key="b" className="size-3.5" />, "Last backup", last ? ago(last.createdAt) : "Never", () => go({ to: "build", id: build.id, tab: "backups" })],
  ];
  return (
    <Card className="p-2">
      <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
        <span className="text-[12.5px] font-semibold">In this build</span>
        {updates > 0 && <span className="rounded-full bg-info/15 px-2 text-[10.5px] font-semibold text-info">{plural(updates, "update")}</span>}
      </div>
      {rows.map(([icon, label, value, onClick]) => (
        <button key={label} type="button" onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-white/[0.04]">
          <span className="text-fg-3">{icon}</span>
          <span className="flex-1 text-fg-2">{label}</span>
          <span className="text-fg tabular">{value}</span>
        </button>
      ))}
    </Card>
  );
}

function WorldsCard({ build }: { build: Build }) {
  const worlds = useApp((s) => s.worlds);
  const list = worlds.filter((w) => w.buildId === build.id).sort((a, b) => b.lastPlayed - a.lastPlayed);
  return (
    <Card className="p-2">
      <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
        <span className="text-[12.5px] font-semibold">Worlds</span>
        <button type="button" onClick={() => go({ to: "build", id: build.id, tab: "worlds" })} className="text-[11.5px] text-fg-3 hover:text-fg">
          All {list.length}
        </button>
      </div>
      {list.length === 0 ? (
        <div className="px-2 pb-2 text-[12px] text-fg-4">No worlds yet. Create one in game.</div>
      ) : (
        list.slice(0, 4).map((w) => (
          <button key={w.id} type="button" onClick={() => go({ to: "build", id: build.id, tab: "worlds" })} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.04]">
            <span className="grid size-7 shrink-0 place-items-center rounded-md" style={{ background: `hsl(${w.hue} 60% 30%)` }}>
              <Globe className="size-3.5 text-white/80" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px]">{w.name}</span>
              <span className="block truncate text-[10.5px] text-fg-4">
                {w.mode} · {ago(w.lastPlayed)}
              </span>
            </span>
          </button>
        ))
      )}
    </Card>
  );
}

function FriendsHereCard({ build }: { build: Build }) {
  const friends = useSocial((s) => s.friends);
  const here = friends.filter((f) => f.presence === "playing" && f.activity?.buildName === build.name);
  const online = friends.filter((f) => f.presence !== "offline");
  return (
    <Card className="p-3">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-semibold">Friends</span>
        <button type="button" onClick={() => go({ to: "friends" })} className="text-[11.5px] text-fg-3 hover:text-fg">
          {online.length} online
        </button>
      </div>
      {here.length ? (
        <div className="mt-2 space-y-1.5">
          {here.slice(0, 3).map((f) => (
            <div key={f.id} className="flex items-center gap-2 text-[12px]">
              <Avatar name={f.name} hue={f.hue} src={f.avatar} size={22} presence={f.presence} />
              <span className="truncate">{f.name}</span>
              <span className="ml-auto truncate text-[11px] text-fg-4">{f.activity?.server ?? "Singleplayer"}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-2">
          <AvatarStack people={online.slice(0, 6)} size={22} />
          <span className="text-[11.5px] text-fg-4">{online.length ? `None on ${build.name} right now` : "Nobody online"}</span>
        </div>
      )}
    </Card>
  );
}

/** Widgets about the selected build; a right column on wide windows, a row of cards otherwise. */
function Insights({ build, wide }: { build: Build; wide?: boolean }) {
  return (
    <div className={cn(wide ? "space-y-3" : "grid gap-3 md:grid-cols-2 xl:grid-cols-4")}>
      <ActivityCard build={build} />
      <ContentCard build={build} />
      <WorldsCard build={build} />
      <FriendsHereCard build={build} />
      {wide && <LobbyWidget />}
    </div>
  );
}

/* ---------------------------------------------------------------------- page */

export function PlayPage() {
  const builds = useApp((s) => s.builds);
  const selectedId = useApp((s) => s.selectedId);
  const sorted = useMemo(() => sortBuilds(builds), [builds]);
  const build = builds.find((b) => b.id === selectedId) ?? sorted[0];

  return (
    <div className="mx-auto grid max-w-[2200px] gap-6 px-8 pb-36 pt-7 min-[1700px]:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-7">
        {build ? (
          <Hero build={build} />
        ) : (
          <Card className="grid h-[300px] place-items-center">
            <Button variant="primary" size="lg" icon={<Plus className="size-4" />} onClick={() => useUi.getState().openModal("new-build")}>
              Create your first build
            </Button>
          </Card>
        )}
        {build && (
          <div className="min-[1700px]:hidden">
            <Insights build={build} />
          </div>
        )}
        <Library builds={sorted} selectedId={build?.id ?? ""} />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <ChallengesWidget columns />
          <RecentDownloadsWidget />
        </div>
      </div>
      {build && (
        <aside className="hidden min-[1700px]:block">
          <div className="sticky top-7">
            <Insights build={build} wide />
          </div>
        </aside>
      )}
    </div>
  );
}
