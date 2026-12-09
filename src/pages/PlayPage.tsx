import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, ArrowUpRight, Copy, Ellipsis, FolderOpen, Lock, Plus, RefreshCw, Search, Settings, Shield, Star, Trash } from "lucide-react";
import { GuildBadge, GuildUpdateChip, PlayButton, StatusChip } from "@/components/build/BuildBits";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, Chip, Dot, Empty, Input, Segmented } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import { native } from "@/backend/tauri";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { useGuildUpdate } from "@/lib/guildBuild";
import { ago, hours, LOADER_LABEL, plural } from "@/lib/format";
import { useHotkey } from "@/lib/hooks";
import { sortBuilds, useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { useBuildJob } from "@/stores/jobs";
import { openFolder } from "@/stores/native";
import { go } from "@/stores/nav";
import { launch } from "@/stores/session";
import { toast, useUi } from "@/stores/ui";

/* ---------------------------------------------------------------------- hero */

export function BuildMenu({ build, className }: { build: Build; className?: string }) {
  const app = useApp.getState();
  return (
    <Menu
      trigger={({ toggle, open }) => (
        <IconButton label="More" onClick={toggle} active={open} className={cn("size-11 rounded-xl border border-line-2 bg-black/40 backdrop-blur", className)}>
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
    <div className="mt-3 flex max-w-[640px] items-center gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-[12.5px] text-fg-2 backdrop-blur">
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
          <div className="flex h-full flex-col justify-end p-8">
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
              <Button size="xl" variant="outline" className="border-line-2 bg-black/40 px-5 backdrop-blur" icon={<Settings className="size-4" />} onClick={() => go({ to: "build", id: build.id })}>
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

function BuildCard({ build, selected, onSelect }: { build: Build; selected: boolean; onSelect: () => void }) {
  const job = useBuildJob(build.id);
  const update = useGuildUpdate(build);
  return (
    <motion.button
      layout
      type="button"
      onClick={onSelect}
      onDoubleClick={() => launch(build.id)}
      title="Double-click to play"
      className={cn(
        "group relative w-full overflow-hidden rounded-2xl border text-left transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5",
        selected ? "border-accent/70 shadow-[0_0_0_1px_var(--a),0_20px_50px_-20px_var(--a)]" : "border-line hover:border-line-2",
      )}
    >
      <Cover hues={build.hues} seed={build.id} className="h-[104px]" markClassName="h-[110%] right-[2%]">
        <div className="flex h-full items-start justify-between p-2.5">
          {build.kind === "guild" ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-full border border-white/15 bg-black/55 px-1.5 text-[10.5px] font-medium text-fg-2 backdrop-blur" title="Managed by the guild: mods are locked">
              <Shield className="size-2.5" /> Guild <Lock className="size-2.5 opacity-70" />
            </span>
          ) : (
            <span />
          )}
          {update.needed && !job && (
            <span className="inline-flex h-5 items-center rounded-full border border-info/40 bg-info/20 px-1.5 text-[10.5px] font-semibold text-info backdrop-blur">Update</span>
          )}
        </div>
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

type Filter = "all" | "personal" | "guild" | "favorites";

function Library({ builds, selectedId }: { builds: Build[]; selectedId: string }) {
  const select = useApp((s) => s.select);
  const openModal = useUi((s) => s.openModal);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  useHotkey("/", () => search.current?.focus());
  const shown = builds
    .filter((b) => (filter === "guild" ? b.kind === "guild" : filter === "personal" ? b.kind === "local" : filter === "favorites" ? b.favorite : true))
    .filter((b) => !q || `${b.name} ${b.mc} ${b.loader}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-[15px] font-semibold tracking-tight">Your builds</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-3">Click to select, double-click to play.</p>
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
        <Input ref={search} icon={<Search className="size-3.5" />} placeholder="Find a build" value={q} onChange={(e) => setQ(e.target.value)} right={<Kbd>/</Kbd>} wrapClassName="w-[210px] h-8" />
        <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => openModal("new-build")}>
          New build <Kbd className="ml-1">Ctrl N</Kbd>
        </Button>
      </div>
      {shown.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {shown.map((b) => (
            <BuildCard key={b.id} build={b} selected={b.id === selectedId} onSelect={() => select(b.id)} />
          ))}
          {filter !== "guild" && !q && (
            <button
              type="button"
              onClick={() => openModal("new-build")}
              className="flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 text-fg-3 transition-colors hover:border-accent/50 hover:bg-accent/[0.04] hover:text-fg"
            >
              <span className="grid size-10 place-items-center rounded-xl border border-line-2 bg-ink-2">
                <Plus className="size-5" />
              </span>
              <span className="text-[12.5px] font-medium">New build</span>
            </button>
          )}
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

/* ---------------------------------------------------------------------- page */

export function PlayPage() {
  const builds = useApp((s) => s.builds);
  const selectedId = useApp((s) => s.selectedId);
  const sorted = useMemo(() => sortBuilds(builds), [builds]);
  const build = builds.find((b) => b.id === selectedId) ?? sorted[0];

  return (
    <div className="mx-auto max-w-[1480px] space-y-7 px-8 pb-36 pt-7">
      {build ? (
        <Hero build={build} />
      ) : (
        <Card className="grid h-[300px] place-items-center">
          <Button variant="primary" size="lg" icon={<Plus className="size-4" />} onClick={() => useUi.getState().openModal("new-build")}>
            Create your first build
          </Button>
        </Card>
      )}
      <Library builds={sorted} selectedId={build?.id ?? ""} />
    </div>
  );
}
