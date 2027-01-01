/**
 * Release studio: publish a guild build release. Pick where it goes and what
 * the list starts from (the last release, one of your builds, or nothing),
 * then add, remove and re-version mods, shaders, resource packs and data packs right
 * here from Modrinth (required dependencies come along, marked), see exactly
 * what changes for members, write the version and notes, review, publish.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  CircleExclamationPoint,
  FilePlus2,
  GitCompareArrows,
  ImagePlus,
  Link2,
  Megaphone,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  RotateCw,
  Search,
  Trash2,
  TriangleExclamationPoint,
  Undo2,
  X,
} from "lucide-react";
import { gameVersions } from "@/backend/modrinth";
import { hueOf } from "@/backend/native";
import { ReleaseBanner, ReleaseIcon } from "@/components/guilds/ReleaseArt";
import { Cover } from "@/components/ui/Art";
import { Button, Spinner } from "@/components/ui/Button";
import { Chip, Glyph, Input, Progress, Segmented, Switch } from "@/components/ui/kit";
import { Modal } from "@/components/ui/Overlay";
import { Select } from "@/components/adminkit/forms";
import type { Build, Guild, GuildRelease, Loader, ReleaseRef, ReleaseRefKind, SideSetting, StoreProject } from "@/data/types";
import { cn } from "@/lib/cn";
import { compat } from "@/lib/compat";
import { isInstalled, missingDeps, versionFits } from "@/lib/deps";
import { LOADER_LABEL, ago, compact, size } from "@/lib/format";
import { autoSides, bumpVersion, changeCount, diffRelease, draftChangelog, keepSideSettings, sideChanges, sideSetting, suggestBump, type Bump, type RefChange, type ReleaseDiff } from "@/lib/releaseDiff";
import { useStoreSearch } from "@/lib/useStoreSearch";
import { useApp } from "@/stores/app";
import { getProject, loadDetail, resolvePlan, useCatalog } from "@/stores/catalog";
import { useGuilds } from "@/stores/guilds";
import { useJobs } from "@/stores/jobs";
import { useNav } from "@/stores/nav";
import { guildStorage, STORAGE_KINDS, type StorageFile, type StorageKind } from "@/stores/storage";
import { completeDeps, listKeys, publishRelease, readImage, refFor, refOfFile, refsFromPlan, scanSource, type ImagePick, type PublishResult, type SourceScan } from "@/stores/publish";

type Step = "source" | "content" | "details" | "review" | "publishing" | "done";
type Start = "release" | "build" | "empty";
type Runtime = { mc: string; loader: Loader };
const STEPS: { id: Step; label: string; hint: string }[] = [
  { id: "source", label: "Start", hint: "Where it goes, what it starts from" },
  { id: "content", label: "Content", hint: "Add, remove, change versions" },
  { id: "details", label: "Details", hint: "Version and notes" },
  { id: "review", label: "Review", hint: "What members see" },
];
const KIND_LABEL: Record<ReleaseRefKind, string> = { mod: "Mods", shader: "Shaders", resourcepack: "Resource packs", datapack: "Data packs", config: "Config" };
const KINDS: Exclude<ReleaseRefKind, "config">[] = ["mod", "shader", "resourcepack", "datapack"];
const LOADERS: Loader[] = ["fabric", "quilt", "forge", "neoforge", "vanilla"];
const NEW = "__new";
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ReleaseStudio({ open, guild, releaseId, onClose }: { open: boolean; guild: Guild; releaseId?: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={() => !busy && onClose()} label="Release studio" className="max-w-[1040px]">
      {open && <Studio guild={guild} initialRelease={releaseId} onClose={onClose} onBusy={setBusy} />}
    </Modal>
  );
}

function Studio({ guild, initialRelease, onClose, onBusy }: { guild: Guild; initialRelease?: string; onClose: () => void; onBusy: (b: boolean) => void }) {
  const allReleases = useGuilds((s) => s.releases);
  const builds = useApp((s) => s.builds);
  const releases = allReleases.filter((r) => r.guildId === guild.id);
  const locals = builds.filter((b) => b.kind === "local" && b.status !== "installing");

  const [step, setStep] = useState<Step>("source");
  const [targetId, setTargetId] = useState<string>(initialRelease ?? releases[0]?.id ?? NEW);
  const target = releases.find((r) => r.id === targetId);
  const [start, setStart] = useState<Start>(target ? "release" : locals.length ? "build" : "empty");
  const [sourceId, setSourceId] = useState<string>(() => pickSource(locals, releases.find((r) => r.id === (initialRelease ?? releases[0]?.id))));
  const source = locals.find((b) => b.id === sourceId);
  const [newName, setNewName] = useState("");
  const [pickRt, setPickRt] = useState<Runtime>(() => (target ? { mc: target.mc, loader: target.loader } : { mc: "", loader: "fabric" }));
  const runtime: Runtime = start === "release" && target ? { mc: target.mc, loader: target.loader } : start === "build" && source ? { mc: source.mc, loader: source.loader } : pickRt;

  // The working list: what gets published.
  const [scan, setScan] = useState<SourceScan | null>(null);
  const [scanFor, setScanFor] = useState("");
  const [scanStep, setScanStep] = useState<{ label: string; frac: number } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [deps, setDeps] = useState<{ busy: boolean; error?: string; added: number }>({ busy: false, added: 0 });

  const [version, setVersion] = useState("");
  const [versionTouched, setVersionTouched] = useState(false);
  const [changelog, setChangelog] = useState("");
  const [changelogTouched, setChangelogTouched] = useState(false);
  const [published, setPublished] = useState(true);
  const [publicCatalog, setPublicCatalog] = useState(false);
  const [announce, setAnnounce] = useState(true);
  const [icon, setIcon] = useState<ImagePick | undefined>();
  const [banner, setBanner] = useState<ImagePick | undefined>();

  const [jobId, setJobId] = useState<string | null>(null);
  const [result, setResult] = useState<PublishResult | null>(null);

  const prev = useMemo(() => target?.content ?? [], [target]);
  const runtimeChange = target && (target.mc !== runtime.mc || target.loader !== runtime.loader) ? `Moves to ${LOADER_LABEL[runtime.loader]} ${runtime.mc} (was ${LOADER_LABEL[target.loader]} ${target.mc})` : undefined;
  const diff = useMemo<ReleaseDiff | null>(() => (scan ? diffRelease(prev, scan.refs) : null), [scan, prev]);
  const suggested: Bump = diff ? suggestBump(diff, !!runtimeChange) : "patch";
  const baseVersion = target?.version ?? "0.0.0";
  const name = target?.name ?? (newName.trim() || (start === "build" ? source?.name : "") || "");
  const fromLabel = start === "release" && target ? `${target.name} ${target.version}` : start === "build" && source ? source.name : "An empty list";

  // A new target, starting point or runtime means a fresh list.
  const scanKey = `${targetId}|${start}|${start === "build" ? sourceId : ""}|${runtime.mc}|${runtime.loader}`;

  /** Pull in whatever the list's mods need; quiet when nothing is missing. */
  const checkDeps = async (refs: ReleaseRef[]) => {
    setDeps((d) => ({ ...d, busy: true, error: undefined }));
    try {
      const out = await completeDeps(refs, runtime);
      setScan((cur) => {
        if (!cur) return cur;
        // Keep edits made while this ran; take the learned `needs` and the additions.
        const byKey = new Map(out.refs.map((r) => [refKey(r), r]));
        const have = new Set(cur.refs.map(refKey));
        return { ...cur, refs: [...cur.refs.map((r) => (r.needs ? r : { ...r, needs: byKey.get(refKey(r))?.needs })), ...out.added.filter((r) => !have.has(refKey(r)))] };
      });
      setDeps((d) => ({ busy: false, added: d.added + out.added.length }));
    } catch (e) {
      setDeps((d) => ({ ...d, busy: false, error: errText(e) }));
    }
  };

  const loadList = async () => {
    setScanError(null);
    setDeps({ busy: false, added: 0 });
    let next: SourceScan;
    try {
      if (start === "build") {
        if (!source) return;
        setScanStep({ label: "Reading files", frac: 0 });
        const scanned = await scanSource(source.id, (label, frac) => setScanStep({ label, frac }));
        // Client/server settings the publisher made on the last release stay on the same projects.
        next = { ...scanned, refs: keepSideSettings(prev, scanned.refs) };
      } else {
        next = { refs: start === "release" ? prev.map((r) => ({ ...r })) : [], left: [], skipped: 0 };
      }
    } catch (e) {
      setScanError(errText(e));
      return;
    } finally {
      setScanStep(null);
    }
    setScan(next);
    setScanFor(scanKey);
    void checkDeps(next.refs);
  };

  const goContent = () => {
    setStep("content");
    if (scanFor !== scanKey) void loadList();
  };
  const goDetails = () => {
    if (diff && !versionTouched) setVersion(target ? bumpVersion(target.version, suggested) : "1.0.0");
    if (diff && !changelogTouched) setChangelog(target ? draftChangelog(diff, runtimeChange && `Moved to ${LOADER_LABEL[runtime.loader]} ${runtime.mc}`) : "- First release");
    setStep("details");
  };

  const edit = (fn: (refs: ReleaseRef[]) => ReleaseRef[]) => setScan((cur) => cur && { ...cur, refs: fn(cur.refs) });
  const setSides = (i: number, patch: SidesPatch) => edit((refs) => refs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const job = useJobs((s) => (jobId ? s.jobs.find((j) => j.id === jobId) : undefined));
  const publish = () => {
    if (!scan) return;
    const { jobId: id, done } = publishRelease({
      guildId: guild.id,
      release: target,
      name,
      version: version.trim(),
      mc: runtime.mc,
      loader: runtime.loader,
      hues: target?.hues ?? source?.hues ?? guild.hues,
      changelog,
      published,
      publicCatalog: guild.canPublishPublic ? publicCatalog : undefined,
      announce,
      refs: scan.refs,
      icon,
      banner,
    });
    setJobId(id);
    setStep("publishing");
    onBusy(true);
    void done.then((r) => {
      onBusy(false);
      setResult(r);
      setStep(r.ok ? "done" : "review");
    });
  };

  const versionClash = !!target && version.trim() === target.version;
  const canNext: Record<Step, boolean> = {
    source: (!!target || newName.trim().length >= 2) && (start !== "build" || !!source) && (start !== "release" || !!target) && !!runtime.mc,
    content: !!scan && scanFor === scanKey && !scanStep && !deps.busy && scan.refs.length > 0,
    details: /\S/.test(version) && !versionClash,
    review: true,
    publishing: false,
    done: false,
  };
  const order: Step[] = ["source", "content", "details", "review"];
  const idx = order.indexOf(step);
  const next = () => {
    if (step === "source") return goContent();
    if (step === "content") return goDetails();
    if (step === "review") return publish();
    setStep(order[idx + 1]);
  };

  // What the rail and preview show: picked images win over the server's.
  const art: Pick<GuildRelease, "id" | "name" | "hues" | "icon" | "banner"> = {
    id: target?.id ?? `new-${guild.id}`,
    name: name || "New build",
    hues: target?.hues ?? source?.hues ?? guild.hues,
    icon: icon?.url ?? target?.icon,
    banner: banner?.url ?? target?.banner,
  };

  return (
    <div className="grid h-[min(760px,88vh)] grid-cols-[236px_minmax(0,1fr)]">
      {/* Rail: the release's banner and icon, then the steps. */}
      <aside className="flex min-h-0 flex-col border-r border-line bg-black">
        <ReleaseBanner release={art} className="h-[132px] shrink-0" dim={0.7}>
          <div className="flex h-full items-end gap-3 p-4">
            <ReleaseIcon release={art} size={44} className="ring-2 ring-black" />
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-accent">Release studio</div>
              <div className="truncate text-[14px] font-semibold">{art.name}</div>
              <div className="truncate font-mono text-[11px] text-fg-3">
                {step === "done" ? `${version} · ${published ? "live" : "draft"}` : target ? `${target.version}${version && (step === "details" || step === "review") ? ` → ${version}` : ""}` : "First release"}
              </div>
            </div>
          </div>
        </ReleaseBanner>
        <ol className="flex-1 space-y-1 p-3">
          {STEPS.map((s, i) => {
            const at = order.indexOf(step === "publishing" || step === "done" ? "review" : step);
            const state = step === "done" ? "done" : i < at ? "done" : i === at ? "now" : "later";
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={state === "later" || step === "publishing" || step === "done"}
                  onClick={() => setStep(s.id)}
                  className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", state === "now" ? "bg-white/[0.06]" : "hover:bg-white/[0.03] disabled:hover:bg-transparent")}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
                      state === "done" ? "bg-accent/15 text-accent" : state === "now" ? "bg-accent text-accent-ink" : "bg-white/[0.06] text-fg-4",
                    )}
                  >
                    {state === "done" ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block text-[13px] font-medium", state === "later" ? "text-fg-3" : "text-fg")}>{s.label}</span>
                    <span className="block truncate text-[11px] text-fg-4">{s.hint}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="border-t border-line p-3 text-[11px] leading-relaxed text-fg-4">
          Members get everything from Modrinth; the guild only lists it. Your worlds and settings never leave this PC.
        </div>
      </aside>

      <section className="flex min-h-0 flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 pb-3 pt-5">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight">{HEAD[step].title}</h2>
            <p className="mt-0.5 text-[12.5px] text-fg-3">{HEAD[step].sub(guild.name, runtime)}</p>
          </div>
          {step !== "publishing" && (
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
              <X className="size-4" />
            </button>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
              {step === "source" && (
                <SourceStep
                  releases={releases}
                  targetId={targetId}
                  setTarget={(id) => {
                    setTargetId(id);
                    const r = releases.find((x) => x.id === id);
                    if (r) {
                      setSourceId((cur) => (locals.some((b) => b.id === cur) ? cur : pickSource(locals, r)));
                      setPickRt({ mc: r.mc, loader: r.loader });
                    } else if (start === "release") setStart(locals.length ? "build" : "empty");
                  }}
                  start={start}
                  setStart={setStart}
                  locals={locals}
                  sourceId={sourceId}
                  setSource={setSourceId}
                  target={target}
                  newName={newName}
                  setNewName={setNewName}
                  runtime={pickRt}
                  setRuntime={setPickRt}
                />
              )}
              {step === "content" && (
                <ContentStep
                  guildId={guild.id}
                  runtime={runtime}
                  scanStep={scanStep}
                  scanError={scanError}
                  retry={() => void loadList()}
                  scan={scan}
                  diff={diff}
                  prev={prev}
                  target={target}
                  runtimeChange={runtimeChange}
                  deps={deps}
                  checkDeps={(refs) => void checkDeps(refs)}
                  edit={edit}
                  setSides={setSides}
                />
              )}
              {step === "details" && (
                <DetailsStep
                  guild={guild}
                  baseVersion={baseVersion}
                  isNew={!target}
                  suggested={suggested}
                  version={version}
                  setVersion={(v) => {
                    setVersion(v);
                    setVersionTouched(true);
                  }}
                  versionClash={versionClash}
                  changelog={changelog}
                  setChangelog={(v) => {
                    setChangelog(v);
                    setChangelogTouched(true);
                  }}
                  published={published}
                  setPublished={setPublished}
                  publicCatalog={publicCatalog}
                  setPublicCatalog={setPublicCatalog}
                  announce={announce}
                  setAnnounce={setAnnounce}
                  art={art}
                  icon={icon}
                  setIcon={setIcon}
                  banner={banner}
                  setBanner={setBanner}
                />
              )}
              {step === "review" && diff && scan && (
                <ReviewStep art={art} target={target} runtime={runtime} from={fromLabel} version={version} changelog={changelog} diff={diff} scan={scan} published={published} announce={announce} error={result && !result.ok ? result.error : undefined} />
              )}
              {step === "publishing" && <PublishingStep progress={job?.progress ?? 0} detail={job?.detail ?? "Starting"} failed={job?.state === "failed"} />}
              {step === "done" && result && <DoneStep art={art} version={version} published={published} result={result} isUpdate={!!target} guildName={guild.name} />}
            </motion.div>
          </AnimatePresence>
        </div>

        {step !== "publishing" && (
          <footer className="flex items-center gap-2 border-t border-line px-6 py-3.5">
            {step === "done" ? (
              <>
                <div className="flex-1" />
                <Button variant="ghost" onClick={onClose}>
                  Close
                </Button>
                <Button
                  variant="primary"
                  icon={<PackageCheck className="size-4" />}
                  onClick={() => {
                    onClose();
                    useNav.getState().replace({ to: "guilds", tab: "builds" });
                  }}
                >
                  Show in Builds
                </Button>
              </>
            ) : (
              <>
                {idx > 0 && (
                  <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => setStep(order[idx - 1])}>
                    Back
                  </Button>
                )}
                <div className="flex-1 text-right text-[11.5px] text-fg-4">{step === "content" ? contentFoot(diff, scan, deps.busy) : ""}</div>
                <Button
                  variant="primary"
                  disabled={!canNext[step]}
                  icon={step === "review" ? <Rocket className="size-4" /> : undefined}
                  iconRight={step === "review" ? undefined : <ArrowRight className="size-4" />}
                  onClick={next}
                >
                  {step === "review" ? (published ? `Publish ${version}` : "Save draft") : "Continue"}
                </Button>
              </>
            )}
          </footer>
        )}
      </section>
    </div>
  );
}

const HEAD: Record<Step, { title: string; sub: (guild: string, rt: Runtime) => string }> = {
  source: { title: "What are you releasing?", sub: (g) => `Pick the ${g} build to update and what its content starts from.` },
  content: { title: "Content", sub: (_, rt) => `Add from Modrinth, remove, or change versions. Everything fits ${LOADER_LABEL[rt.loader]} ${rt.mc}.` },
  details: { title: "Version and notes", sub: () => "Members see these on the build card and in guild news." },
  review: { title: "Review", sub: () => "This is what members will see." },
  publishing: { title: "Publishing", sub: () => "Keep this open; it takes a few seconds." },
  done: { title: "Released", sub: (g) => `${g} can update now.` },
};

function contentFoot(d: ReleaseDiff | null, s: SourceScan | null, busy: boolean): string {
  if (busy) return "Checking dependencies…";
  if (!d || !s) return "";
  const n = changeCount(d);
  return s.refs.length ? `${n} ${n === 1 ? "change" : "changes"} · ${s.refs.length} items in the release` : "Add something to release";
}

function pickSource(locals: Build[], r?: GuildRelease): string {
  const same = r ? locals.filter((b) => b.mc === r.mc && b.loader === r.loader) : [];
  const pool = same.length ? same : locals;
  return [...pool].sort((a, b) => (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt))[0]?.id ?? "";
}

const refKey = (r: ReleaseRef) => `${r.kind}/${(r.projectId || r.slug || r.name).toLowerCase()}`;

/* ---------------------------------------------------------------- source */

function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">{children}</span>
      {hint && <span className="text-[11.5px] text-fg-4">{hint}</span>}
    </div>
  );
}

let mcList: Promise<string[]> | null = null;
function useGameVersions(): string[] {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    mcList ??= gameVersions().catch((e: unknown) => {
      mcList = null;
      throw e;
    });
    mcList.then((v) => live && setList(v)).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return list;
}

function SourceStep(p: {
  releases: GuildRelease[];
  targetId: string;
  setTarget: (id: string) => void;
  start: Start;
  setStart: (s: Start) => void;
  locals: Build[];
  sourceId: string;
  setSource: (id: string) => void;
  target?: GuildRelease;
  newName: string;
  setNewName: (v: string) => void;
  runtime: Runtime;
  setRuntime: (rt: Runtime) => void;
}) {
  const content = useApp((s) => s.content);
  const versions = useGameVersions();
  const mcOptions = p.runtime.mc && !versions.includes(p.runtime.mc) ? [p.runtime.mc, ...versions] : versions;
  return (
    <div className="space-y-6">
      <div>
        <Label hint="Members who have it installed get an update">Release to</Label>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">
          {p.releases.map((r) => (
            <Pick key={r.id} on={p.targetId === r.id} onClick={() => p.setTarget(r.id)}>
              <ReleaseIcon release={r} size={34} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                  {r.name}
                  {r.draft && <span className="text-[10.5px] font-normal text-warn">Draft</span>}
                </span>
                <span className="block truncate font-mono text-[11px] text-fg-3">
                  {r.version} · {ago(r.publishedAt)}
                </span>
              </span>
            </Pick>
          ))}
          <Pick on={p.targetId === NEW} onClick={() => p.setTarget(NEW)}>
            <span className="grid size-[34px] place-items-center rounded-[26%] border border-dashed border-line-2 text-fg-3">
              <Plus className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">New guild build</span>
              <span className="block text-[11px] text-fg-3">Starts at 1.0.0</span>
            </span>
          </Pick>
        </div>
        {p.targetId === NEW && (
          <div className="mt-3 max-w-[360px]">
            <Input autoFocus placeholder="Name members will see, e.g. Iron & Steam" value={p.newName} maxLength={120} onChange={(e) => p.setNewName(e.target.value)} />
          </div>
        )}
      </div>

      <div>
        <Label hint="Add, remove and change anything on the next step">Start from</Label>
        <div className="grid grid-cols-3 gap-2">
          {p.target && (
            <Pick on={p.start === "release"} onClick={() => p.setStart("release")}>
              <RefreshCw className="size-4 shrink-0 text-fg-3" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">Current release</span>
                <span className="block truncate text-[11px] text-fg-3">
                  {p.target.version} · {p.target.content?.length ?? 0} items
                </span>
              </span>
            </Pick>
          )}
          <Pick on={p.start === "build"} onClick={() => p.setStart("build")}>
            <PackageCheck className="size-4 shrink-0 text-fg-3" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">One of my builds</span>
              <span className="block truncate text-[11px] text-fg-3">{p.locals.length ? "Its files, found on Modrinth" : "You have none yet"}</span>
            </span>
          </Pick>
          <Pick on={p.start === "empty"} onClick={() => p.setStart("empty")}>
            <FilePlus2 className="size-4 shrink-0 text-fg-3" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">Empty list</span>
              <span className="block truncate text-[11px] text-fg-3">Pick everything here</span>
            </span>
          </Pick>
        </div>
      </div>

      {p.start === "build" &&
        (p.locals.length ? (
          <div className="space-y-1.5">
            {p.locals.map((b) => {
              const items = content.filter((c) => c.buildId === b.id);
              const mismatch = p.target && (p.target.mc !== b.mc || p.target.loader !== b.loader);
              return (
                <Pick key={b.id} on={p.sourceId === b.id} onClick={() => p.setSource(b.id)} row>
                  <Cover hues={b.hues} seed={b.id} className="size-9 shrink-0 rounded-lg" mark={false} fade={false} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{b.name}</span>
                    <span className="block truncate text-[11.5px] text-fg-3">
                      {LOADER_LABEL[b.loader]} {b.mc} · {items.length} items · played {ago(b.lastPlayed)}
                    </span>
                  </span>
                  {mismatch && (
                    <Chip tone="warn" className="shrink-0">
                      Changes Minecraft or loader
                    </Chip>
                  )}
                </Pick>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line-2 p-5 text-center text-[12.5px] text-fg-3">No builds of your own here. Start from an empty list and add mods on the next step.</div>
        ))}

      {p.start === "empty" && (
        <div>
          <Label hint={p.target && (p.target.mc !== p.runtime.mc || p.target.loader !== p.runtime.loader) ? "Changes Minecraft or loader for members" : undefined}>Runs on</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Minecraft version" value={p.runtime.mc} onChange={(e) => p.setRuntime({ ...p.runtime, mc: e.target.value })} className="h-8 w-[130px] text-[12.5px]">
              {!p.runtime.mc && <option value="">{mcOptions.length ? "Minecraft…" : "Loading…"}</option>}
              {mcOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
            <Segmented size="sm" value={p.runtime.loader} onChange={(loader) => p.setRuntime({ ...p.runtime, loader })} options={LOADERS.map((l) => ({ value: l, label: LOADER_LABEL[l] }))} />
          </div>
        </div>
      )}
    </div>
  );
}

function Pick({ on, onClick, children, row }: { on: boolean; onClick: () => void; children: ReactNode; row?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl border px-3 text-left transition-colors",
        row ? "py-2" : "py-2.5",
        on ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-ink-2/60 hover:border-line-2 hover:bg-ink-2",
      )}
    >
      {children}
      <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", on ? "border-accent bg-accent text-accent-ink" : "border-line-2")}>{on && <Check className="size-2.5" strokeWidth={3} />}</span>
    </button>
  );
}

/* --------------------------------------------------------------- content */

function ContentStep({
  runtime,
  scanStep,
  scanError,
  retry,
  scan,
  diff,
  prev,
  target,
  runtimeChange,
  deps,
  checkDeps,
  edit,
  setSides,
  guildId,
}: {
  guildId: string;
  runtime: Runtime;
  scanStep: { label: string; frac: number } | null;
  scanError: string | null;
  retry: () => void;
  scan: SourceScan | null;
  diff: ReleaseDiff | null;
  prev: ReleaseRef[];
  target?: GuildRelease;
  runtimeChange?: string;
  deps: { busy: boolean; error?: string; added: number };
  checkDeps: (refs: ReleaseRef[]) => void;
  edit: (fn: (refs: ReleaseRef[]) => ReleaseRef[]) => void;
  setSides: (i: number, patch: SidesPatch) => void;
}) {
  if (scanStep) {
    return (
      <div className="grid place-items-center py-16 text-center">
        <GitCompareArrows className="size-7 text-accent" />
        <div className="mt-4 text-[14px] font-medium">{scanStep.label}</div>
        <Progress value={scanStep.frac} className="mt-4 w-72" />
        <div className="mt-3 text-[12px] text-fg-4">Each file is hashed and looked up, so members get exactly these versions.</div>
      </div>
    );
  }
  if (scanError) {
    return (
      <div className="rounded-xl border border-bad/30 bg-bad/[0.06] p-4">
        <div className="flex items-center gap-2 text-[13px] font-medium text-bad">
          <CircleExclamationPoint className="size-4" /> Couldn't read this build
        </div>
        <p className="mt-1 text-[12.5px] text-fg-2">{scanError}</p>
        <Button size="sm" variant="secondary" className="mt-3" icon={<RefreshCw className="size-3.5" />} onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }
  if (!scan || !diff) return null;
  const resided = target ? sideChanges(prev, scan.refs) : [];
  const added = new Set(diff.added.map((c) => `${c.kind}/${c.name}`));
  const updated = new Set(diff.updated.map((c) => `${c.kind}/${c.name}`));
  const missing = missingDeps(scan.refs);
  const depCount = scan.refs.filter((r) => r.requiredBy).length; // from the list: search adds and the whole-list check both count
  const titleOf = (id: string) => getProject(id)?.title ?? "A required mod";
  const remove = (i: number) => edit((refs) => refs.filter((_, j) => j !== i));
  const putBack = (c: RefChange) => {
    const r = prev.find((x) => x.kind === c.kind && x.name === c.name);
    if (r) edit((refs) => [...refs, { ...r }]);
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-4 gap-2">
        <Tally tone="ok" icon={<Plus className="size-3.5" />} n={diff.added.length} label="Added" />
        <Tally tone="info" icon={<RefreshCw className="size-3.5" />} n={diff.updated.length} label="Updated" />
        <Tally tone="bad" icon={<Minus className="size-3.5" />} n={diff.removed.length} label="Removed" />
        <Tally tone="neutral" icon={<Check className="size-3.5" />} n={diff.same} label="Unchanged" />
      </div>

      <AddContent runtime={runtime} refs={scan.refs} onAdd={(refs) => edit((cur) => [...cur, ...refs.filter((r) => !cur.some((x) => refKey(x) === refKey(r)))])} />

      <GuildFiles
        guildId={guildId}
        refs={scan.refs}
        onAdd={(r) => edit((cur) => [...cur, r])}
      />

      {runtimeChange && (
        <Note tone="warn" icon={<TriangleExclamationPoint className="size-4" />}>
          {runtimeChange}. Members' worlds may not open on a different Minecraft version, so this suggests a major version.
        </Note>
      )}
      {deps.busy && <Note icon={<Spinner className="size-4" />}>Checking what every mod in the list needs…</Note>}
      {deps.error && (
        <Note tone="warn" icon={<TriangleExclamationPoint className="size-4" />}>
          Couldn't check dependencies: {deps.error}{" "}
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => checkDeps(scan.refs)}>
            Try again
          </button>
        </Note>
      )}
      {!deps.busy && depCount > 0 && (
        <Note icon={<Link2 className="size-4" />}>
          {depCount} required {depCount === 1 ? "dependency was" : "dependencies were"} added, marked below. Members need them or the game won't start.
        </Note>
      )}
      {!deps.busy && !deps.error && missing.length > 0 && (
        <Note tone="warn" icon={<TriangleExclamationPoint className="size-4" />}>
          {missing
            .slice(0, 3)
            .map((m) => `${titleOf(m.id)} (needed by ${m.requiredBy})`)
            .join(", ")}
          {missing.length > 3 ? ` and ${missing.length - 3} more` : ""} {missing.length === 1 ? "isn't" : "aren't"} in the list, so members' games won't start.{" "}
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => checkDeps(scan.refs)}>
            Add {missing.length === 1 ? "it" : "them"}
          </button>
        </Note>
      )}
      {resided.length > 0 && (
        <Note icon={<RefreshCw className="size-4" />}>
          Client and server settings changed for {resided.join(", ")}. Publishing this sends members and servers an update.
        </Note>
      )}
      {target && changeCount(diff) === 0 && !runtimeChange && !resided.length && scan.refs.length > 0 && (
        <Note icon={<CircleCheck className="size-4 text-ok" />}>Same content as {target.version}. You can still publish to change the notes, images or visibility.</Note>
      )}

      {KINDS.map((k) => {
        const rows = scan.refs.map((r, i) => [r, i] as const).filter(([r]) => r.kind === k);
        const gone = diff.removed.filter((c) => c.kind === k);
        if (!rows.length && !gone.length) return null;
        return (
          <div key={k}>
            <Label hint={`${rows.length} in the release`}>{KIND_LABEL[k]}</Label>
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {[...rows]
                .sort(([a], [b]) => a.name.localeCompare(b.name))
                .map(([r, i]) => (
                  <ListRow
                    key={`${refKey(r)}-${i}`}
                    r={r}
                    mark={added.has(`${r.kind}/${r.name}`) ? "add" : updated.has(`${r.kind}/${r.name}`) ? "upd" : undefined}
                    from={diff.updated.find((c) => c.kind === r.kind && c.name === r.name)?.from}
                    neededBy={scan.refs.filter((x) => !!r.projectId && !!x.needs?.includes(r.projectId)).map((x) => x.name)}
                    runtime={runtime}
                    onRemove={() => remove(i)}
                    onVersion={(changed) => {
                      const nextRefs = scan.refs.map((x, j) => (j === i ? changed : x));
                      edit(() => nextRefs);
                      if (!changed.needs || changed.needs.length) checkDeps(nextRefs);
                    }}
                  />
                ))}
              {gone.map((c) => (
                <div key={`rem-${c.name}`} className="flex items-center gap-3 bg-ink-1 px-3 py-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-md bg-bad/10 font-mono text-[12px] font-bold text-bad">−</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-fg-3 line-through decoration-fg-4">{c.name}</span>
                  <span className="shrink-0 text-[10.5px] font-semibold text-bad">Removed</span>
                  <span className="shrink-0 font-mono text-[11.5px] text-fg-4">{c.from}</span>
                  <Button size="xs" variant="ghost" icon={<Undo2 className="size-3" />} onClick={() => putBack(c)}>
                    Put back
                  </Button>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {!scan.refs.length && !diff.removed.length && (
        <div className="rounded-xl border border-dashed border-line-2 p-5 text-center text-[12.5px] text-fg-3">Nothing in the release yet. Search above to add mods, shaders, resource packs or data packs.</div>
      )}

      {scan.refs.length > 0 && <SidesTable refs={scan.refs} setSides={setSides} />}

      {scan.left.length > 0 && (
        <div className="rounded-xl border border-warn/30 bg-warn/[0.05] p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium text-warn">
            <TriangleExclamationPoint className="size-4" /> {scan.left.length} {scan.left.length === 1 ? "file stays" : "files stay"} out of the release
          </div>
          <p className="mt-1 text-[12px] text-fg-3">The guild server lists mods and members download them from Modrinth; it can't host files of its own. Publish these on Modrinth, or tell members where to get them.</p>
          <ul className="mt-2.5 space-y-1">
            {scan.left.map((f) => (
              <li key={f.name} className="flex items-baseline gap-2 text-[12px]">
                <span className="truncate font-mono text-fg-2">{f.name}</span>
                <span className="shrink-0 text-fg-4">{f.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[11.5px] text-fg-4">
        {scan.skipped > 0 ? `${scan.skipped} turned-off ${scan.skipped === 1 ? "file isn't" : "files aren't"} included. ` : ""}Config files aren't part of guild releases yet: members keep their own.
        {scan.refs.some((r) => r.kind === "datapack") ? " Data packs run on the guild's servers; members get them in the build's datapacks folder for single-player worlds." : ""}
      </p>
    </div>
  );
}

/** One entry of the working list: marks against the last release, why it's there, version, remove. */
function ListRow({ r, mark, from, neededBy, runtime, onRemove, onVersion }: { r: ReleaseRef; mark?: "add" | "upd"; from?: string; neededBy: string[]; runtime: Runtime; onRemove: () => void; onVersion: (next: ReleaseRef) => void }) {
  const p = useCatalog((s) => (r.projectId ? s.byId[r.projectId] : undefined));
  const [loading, setLoading] = useState(false);
  const loadVersions = () => {
    if (!r.projectId || p?.detailed || loading) return;
    setLoading(true);
    void loadDetail(r.projectId)
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  // The entry's kind decides, not the project's: a data pack project is often listed as a mod.
  const fits = p?.detailed ? p.versions.filter((v) => r.kind !== "config" && versionFits(v, { ...r, kind: r.kind }, runtime)) : [];
  const options = !r.versionId || fits.some((v) => v.id === r.versionId) ? fits : [{ id: r.versionId, name: r.version ?? r.versionId }, ...fits];
  return (
    <div className="flex items-center gap-3 bg-ink-1 px-3 py-2">
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-md font-mono text-[12px] font-bold", mark === "add" ? "bg-ok/10 text-ok" : mark === "upd" ? "bg-info/10 text-info" : "text-fg-4")}>
        {mark === "add" ? "+" : mark === "upd" ? "~" : "·"}
      </span>
      <Glyph name={r.name} hue={hueOf(r.name)} src={p?.iconUrl} size={26} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px]">{r.name}</span>
          {mark === "add" && <span className="shrink-0 text-[10.5px] font-semibold text-ok">Added</span>}
          {mark === "upd" && <span className="shrink-0 font-mono text-[10.5px] text-info">was {from ?? "?"}</span>}
        </div>
        {(r.requiredBy || neededBy.length > 0) && (
          <div className="truncate text-[11px] text-fg-4">
            <Link2 className="mr-1 inline size-3 align-[-2px]" />
            {r.requiredBy ? `Added as a dependency of ${r.requiredBy}` : `Needed by ${neededBy.slice(0, 2).join(", ")}${neededBy.length > 2 ? ` +${neededBy.length - 2}` : ""}`}
          </div>
        )}
      </div>
      {r.projectId && r.versionId ? (
        <Select
          aria-label={`${r.name} version`}
          value={r.versionId}
          onFocus={loadVersions}
          onPointerDown={loadVersions}
          onChange={(e) => {
            const v = p?.versions.find((x) => x.id === e.target.value);
            const changed = p && v && refFor(p, v, { clientSide: r.clientSide, serverSide: r.serverSide }, { client: r.client, server: r.server, requiredBy: r.requiredBy, name: r.name, kind: r.kind });
            if (changed) onVersion(changed);
          }}
          className="h-7 w-[170px] font-mono text-[11.5px]"
        >
          {options.length ? (
            options.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))
          ) : (
            <option value={r.versionId}>{loading ? "Loading…" : (r.version ?? r.versionId)}</option>
          )}
        </Select>
      ) : (
        <span className="w-[170px] shrink-0 truncate text-right font-mono text-[11.5px] text-fg-3">{r.version ?? "latest"}</span>
      )}
      <button type="button" onClick={onRemove} aria-label={`Remove ${r.name}`} title="Remove from the release" className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-3 hover:bg-bad/10 hover:text-bad">
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

/** Files the guild uploaded under Manage → Files. Nothing is shown when there are none. */
function GuildFiles({ guildId, refs, onAdd }: { guildId: string; refs: ReleaseRef[]; onAdd: (r: ReleaseRef) => void }) {
  const [files, setFiles] = useState<StorageFile[]>([]);
  useEffect(() => {
    let live = true;
    const api = guildStorage(guildId);
    void Promise.all((Object.keys(STORAGE_KINDS) as StorageKind[]).map((k) => api.list(k).then((l) => l.files, () => []))).then((all) => {
      // Zipped configs can't be installed by a build, only single files.
      if (live) setFiles(all.flat().filter((f) => f.status === "listed" && !(f.kind === "config" && /\.zip$/i.test(f.fileName))));
    });
    return () => {
      live = false;
    };
  }, [guildId]);
  if (!files.length) return null;
  return (
    <div className="rounded-xl border border-line bg-ink-2/40 p-1.5">
      <div className="px-2 pb-1 pt-1.5 text-[12px] font-medium text-fg-2">Your guild's files</div>
      <div className="max-h-[180px] overflow-y-auto">
        {files.map((f) => {
          const has = refs.some((r) => r.sha512 === f.sha512);
          return (
            <div key={f.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{f.name}</div>
                <div className="truncate text-[11.5px] text-fg-3">
                  {STORAGE_KINDS[f.kind].one} · {f.fileName}
                </div>
              </div>
              {has ? (
                <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-ok">
                  <Check className="size-3.5" /> In the list
                </span>
              ) : (
                <Button size="xs" variant="secondary" icon={<Plus className="size-3" />} onClick={() => onAdd(refOfFile(f))}>
                  Add
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Store search inside the studio: only what fits the release's Minecraft and loader; adding resolves required dependencies. */
function AddContent({ runtime, refs, onAdd }: { runtime: Runtime; refs: ReleaseRef[]; onAdd: (refs: ReleaseRef[]) => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("mod");
  const [state, setState] = useState<Record<string, { busy?: boolean; error?: string; deps?: number }>>({});
  const fit = useMemo(() => ({ id: "release-studio", kind: "local" as const, mc: runtime.mc, loader: runtime.loader }), [runtime.mc, runtime.loader]);
  const res = useStoreSearch({ q, kind, category: null, sort: q.trim() ? "relevance" : "downloads", fitsBuild: fit });
  const byId = useCatalog((s) => s.byId);
  const keys = useMemo(() => listKeys(refs), [refs]);
  const vanillaMods = kind === "mod" && runtime.loader === "vanilla";

  const add = async (p: StoreProject) => {
    setState((s) => ({ ...s, [p.id]: { busy: true } }));
    try {
      const full = await loadDetail(p.id);
      const added = await refsFromPlan(await resolvePlan(full, fit, keys));
      onAdd(added);
      setState((s) => ({ ...s, [p.id]: { deps: added.length - 1 } }));
    } catch (e) {
      setState((s) => ({ ...s, [p.id]: { error: errText(e) } }));
    }
  };

  return (
    <div className="rounded-xl border border-line bg-ink-2/40">
      <div className="flex items-center gap-2 border-b border-line p-2.5">
        <Input
          icon={<Search className="size-3.5" />}
          placeholder={`Search Modrinth for ${KIND_LABEL[kind].toLowerCase()}`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          wrapClassName="h-8 flex-1"
          aria-label="Search Modrinth"
        />
        <Segmented size="sm" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
      </div>
      <div className="max-h-[248px] overflow-y-auto p-1.5">
        {vanillaMods ? (
          <div className="px-3 py-4 text-center text-[12px] text-fg-3">Vanilla runs no mods. Pick a loader on the Start step, or add shaders and resource packs.</div>
        ) : res.status === "error" ? (
          <div className="flex items-center justify-center gap-3 px-3 py-4 text-[12px] text-fg-3">
            {res.error}
            <Button size="xs" variant="ghost" icon={<RotateCw className="size-3" />} onClick={res.retry}>
              Retry
            </Button>
          </div>
        ) : res.status === "loading" && !res.ids.length ? (
          <div className="flex items-center justify-center gap-2 px-3 py-5 text-[12px] text-fg-3">
            <Spinner className="size-3.5" /> Searching Modrinth
          </div>
        ) : !res.ids.length ? (
          <div className="px-3 py-4 text-center text-[12px] text-fg-3">
            Nothing on Modrinth fits {kind === "mod" ? `${LOADER_LABEL[runtime.loader]} ` : ""}{runtime.mc}
            {q.trim() ? ` for “${q.trim()}”` : ""}.
          </div>
        ) : (
          res.ids.map((id) => {
            const p = byId[id];
            if (!p) return null;
            const st = state[id];
            const has = isInstalled(keys, p);
            const c = compat(p, fit);
            return (
              <div key={id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                <Glyph name={p.title} hue={p.hue} src={p.iconUrl} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-[13px] font-medium">{p.title}</span>
                    <span className="shrink-0 text-[11px] text-fg-4">
                      {p.author} · {compact(p.downloads)}
                    </span>
                  </div>
                  <div className={cn("truncate text-[11.5px]", st?.error ? "text-warn" : "text-fg-3")}>
                    {st?.error ?? (st?.deps !== undefined ? (st.deps > 0 ? `Added with ${st.deps} ${st.deps === 1 ? "dependency" : "dependencies"}` : "Added") : p.summary)}
                  </div>
                </div>
                {has ? (
                  <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-ok">
                    <Check className="size-3.5" /> In the list
                  </span>
                ) : !c.ok ? (
                  <span className="shrink-0 text-[11.5px] text-fg-4">{c.reason}</span>
                ) : (
                  <Button size="xs" variant={st?.error ? "ghost" : "secondary"} disabled={st?.busy} icon={st?.busy ? <Spinner className="size-3" /> : st?.error ? <RotateCw className="size-3" /> : <Plus className="size-3" />} onClick={() => void add(p)}>
                    {st?.error ? "Retry" : "Add"}
                  </Button>
                )}
              </div>
            );
          })
        )}
        {res.status === "ready" && res.ids.length > 0 && res.ids.length < res.total && (
          <button type="button" onClick={res.loadMore} disabled={res.loadingMore} className="w-full rounded-lg py-1.5 text-[11.5px] text-fg-3 hover:bg-white/[0.03] hover:text-fg-2">
            {res.loadingMore ? "Loading…" : `Show more (${compact(res.total - res.ids.length)} left)`}
          </button>
        )}
      </div>
    </div>
  );
}

type SidesPatch = Partial<Pick<ReleaseRef, "client" | "server">>;
const SIDE_WORD: Record<SideSetting, string> = { required: "Required", optional: "Optional", unsupported: "Not used" };
const SIDE_SETTINGS = Object.keys(SIDE_WORD) as SideSetting[];
const lower = (s: SideSetting) => SIDE_WORD[s].toLowerCase();

/** Per file and per side: required, optional or not used. Auto follows Modrinth; the publisher can override either side. */
function SidesTable({ refs, setSides }: { refs: ReleaseRef[]; setSides: (i: number, patch: SidesPatch) => void }) {
  const custom = refs.filter((r) => r.client || r.server).length;
  return (
    <div>
      <Label hint={custom ? `${custom} set by you` : "All on auto"}>Client and server</Label>
      <p className="mb-2.5 text-[12px] leading-relaxed text-fg-3">
        Required: that side must have it, and when both sides require it members need the same file to join. Optional: installed, and nothing breaks without it. Not used: never installed on that side.
      </p>
      <div className="max-h-[340px] divide-y divide-line overflow-y-auto rounded-xl border border-line">
        {refs.map((r, i) => (
          <SidesRow key={`${r.kind}-${r.projectId ?? r.slug ?? r.name}-${i}`} r={r} onChange={(patch) => setSides(i, patch)} />
        ))}
      </div>
    </div>
  );
}

function SidesRow({ r, onChange }: { r: ReleaseRef; onChange: (patch: SidesPatch) => void }) {
  const auto = autoSides(r);
  const mod = r.kind === "mod" || r.kind === "datapack"; // kinds with a server side
  const custom = !!(r.client || (mod && r.server));
  const from =
    auto.from === "modrinth"
      ? `Modrinth: client ${lower(auto.client)}, server ${lower(auto.server)}`
      : auto.from === "kind"
        ? r.kind === "datapack"
          ? "Data packs run on the server; single-player only on a PC"
          : r.kind === "config" ? "Applied once on each PC; players can change it after" : "Shaders and resource packs are client only"
        : `Modrinth doesn't say; ${r.env === "client" || r.env === "server" ? `${r.env} only` : "both sides"}`;
  return (
    <div className="flex items-center gap-3 bg-ink-1 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px]">{r.name}</div>
        <div className="truncate text-[11px] text-fg-4">
          {custom ? <span className="font-medium text-accent">Set by you</span> : "Auto"} · {from}
        </div>
      </div>
      <SideSelect name={r.name} side="Client" value={r.client} auto={auto.client} onChange={(v) => onChange({ client: v })} />
      <SideSelect name={r.name} side="Server" value={mod ? r.server : undefined} auto={auto.server} disabled={!mod} onChange={(v) => onChange({ server: v })} />
      <button
        type="button"
        disabled={!custom}
        onClick={() => onChange({ client: undefined, server: undefined })}
        aria-label={`Put ${r.name} back on auto`}
        title="Back to auto"
        className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg disabled:invisible"
      >
        <RotateCcw className="size-3.5" />
      </button>
    </div>
  );
}

function SideSelect({ name, side, value, auto, disabled, onChange }: { name: string; side: "Client" | "Server"; value?: SideSetting; auto: SideSetting; disabled?: boolean; onChange: (v?: SideSetting) => void }) {
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-fg-4">
      {side}
      <Select
        aria-label={`${name} on the ${side.toLowerCase()}`}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(sideSetting(e.target.value))}
        className={cn("h-7 w-[146px] text-[12px]", value ? "border-accent/50 text-fg" : "text-fg-3")}
      >
        <option value="">Auto: {lower(auto)}</option>
        {SIDE_SETTINGS.map((s) => (
          <option key={s} value={s}>
            {SIDE_WORD[s]}
          </option>
        ))}
      </Select>
    </label>
  );
}

function Tally({ n, label, icon, tone }: { n: number; label: string; icon: ReactNode; tone: "ok" | "info" | "bad" | "neutral" }) {
  const color = { ok: "text-ok", info: "text-info", bad: "text-bad", neutral: "text-fg-3" }[tone];
  return (
    <div className="rounded-xl border border-line bg-ink-2/60 px-3 py-2.5">
      <div className={cn("flex items-center gap-1.5 text-[11px] font-medium", n ? color : "text-fg-4")}>
        {icon} {label}
      </div>
      <div className={cn("mt-0.5 text-[22px] font-semibold tabular tracking-tight", n ? "text-fg" : "text-fg-4")}>{n}</div>
    </div>
  );
}

function Note({ children, icon, tone = "neutral" }: { children: ReactNode; icon: ReactNode; tone?: "neutral" | "warn" }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px]", tone === "warn" ? "border-warn/30 bg-warn/[0.05] text-fg-2 [&>svg]:text-warn" : "border-line bg-ink-2/50 text-fg-2 [&>svg]:text-fg-3")}>
      <span className="mt-px shrink-0">{icon}</span>
      <span>{children}</span>
    </div>
  );
}

/* --------------------------------------------------------------- details */

function DetailsStep(p: {
  guild: Guild;
  baseVersion: string;
  isNew: boolean;
  suggested: Bump;
  version: string;
  setVersion: (v: string) => void;
  versionClash: boolean;
  changelog: string;
  setChangelog: (v: string) => void;
  published: boolean;
  setPublished: (v: boolean) => void;
  publicCatalog: boolean;
  setPublicCatalog: (v: boolean) => void;
  announce: boolean;
  setAnnounce: (v: boolean) => void;
  art: Pick<GuildRelease, "id" | "name" | "hues" | "icon" | "banner">;
  icon?: ImagePick;
  setIcon: (v?: ImagePick) => void;
  banner?: ImagePick;
  setBanner: (v?: ImagePick) => void;
}) {
  const bumps: Bump[] = ["patch", "minor", "major"];
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_230px]">
      <div className="space-y-5">
        <div>
          <Label hint={p.isNew ? undefined : `Last release ${p.baseVersion}`}>Version</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input value={p.version} onChange={(e) => p.setVersion(e.target.value)} maxLength={64} wrapClassName="w-[150px]" className="font-mono" aria-label="Version" />
            {!p.isNew &&
              bumps.map((b) => {
                const v = bumpVersion(p.baseVersion, b);
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => p.setVersion(v)}
                    className={cn(
                      "flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 text-[12px] transition-colors",
                      p.version === v ? "border-accent/50 bg-accent/[0.07] text-fg" : "border-line text-fg-3 hover:border-line-2 hover:text-fg-2",
                    )}
                  >
                    <span className="capitalize">{b}</span>
                    <span className="font-mono text-fg-4">{v}</span>
                    {b === p.suggested && <span className="rounded bg-accent/15 px-1 text-[10px] font-semibold text-accent">Suggested</span>}
                  </button>
                );
              })}
          </div>
          {p.versionClash && <div className="mt-1.5 text-[11.5px] text-warn">That's the current version. Members wouldn't see an update.</div>}
        </div>

        <div>
          <Label hint="One change per line">Changelog</Label>
          <textarea
            value={p.changelog}
            onChange={(e) => p.setChangelog(e.target.value)}
            rows={8}
            spellCheck
            className="w-full resize-y rounded-[10px] border border-line bg-ink-2 px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-fg outline-none transition-colors placeholder:text-fg-4 focus:border-accent/60 focus:bg-ink-1"
            placeholder="- Added Create Deco&#10;- Updated Create 0.5.1i → 0.5.1j"
          />
        </div>

        <div className="space-y-3 rounded-xl border border-line p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px] font-medium">Who sees it</div>
              <div className="text-[11.5px] text-fg-3">{p.published ? "Everyone in the guild can install or update." : "Only people who can publish see a draft."}</div>
            </div>
            <Segmented
              size="sm"
              value={p.published ? "live" : "draft"}
              onChange={(v) => p.setPublished(v === "live")}
              options={[
                { value: "live", label: "Guild" },
                { value: "draft", label: "Draft" },
              ]}
            />
          </div>
          {p.guild.canPublishPublic && (
            <div className="flex items-center justify-between gap-4 border-t border-line pt-3">
              <div>
                <div className="text-[13px] font-medium">List in the public catalog</div>
                <div className="text-[11.5px] text-fg-3">Players outside the guild can find it too.</div>
              </div>
              <Switch checked={p.publicCatalog} onChange={p.setPublicCatalog} label="Public catalog" />
            </div>
          )}
          <div className={cn("flex items-center justify-between gap-4 border-t border-line pt-3", !p.published && "opacity-50")}>
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-medium">
                <Megaphone className="size-3.5 text-fg-3" /> Post the changelog to guild news
              </div>
              <div className="text-[11.5px] text-fg-3">Shows in the Hall feed; the build card reads its notes from it.</div>
            </div>
            <Switch checked={p.announce && p.published} disabled={!p.published} onChange={p.setAnnounce} label="Announce" />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <ImageField label="Icon" hint="Square · up to 1 MB" maxBytes={1_048_576} pick={p.icon} setPick={p.setIcon}>
          <ReleaseIcon release={p.art} size={72} />
        </ImageField>
        <ImageField label="Banner" hint="Wide · up to 4 MB" maxBytes={4 * 1_048_576} pick={p.banner} setPick={p.setBanner}>
          <ReleaseBanner release={p.art} className="h-[86px] w-full rounded-xl border border-line" dim={0.9} />
        </ImageField>
      </div>
    </div>
  );
}

function ImageField({ label, hint, maxBytes, pick, setPick, children }: { label: string; hint: string; maxBytes: number; pick?: ImagePick; setPick: (v?: ImagePick) => void; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Label hint={hint}>{label}</Label>
      {children}
      <div className="mt-2 flex items-center gap-1.5">
        <Button size="xs" variant="secondary" icon={<ImagePlus className="size-3" />} onClick={() => input.current?.click()}>
          {pick ? "Change" : "Replace"}
        </Button>
        {pick && (
          <Button size="xs" variant="ghost" onClick={() => setPick(undefined)}>
            Keep current
          </Button>
        )}
      </div>
      {error && <div className="mt-1 text-[11px] text-bad">{error}</div>}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          readImage(f, maxBytes).then(
            (img) => {
              setError(null);
              setPick(img);
            },
            (err: Error) => setError(err.message),
          );
        }}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- review */

function ReviewStep({
  art,
  target,
  runtime,
  from,
  version,
  changelog,
  diff,
  scan,
  published,
  announce,
  error,
}: {
  art: Pick<GuildRelease, "id" | "name" | "hues" | "icon" | "banner">;
  target?: GuildRelease;
  runtime: Runtime;
  from: string;
  version: string;
  changelog: string;
  diff: ReleaseDiff;
  scan: SourceScan;
  published: boolean;
  announce: boolean;
  error?: string;
}) {
  const lines = changelog
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
  const changedNames = new Set([...diff.added, ...diff.updated].map((c) => `${c.kind}/${c.name}`));
  const updateBytes = scan.refs.filter((r) => changedNames.has(`${r.kind}/${r.name}`)).reduce((a, r) => a + (r.sizeBytes ?? 0), 0);
  return (
    <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div>
        <Label>Build card</Label>
        <div className="overflow-hidden rounded-2xl border border-line bg-ink-1">
          <ReleaseBanner release={art} className="h-28">
            <div className="flex h-full flex-col justify-between p-3.5">
              <div className="flex items-center gap-1.5">
                {target && (
                  <Chip tone="info" className="h-5" icon={<ArrowDownToLine className="size-3" />}>
                    Update {version}
                  </Chip>
                )}
                {!published && (
                  <Chip tone="warn" className="h-5">
                    Draft
                  </Chip>
                )}
              </div>
              <div className="pr-12">
                <div className="truncate text-[16px] font-semibold tracking-tight">{art.name}</div>
                <div className="truncate text-[11.5px] text-fg-2">
                  {LOADER_LABEL[runtime.loader]} {runtime.mc} · {scan.refs.filter((r) => r.kind === "mod").length} mods
                </div>
              </div>
            </div>
          </ReleaseBanner>
          <div className="relative p-3.5">
            <ReleaseIcon release={art} size={42} className="absolute -top-6 right-3.5 ring-2 ring-black" />
            <div className="flex items-baseline justify-between pr-12">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">What's new</span>
              <span className="font-mono text-[11px] text-fg-3">{target ? `${target.version} → ${version}` : version}</span>
            </div>
            <ul className="mt-2 space-y-1 text-[12px] text-fg-2">
              {lines.slice(0, 3).map((l) => (
                <li key={l} className="flex gap-2">
                  <span className="mt-[7px] size-1 shrink-0 rounded-full bg-fg-3" /> <span className="line-clamp-2">{l}</span>
                </li>
              ))}
              {!lines.length && <li className="text-fg-4">No notes for this release.</li>}
            </ul>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {error && (
          <Note tone="warn" icon={<CircleExclamationPoint className="size-4" />}>
            Publishing failed: {error}. Nothing was changed for members. Try again when you're ready.
          </Note>
        )}
        <div>
          <Label>For members</Label>
          <ul className="space-y-2 text-[12.5px] text-fg-2">
            <Fact>{target ? <>Anyone with {art.name} installed sees <b className="font-medium text-info">Update {version}</b> on Play and here.</> : <>{art.name} appears in the guild's Builds with an Install button.</>}</Fact>
            {target && (
              <Fact>
                {changeCount(diff)} changes · {updateBytes > 0 ? `about ${size(updateBytes / 1_048_576)} to download` : "little or nothing to download"}; the update fetches only what changed and checks every file.
              </Fact>
            )}
            <Fact>
              {published ? (announce ? "The changelog is posted to guild news." : "No news post; the notes show on the build card.") : "Saved as a draft: members don't see it until you publish."}
            </Fact>
            {scan.left.length > 0 && <Fact warn>{scan.left.length} files from your build stay out (not on Modrinth).</Fact>}
            {missingDeps(scan.refs).length > 0 && <Fact warn>{missingDeps(scan.refs).length} required dependencies aren't in the list; members' games won't start. Go back to Content to add them.</Fact>}
            {scan.refs.some((r) => r.requiredBy) && <Fact>{scan.refs.filter((r) => r.requiredBy).length} dependencies were added for the mods that need them.</Fact>}
          </ul>
        </div>
        <div>
          <Label>Summary</Label>
          <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-1.5 text-[12.5px]">
            <dt className="text-fg-4">Release</dt>
            <dd className="truncate">
              {art.name} <span className="font-mono text-fg-3">{version}</span>
            </dd>
            <dt className="text-fg-4">Started from</dt>
            <dd className="truncate">{from}</dd>
            <dt className="text-fg-4">Runs on</dt>
            <dd>
              {LOADER_LABEL[runtime.loader]} {runtime.mc}
            </dd>
            <dt className="text-fg-4">Content</dt>
            <dd>
              {scan.refs.length} items · +{diff.added.length} ~{diff.updated.length} −{diff.removed.length}
            </dd>
          </dl>
        </div>
      </div>
    </div>
  );
}

function Fact({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <li className="flex gap-2.5">
      {warn ? <TriangleExclamationPoint className="mt-0.5 size-3.5 shrink-0 text-warn" /> : <Check className="mt-0.5 size-3.5 shrink-0 text-ok" />}
      <span>{children}</span>
    </li>
  );
}

/* ------------------------------------------------------- publishing/done */

function PublishingStep({ progress, detail, failed }: { progress: number; detail: string; failed: boolean }) {
  return (
    <div className="grid place-items-center py-16 text-center">
      <div className="relative grid size-16 place-items-center rounded-2xl border border-line bg-ink-2">
        {failed ? <CircleExclamationPoint className="size-7 text-bad" /> : <Spinner className="size-7 text-accent" />}
      </div>
      <div className="mt-5 text-[14px] font-medium">{detail}</div>
      <Progress value={progress} className="mt-4 w-80" />
      <div className="mt-3 text-[12px] text-fg-4">Also in Activity (Ctrl+J).</div>
    </div>
  );
}

function DoneStep({ art, version, published, result, isUpdate, guildName }: { art: Pick<GuildRelease, "id" | "name" | "hues" | "icon" | "banner">; version: string; published: boolean; result: PublishResult; isUpdate: boolean; guildName: string }) {
  return (
    <div className="space-y-5">
      <ReleaseBanner release={art} className="h-[170px] rounded-2xl border border-line" dim={0.75}>
        <div className="flex h-full items-end gap-4 p-5">
          <motion.div initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.3, duration: 0.6 }}>
            <ReleaseIcon release={art} size={68} className="ring-2 ring-black" />
          </motion.div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ok">
              <CircleCheck className="size-3.5" /> {published ? "Live" : "Draft saved"}
            </div>
            <div className="truncate text-[24px] font-semibold tracking-tight">
              {art.name} <span className="font-mono text-[18px] text-fg-2">{version}</span>
            </div>
          </div>
        </div>
      </ReleaseBanner>
      <ul className="space-y-2 text-[12.5px] text-fg-2">
        {published ? (
          <Fact>{isUpdate ? `Members of ${guildName} see Update ${version} the next time they look (within about 10 minutes, or right away on the Builds tab).` : `${art.name} is in ${guildName}'s Builds. Members can install it now.`}</Fact>
        ) : (
          <Fact>Only people who can publish see this draft. Publish it from the studio when it's ready.</Fact>
        )}
        {result.unresolved.length > 0 && (
          <Fact warn>
            The server couldn't find a download for {result.unresolved.slice(0, 4).join(", ")}
            {result.unresolved.length > 4 ? ` and ${result.unresolved.length - 4} more` : ""}. Members will be told those are unavailable.
          </Fact>
        )}
        {result.newsError && (
          <Fact warn>The release is out, but the changelog wasn't posted to guild news: {result.newsError}. Posting news needs someone with guild.edit.</Fact>
        )}
        {result.datapacksDropped && (
          <Fact warn>
            This guild server doesn't know data packs yet, so it saved the {result.datapacksDropped === 1 ? "data pack" : `${result.datapacksDropped} data packs`} as {result.datapacksDropped === 1 ? "a mod" : "mods"}. Launchers still never put a data pack in mods/; publish again once the server is updated.
          </Fact>
        )}
      </ul>
    </div>
  );
}
