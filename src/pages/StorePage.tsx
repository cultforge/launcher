import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownToLine, Check, ChevronDown, CloudOff, Download, ExternalLink, Heart, Lock, RotateCw, Search, ShieldCheck, Sparkles, TriangleExclamationPoint, X } from "lucide-react";
import { categoryLabel, HEADING } from "@/backend/modrinth";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Empty, Glyph, Input, Segmented, Switch, Tabs } from "@/components/ui/kit";
import { Drawer, Menu } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import type { Build, PlanItem, ProjectKind, StoreProject } from "@/data/types";
import { copy } from "@/lib/actions";
import { compat, installedIds, isInstalled } from "@/lib/compat";
import { cn } from "@/lib/cn";
import { ago, compact, KIND_LABEL, LOADER_LABEL, size } from "@/lib/format";
import { useHotkey } from "@/lib/hooks";
import { useCategories, useStoreSearch } from "@/lib/useStoreSearch";
import { useApp } from "@/stores/app";
import { loadDetail, resolvePlan, useCatalog } from "@/stores/catalog";
import { go, useNav, type Route } from "@/stores/nav";
import { toast, useUi } from "@/stores/ui";

type StoreRoute = Extract<Route, { to: "store" }>;
const KINDS: ProjectKind[] = ["mod", "shader", "resourcepack", "datapack", "modpack"];
type Sort = "relevance" | "downloads" | "updated";

/** Resolve a plan and queue it; used by quick install and the sheet. */
async function installInto(p: StoreProject, target: Build, installed: Set<string>) {
  try {
    const plan = await resolvePlan(p, target, installed);
    useApp.getState().installProjects(target.id, plan, `Installing ${p.title}`);
  } catch (e) {
    toast({ title: `Couldn't install ${p.title}`, body: (e as Error).message, tone: "bad" });
  }
}

/* -------------------------------------------------------------- target pick */

function TargetPicker({ target, onChange }: { target: Build | undefined; onChange: (id: string) => void }) {
  const builds = useApp((s) => s.builds);
  return (
    <Menu
      align="end"
      width={300}
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          className={cn(
            "flex h-11 items-center gap-3 rounded-xl border bg-ink-1 pl-1.5 pr-3 text-left transition-colors",
            open ? "border-accent/60" : "border-line-2 hover:border-fg-4",
          )}
        >
          {target ? (
            <Cover hues={target.hues} seed={target.id} className="size-8 rounded-lg" mark={false} fade={false} />
          ) : (
            <span className="size-8 rounded-lg bg-ink-3" />
          )}
          <span className="min-w-0">
            <span className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-3">Installing into</span>
            <span className="block truncate text-[13px] font-semibold">{target ? `${target.name} · ${LOADER_LABEL[target.loader]} ${target.mc}` : "Pick a build"}</span>
          </span>
          <ChevronDown className="ml-2 size-4 text-fg-3" />
        </button>
      )}
      items={builds.map((b) => ({
        label: b.name,
        hint: b.kind === "guild" ? "Managed by guild · locked" : `${LOADER_LABEL[b.loader]} ${b.mc}`,
        icon: b.kind === "guild" ? <Lock /> : <Cover hues={b.hues} seed={b.id} className="size-4 rounded" mark={false} fade={false} />,
        disabled: b.kind === "guild",
        onSelect: () => onChange(b.id),
      }))}
    />
  );
}

/* --------------------------------------------------------------- project card */

function ProjectCard({ p, target, installed, onOpen }: { p: StoreProject; target?: Build; installed: Set<string>; onOpen: () => void }) {
  const c = compat(p, target);
  const has = isInstalled(installed, p);
  const [busy, setBusy] = useState(false);
  return (
    <motion.div layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <Card
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => e.key === "Enter" && onOpen()}
        className="group flex h-full cursor-default flex-col p-4 transition-colors hover:border-line-2 hover:bg-ink-2/60"
      >
        <div className="flex items-start gap-3">
          <Glyph name={p.title} hue={p.hue} src={p.iconUrl} size={48} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold">{p.title}</div>
            <div className="truncate text-[12px] text-fg-3">by {p.author}</div>
          </div>
          {has ? (
            <Chip tone="ok" icon={<Check className="size-3" />}>
              Installed
            </Chip>
          ) : c.ok && p.kind !== "modpack" && target ? (
            <IconButton
              label="Quick install"
              size="sm"
              className={cn("border border-line-2 transition-opacity", busy ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}
              onClick={async (e) => {
                e.stopPropagation();
                setBusy(true);
                await installInto(p, target, installed);
                setBusy(false);
              }}
            >
              {busy ? <Spinner className="size-3.5" /> : <ArrowDownToLine className="size-3.5" />}
            </IconButton>
          ) : null}
        </div>
        <p className="mt-3 line-clamp-2 flex-1 text-[12.5px] leading-relaxed text-fg-2">{p.summary}</p>
        <div className="mt-3 flex items-center gap-3 text-[11.5px] text-fg-3">
          <span className="flex items-center gap-1">
            <Download className="size-3" /> {compact(p.downloads)}
          </span>
          <span className="flex items-center gap-1">
            <Heart className="size-3" /> {compact(p.follows)}
          </span>
          <span>{ago(p.updatedAt)}</span>
          <span className="flex-1" />
          {!has && target && (c.ok ? c.reason ? <span className="text-warn">{c.reason}</span> : <span className="text-ok">Compatible</span> : <span className="text-fg-4">{c.reason}</span>)}
        </div>
      </Card>
    </motion.div>
  );
}

function CardSkeleton() {
  return (
    <div className="flex h-[150px] flex-col rounded-2xl border border-line bg-ink-1 p-4">
      <div className="flex gap-3">
        <div className="size-12 animate-pulse rounded-[28%] bg-ink-3" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="h-3.5 w-1/2 animate-pulse rounded bg-ink-3" />
          <div className="h-3 w-1/3 animate-pulse rounded bg-ink-2" />
        </div>
      </div>
      <div className="mt-4 h-3 w-full animate-pulse rounded bg-ink-2" />
      <div className="mt-2 h-3 w-4/5 animate-pulse rounded bg-ink-2" />
    </div>
  );
}

/* -------------------------------------------------------------- project sheet */

type Async<T> = { status: "idle" | "loading" } | { status: "ready"; value: T } | { status: "error"; error: string };

function ProjectSheet({ id, target, onClose }: { id: string | null; target?: Build; onClose: () => void }) {
  const p = useCatalog((s) => (id ? s.byId[id] : undefined));
  const content = useApp((s) => s.content);
  const createBuild = useApp((s) => s.createBuild);
  const [tab, setTab] = useState<"overview" | "versions">("overview");
  const [allVersions, setAllVersions] = useState(false);
  const [detail, setDetail] = useState<Async<true>>({ status: "idle" });
  const [plan, setPlan] = useState<Async<PlanItem[]>>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const installed = useMemo(() => installedIds(target?.id, content), [target?.id, content]);

  useEffect(() => {
    setTab("overview");
    setAllVersions(false);
  }, [id]);

  // Body and versions.
  useEffect(() => {
    if (!id) return;
    const cur = useCatalog.getState().byId[id];
    if (cur?.detailed) {
      setDetail({ status: "ready", value: true });
      return;
    }
    let live = true;
    setDetail({ status: "loading" });
    loadDetail(id)
      .then(() => live && setDetail({ status: "ready", value: true }))
      .catch((e: Error) => live && setDetail({ status: "error", error: e.message }));
    return () => {
      live = false;
    };
  }, [id, attempt]);

  const c = p ? compat(p, target) : { ok: false };
  const has = p ? isInstalled(installed, p) : false;
  const canPlan = !!p && !!target && p.kind !== "modpack" && c.ok && !has && detail.status === "ready";

  // Install plan for the target build.
  useEffect(() => {
    if (!canPlan || !p || !target) {
      setPlan({ status: "idle" });
      return;
    }
    let live = true;
    setPlan({ status: "loading" });
    resolvePlan(p, target, installed)
      .then((items) => live && setPlan({ status: "ready", value: items }))
      .catch((e: Error) => live && setPlan({ status: "error", error: e.message }));
    return () => {
      live = false;
    };
  }, [canPlan, p, target, installed]);

  if (!p) return <Drawer open={false} onClose={onClose} label="Project" width={580}>{null}</Drawer>;

  const items = plan.status === "ready" ? plan.value : [];
  const deps = items.filter((x) => x.project.id !== p.id);
  const totalMB = items.reduce((a, x) => a + (x.version?.sizeKB ?? 0), 0) / 1024;
  const versions = allVersions || !target ? p.versions : p.versions.filter((v) => v.mc.includes(target.mc));
  const modrinthUrl = p.source === "modrinth" ? `https://modrinth.com/${p.kind}/${p.slug ?? p.id}` : undefined;

  const doInstall = () => {
    if (p.kind === "modpack") {
      const loader = p.loaders[0] ?? "fabric";
      const newId = createBuild({ name: p.title, mc: p.mc[0] ?? "1.21.1", loader, loaderVersion: "latest", memoryMB: 8192, hues: [p.hue, (p.hue + 60) % 360], sizeMB: 900 });
      onClose();
      go({ to: "build", id: newId });
      return;
    }
    if (!target || plan.status !== "ready") return;
    useApp.getState().installProjects(target.id, plan.value, `Installing ${p.title}`);
    onClose();
  };

  return (
    <Drawer open onClose={onClose} label={p.title} width={580}>
      <div className="relative">
        {p.bannerUrl ? (
          <div className="relative h-36 overflow-hidden bg-ink-2">
            <img src={p.bannerUrl} alt="" className="size-full object-cover opacity-80" draggable={false} />
            <div className="absolute inset-0 bg-gradient-to-t from-ink-1 via-black/20 to-transparent" />
          </div>
        ) : (
          <Cover hues={[p.hue, (p.hue + 60) % 360]} seed={p.id} className="h-36" markClassName="h-[120%] right-[4%]" />
        )}
        <IconButton label="Close" kbd="Esc" size="sm" className="absolute right-3 top-3 bg-black/50" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
        <div className="absolute -bottom-7 left-6">
          <Glyph name={p.title} hue={p.hue} src={p.iconUrl} size={64} className="ring-4 ring-ink-1" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="px-6 pt-10">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-[22px] font-semibold tracking-tight">{p.title}</h2>
              <div className="text-[12.5px] text-fg-3">
                by {p.author} · {compact(p.downloads)} downloads · updated {ago(p.updatedAt).toLowerCase()}
                {p.license ? ` · ${p.license}` : ""}
              </div>
            </div>
            {modrinthUrl && (
              <IconButton label="Copy Modrinth link" size="sm" onClick={() => copy(modrinthUrl, "Modrinth link copied")}>
                <ExternalLink className="size-4" />
              </IconButton>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Chip>{KIND_LABEL[p.kind].replace(/s$/, "")}</Chip>
            {p.categories.slice(0, 5).map((cat) => (
              <Chip key={cat}>{cat}</Chip>
            ))}
            {p.loaders.map((l) => (
              <Chip key={l} tone="info">
                {LOADER_LABEL[l]}
              </Chip>
            ))}
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-ink-2/60 p-4">
            {p.kind === "modpack" ? (
              <div className="text-[12.5px] text-fg-2">
                Modpacks become their own build: <span className="font-medium text-fg">{p.title}</span> on {LOADER_LABEL[p.loaders[0] ?? "fabric"]} {p.mc[0]}.
              </div>
            ) : has ? (
              <div className="flex items-center gap-2 text-[13px] text-ok">
                <Check className="size-4" /> Already in {target?.name}
              </div>
            ) : !c.ok ? (
              <div className="text-[13px] text-fg-2">
                Can't go into <span className="font-medium text-fg">{target?.name ?? "this build"}</span>: {c.reason?.toLowerCase()}.
              </div>
            ) : detail.status === "error" ? (
              <div className="flex items-center gap-2 text-[13px] text-bad">
                <TriangleExclamationPoint className="size-4" /> {detail.error}
                <Button size="xs" variant="ghost" className="ml-auto" icon={<RotateCw className="size-3" />} onClick={() => setAttempt((n) => n + 1)}>
                  Retry
                </Button>
              </div>
            ) : plan.status === "error" ? (
              <div className="flex items-start gap-2 text-[13px] text-warn">
                <TriangleExclamationPoint className="mt-0.5 size-4 shrink-0" /> {plan.error}
              </div>
            ) : plan.status !== "ready" ? (
              <div className="flex items-center gap-2 text-[12.5px] text-fg-3">
                <Spinner className="size-3.5" /> Checking versions and dependencies for {target?.name}…
              </div>
            ) : (
              <>
                <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Install plan</div>
                <div className="mt-2 space-y-1.5">
                  {items.map((x) => (
                    <div key={x.project.id} className="flex items-center gap-3 text-[13px]">
                      <Glyph name={x.project.title} hue={x.project.hue} src={x.project.iconUrl} size={24} />
                      <span className="min-w-0 flex-1 truncate">
                        {x.project.title}
                        {x.requiredBy && <span className="ml-2 text-[11.5px] text-fg-3">required by {x.requiredBy}</span>}
                      </span>
                      <span className="max-w-[140px] truncate font-mono text-[11px] text-fg-3">{x.version?.name.split("+")[0]}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-2 text-[11.5px] text-fg-3">
                  <ShieldCheck className="size-3.5 text-ok" /> Each file is hash-checked before it's written. {size(totalMB)} total.
                </div>
              </>
            )}
            {has && target ? (
              <Button
                variant="secondary"
                size="lg"
                className="mt-4 w-full"
                onClick={() => {
                  onClose();
                  go({ to: "build", id: target.id, tab: "content", q: p.title });
                }}
              >
                Manage in {target.name}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                className="mt-4 w-full"
                disabled={p.kind !== "modpack" && (!c.ok || plan.status !== "ready")}
                icon={<ArrowDownToLine className="size-4" />}
                onClick={doInstall}
              >
                {p.kind === "modpack" ? "Create build from pack" : deps.length ? `Install ${p.title} + ${deps.length} required` : `Install into ${target?.name ?? "build"}`}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-4 border-b border-line px-4">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "overview", label: "Overview" },
              { value: "versions", label: "Versions", badge: p.versions.length || undefined },
            ]}
          />
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {detail.status === "loading" ? (
            <div className="space-y-2.5">
              {[92, 100, 76, 88, 60].map((w, i) => (
                <div key={i} className="h-3 animate-pulse rounded bg-ink-2" style={{ width: `${w}%` }} />
              ))}
            </div>
          ) : tab === "overview" ? (
            <div className="selectable space-y-3 text-[13.5px] leading-relaxed text-fg-2">
              {p.body.map((para, i) =>
                para.startsWith(HEADING) ? (
                  <h3 key={i} className="pt-3 text-[14px] font-semibold text-fg first:pt-0">
                    {para.slice(HEADING.length)}
                  </h3>
                ) : para.startsWith("• ") ? (
                  <p key={i} className="-mt-1.5 flex gap-2.5 pl-1">
                    <span className="mt-[9px] size-1 shrink-0 rounded-full bg-fg-3" />
                    <span>{para.slice(2)}</span>
                  </p>
                ) : (
                  <p key={i}>{para}</p>
                ),
              )}
              {p.mc.length > 0 && (
                <div className="pt-2 text-[12px] text-fg-3">
                  Supports Minecraft {p.mc.slice(0, 6).join(", ")}
                  {p.mc.length > 6 ? ` and ${p.mc.length - 6} more` : ""}
                </div>
              )}
              {!!p.links?.length && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {p.links.map((l) => (
                    <Button key={l.label} size="xs" variant="secondary" icon={<ExternalLink className="size-3" />} onClick={() => copy(l.url, `${l.label} link copied`)}>
                      {l.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {target && (
                <label className="mb-3 flex items-center justify-between text-[12px] text-fg-3">
                  Only versions for {target.mc}
                  <Switch checked={!allVersions} onChange={(v) => setAllVersions(!v)} />
                </label>
              )}
              <div className="divide-y divide-line rounded-xl border border-line">
                {versions.slice(0, 80).map((v) => (
                  <div key={v.id} className="flex items-center gap-3 px-3 py-2.5 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate font-mono">{v.name}</span>
                    {v.channel === "beta" && <Chip tone="warn">Beta</Chip>}
                    {v.loaders.length > 0 && <span className="text-fg-3">{v.loaders.map((l) => LOADER_LABEL[l]).join(", ")}</span>}
                    <span className="max-w-[150px] truncate text-fg-3">{v.mc.slice(0, 3).join(", ")}{v.mc.length > 3 ? "…" : ""}</span>
                    <span className="w-16 text-right text-fg-4">{ago(v.date)}</span>
                  </div>
                ))}
                {!versions.length && <div className="px-3 py-6 text-center text-[12.5px] text-fg-3">No versions for {target?.mc}.</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </Drawer>
  );
}

/* ---------------------------------------------------------------------- page */

export function StorePage({ route }: { route: StoreRoute }) {
  const builds = useApp((s) => s.builds);
  const selectedId = useApp((s) => s.selectedId);
  const content = useApp((s) => s.content);
  const byId = useCatalog((s) => s.byId);
  const connection = useUi((s) => s.connection);
  const replace = useNav((s) => s.replace);
  const [q, setQ] = useState(route.q ?? "");
  const [kind, setKind] = useState<ProjectKind>(route.kind ?? "mod");
  const [matchOnly, setMatchOnly] = useState(true);
  const [sort, setSort] = useState<Sort>("relevance");
  const [category, setCategory] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const defaultTarget = route.target ?? builds.find((b) => b.id === selectedId && b.kind === "local")?.id ?? builds.find((b) => b.kind === "local")?.id;
  const [targetId, setTargetId] = useState(defaultTarget);
  const target = builds.find((b) => b.id === targetId);
  const installed = useMemo(() => installedIds(target?.id, content), [target?.id, content]);
  const searchRef = useRef<HTMLInputElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  useHotkey("/", () => searchRef.current?.focus());

  useEffect(() => {
    if (route.q !== undefined) setQ(route.q);
    if (route.kind) setKind(route.kind);
    if (route.target) setTargetId(route.target);
  }, [route.q, route.kind, route.target]);

  // Deep link to a project by id or slug (#/store/p/sodium).
  useEffect(() => {
    if (!route.project) return;
    const cached = useCatalog.getState().byId[route.project];
    if (cached) return setOpenId(cached.id);
    loadDetail(route.project)
      .then((p) => setOpenId(p.id))
      .catch(() => toast({ title: "Couldn't open that project", body: route.project, tone: "bad" }));
  }, [route.project]);

  const categories = useCategories(kind);
  const res = useStoreSearch({ q, kind, category, sort, fitsBuild: matchOnly ? target : undefined }, installed);
  const results = res.ids.map((id) => byId[id]).filter(Boolean);
  const showFeatured = !q && !category && sort === "relevance" && res.status === "ready" && results.length >= 6;
  const featured = showFeatured ? results.slice(0, 3) : [];
  const more = res.source === "modrinth" && res.status === "ready" && results.length < res.total;

  // Infinite scroll: load the next page when the sentinel nears the viewport.
  const { loadMore } = res;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !more) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(), { root: document.getElementById("page-scroll"), rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, loadMore]);

  if (connection === "offline") {
    return (
      <Empty
        className="h-full"
        icon={<Search className="size-5" />}
        title="The Store needs a connection"
        body="Your installed content still works. Browse again when you're back online."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] px-8 pb-36 pt-7">
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Store</h1>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-fg-3">
            <ShieldCheck className="size-3.5 text-ok" /> From Modrinth. Every file is checked before it touches your build.
          </p>
        </div>
        <TargetPicker
          target={target}
          onChange={(id) => {
            setTargetId(id);
            replace({ ...route, target: id });
          }}
        />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Input
          ref={searchRef}
          icon={res.status === "loading" && q ? <Spinner className="size-4" /> : <Search className="size-4" />}
          placeholder={`Search ${KIND_LABEL[kind].toLowerCase()}`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          right={
            q ? (
              <button type="button" aria-label="Clear" onClick={() => setQ("")} className="text-fg-3 hover:text-fg">
                <X className="size-3.5" />
              </button>
            ) : (
              <Kbd>/</Kbd>
            )
          }
          wrapClassName="h-11 flex-1 min-w-[280px] rounded-xl"
          className="text-[14px]"
        />
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            setCategory(null);
          }}
          options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        />
      </div>

      <div className="mt-3 flex items-start gap-4">
        <div className="no-scrollbar -mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-0.5">
          <button
            type="button"
            onClick={() => setCategory(null)}
            className={cn("h-7 shrink-0 rounded-full border px-3 text-[12px] transition-colors", !category ? "border-fg-2 bg-fg text-void" : "border-line text-fg-2 hover:border-line-2")}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat === category ? null : cat)}
              className={cn(
                "h-7 shrink-0 rounded-full border px-3 text-[12px] transition-colors",
                category === cat ? "border-fg-2 bg-fg text-void" : "border-line text-fg-2 hover:border-line-2",
              )}
            >
              {categoryLabel(cat)}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {target && kind !== "modpack" && (
            <label className="flex items-center gap-2 text-[12px] text-fg-3">
              Only what fits {target.name}
              <Switch checked={matchOnly} onChange={setMatchOnly} />
            </label>
          )}
          <Segmented
            size="sm"
            value={sort}
            onChange={setSort}
            options={[
              { value: "relevance", label: "Relevance" },
              { value: "downloads", label: "Popular" },
              { value: "updated", label: "Recent" },
            ]}
          />
        </div>
      </div>

      {res.status === "error" && (
        <div className="mt-5 flex items-center gap-3 rounded-xl border border-warn/30 bg-warn/[0.06] px-4 py-3 text-[12.5px]">
          <CloudOff className="size-4 shrink-0 text-warn" />
          <span className="flex-1 text-fg-2">
            <span className="font-medium text-fg">{res.error ?? "Couldn't reach Modrinth"}.</span> {res.source === "sample" ? "Showing the sample catalog for now." : "Check your connection and try again."}
          </span>
          <Button size="xs" variant="secondary" icon={<RotateCw className="size-3" />} onClick={res.retry}>
            Retry
          </Button>
        </div>
      )}

      {featured.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {featured.map((p) => (
            <button key={p.id} type="button" onClick={() => setOpenId(p.id)} className="group relative h-40 overflow-hidden rounded-2xl border border-line text-left transition-colors hover:border-line-2">
              {p.bannerUrl ? (
                <>
                  <img src={p.bannerUrl} alt="" draggable={false} className="absolute inset-0 size-full object-cover opacity-70 transition-transform duration-500 group-hover:scale-105" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent" />
                </>
              ) : (
                <Cover hues={[p.hue, (p.hue + 60) % 360]} seed={p.id} className="absolute inset-0" markClassName="h-[72%] right-[5%] top-[38%] transition-transform duration-500 group-hover:scale-105" />
              )}
              <div className="relative flex h-full flex-col justify-end p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Glyph name={p.title} hue={p.hue} src={p.iconUrl} size={28} />
                  <Chip tone="accent" icon={<Sparkles className="size-3" />} className="bg-black/50">
                    Top pick
                  </Chip>
                </div>
                <div className="text-[18px] font-semibold tracking-tight">{p.title}</div>
                <div className="line-clamp-1 max-w-[80%] text-[12.5px] text-fg-2">{p.summary}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 mt-7 flex items-center justify-between text-[12.5px] text-fg-3">
        <span>
          {res.status === "loading" && !results.length ? (
            "Searching Modrinth…"
          ) : (
            <>
              {res.total.toLocaleString()} {KIND_LABEL[kind].toLowerCase()}
              {res.hidden > 0 && matchOnly && target && kind !== "modpack" && (
                <>
                  {" "}· {res.hidden.toLocaleString()} more don't fit {target.name}.{" "}
                  <button type="button" className="text-accent hover:underline" onClick={() => setMatchOnly(false)}>
                    Show them
                  </button>
                </>
              )}
            </>
          )}
        </span>
      </div>

      {res.status === "loading" && !results.length ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : results.length ? (
        <>
          <div className={cn("grid grid-cols-1 gap-3 transition-opacity md:grid-cols-2 xl:grid-cols-3", res.status === "loading" && "opacity-50")}>
            <AnimatePresence mode="popLayout">
              {results.map((p) => (
                <ProjectCard key={p.id} p={p} target={target} installed={installed} onOpen={() => setOpenId(p.id)} />
              ))}
            </AnimatePresence>
          </div>
          <div ref={sentinel} className="flex h-16 items-center justify-center text-[12.5px] text-fg-3">
            {res.loadingMore ? (
              <span className="flex items-center gap-2">
                <Spinner className="size-3.5" /> Loading more…
              </span>
            ) : more ? (
              <Button size="sm" variant="ghost" onClick={res.loadMore}>
                Load more
              </Button>
            ) : results.length > 12 ? (
              "That's everything."
            ) : null}
          </div>
        </>
      ) : (
        <Card>
          <Empty
            icon={<Search className="size-5" />}
            title={q ? `No ${KIND_LABEL[kind].toLowerCase()} match "${q}"` : "Nothing here"}
            body={matchOnly && target && kind !== "modpack" ? `Filters only show what fits ${target.name}.` : undefined}
            action={
              matchOnly && target && kind !== "modpack" ? (
                <Button size="sm" variant="secondary" onClick={() => setMatchOnly(false)}>
                  Show everything
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      <ProjectSheet id={openId} target={target} onClose={() => setOpenId(null)} />
    </div>
  );
}
