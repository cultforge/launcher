import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownToLine, Check, ChevronDown, Download, Heart, Lock, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { Cover } from "@/components/ui/Art";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, Chip, Empty, Glyph, Input, Segmented, Switch, Tabs } from "@/components/ui/kit";
import { Drawer, Menu } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import { projects } from "@/data/mock";
import type { Build, ProjectKind, StoreProject } from "@/data/types";
import { compat, installedIds, installPlan } from "@/lib/compat";
import { cn } from "@/lib/cn";
import { ago, compact, KIND_LABEL, LOADER_LABEL, size } from "@/lib/format";
import { useHotkey } from "@/lib/hooks";
import { useApp } from "@/stores/app";
import { go, useNav, type Route } from "@/stores/nav";
import { useUi } from "@/stores/ui";

type StoreRoute = Extract<Route, { to: "store" }>;
const KINDS: ProjectKind[] = ["mod", "shader", "resourcepack", "datapack", "modpack"];
type Sort = "relevance" | "downloads" | "updated";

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

function ProjectCard({ p, target, installed, onOpen, onQuick }: { p: StoreProject; target?: Build; installed: boolean; onOpen: () => void; onQuick: () => void }) {
  const c = compat(p, target);
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <Card
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => e.key === "Enter" && onOpen()}
        className="group flex h-full cursor-default flex-col p-4 transition-colors hover:border-line-2 hover:bg-ink-2/60"
      >
        <div className="flex items-start gap-3">
          <Glyph name={p.title} hue={p.hue} size={48} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold">{p.title}</div>
            <div className="truncate text-[12px] text-fg-3">by {p.author}</div>
          </div>
          {installed ? (
            <Chip tone="ok" icon={<Check className="size-3" />}>
              Installed
            </Chip>
          ) : c.ok && p.kind !== "modpack" ? (
            <IconButton
              label="Quick install"
              size="sm"
              className="border border-line-2 opacity-0 transition-opacity group-hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation();
                onQuick();
              }}
            >
              <ArrowDownToLine className="size-3.5" />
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
          {!installed && (c.ok ? c.reason ? <span className="text-warn">{c.reason}</span> : <span className="text-ok">Compatible</span> : <span className="text-fg-4">{c.reason}</span>)}
        </div>
      </Card>
    </motion.div>
  );
}

/* -------------------------------------------------------------- project sheet */

function ProjectSheet({ p, target, onClose }: { p: StoreProject | null; target?: Build; onClose: () => void }) {
  const content = useApp((s) => s.content);
  const install = useApp((s) => s.installProjects);
  const createBuild = useApp((s) => s.createBuild);
  const [tab, setTab] = useState<"overview" | "versions">("overview");
  const [allVersions, setAllVersions] = useState(false);
  useEffect(() => {
    setTab("overview");
    setAllVersions(false);
  }, [p?.id]);
  const installed = useMemo(() => installedIds(target?.id, content), [target?.id, content]);
  if (!p) return <Drawer open={false} onClose={onClose} label="Project" width={560}>{null}</Drawer>;

  const c = compat(p, target);
  const isInstalled = installed.has(p.id);
  const plan = installPlan(p, installed);
  const deps = plan.filter((x) => x.id !== p.id);
  const total = plan.reduce((a, x) => a + (x.versions[0]?.sizeKB ?? 0), 0) / 1024;
  const versions = allVersions || !target ? p.versions : p.versions.filter((v) => v.mc.includes(target.mc));

  const doInstall = () => {
    if (p.kind === "modpack") {
      const loader = p.loaders[0] ?? "fabric";
      const id = createBuild({ name: p.title, mc: p.mc[0], loader, loaderVersion: "latest", memoryMB: 8192, hues: [p.hue, (p.hue + 60) % 360], sizeMB: 900 });
      onClose();
      go({ to: "build", id });
      return;
    }
    if (!target) return;
    install(target.id, plan.map((x) => x.id), `Installing ${p.title}`);
    onClose();
  };

  return (
    <Drawer open onClose={onClose} label={p.title} width={580}>
      <div className="relative">
        <Cover hues={[p.hue, (p.hue + 60) % 360]} seed={p.id} className="h-36" markClassName="h-[120%] right-[4%]" />
        <IconButton label="Close" kbd="Esc" size="sm" className="absolute right-3 top-3 bg-black/40" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
        <div className="absolute -bottom-7 left-6">
          <Glyph name={p.title} hue={p.hue} size={64} className="ring-4 ring-ink-1" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="px-6 pt-10">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[22px] font-semibold tracking-tight">{p.title}</h2>
              <div className="text-[12.5px] text-fg-3">
                by {p.author} · {compact(p.downloads)} downloads · updated {ago(p.updatedAt).toLowerCase()}
              </div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Chip>{KIND_LABEL[p.kind].replace(/s$/, "")}</Chip>
            {p.categories.map((cat) => (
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
            ) : isInstalled ? (
              <div className="flex items-center gap-2 text-[13px] text-ok">
                <Check className="size-4" /> Already in {target?.name}
              </div>
            ) : c.ok ? (
              <>
                <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Install plan</div>
                <div className="mt-2 space-y-1.5">
                  {plan.map((x) => (
                    <div key={x.id} className="flex items-center gap-3 text-[13px]">
                      <Glyph name={x.title} hue={x.hue} size={24} />
                      <span className="flex-1">
                        {x.title}
                        {x.id !== p.id && <span className="ml-2 text-[11.5px] text-fg-3">required by {p.title}</span>}
                      </span>
                      <span className="font-mono text-[11px] text-fg-3">{x.versions[0]?.name.split("+")[0]}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-2 text-[11.5px] text-fg-3">
                  <ShieldCheck className="size-3.5 text-ok" /> Each file is hash-checked before it's written. {size(total)} total.
                </div>
              </>
            ) : (
              <div className="text-[13px] text-fg-2">
                Can't go into <span className="font-medium text-fg">{target?.name ?? "this build"}</span>: {c.reason?.toLowerCase()}.
              </div>
            )}
            <Button
              variant="primary"
              size="lg"
              className="mt-4 w-full"
              disabled={p.kind !== "modpack" && (!c.ok || isInstalled)}
              icon={<ArrowDownToLine className="size-4" />}
              onClick={doInstall}
            >
              {p.kind === "modpack" ? "Create build from pack" : deps.length ? `Install ${p.title} + ${deps.length} required` : `Install into ${target?.name ?? "build"}`}
            </Button>
          </div>
        </div>

        <div className="mt-4 border-b border-line px-4">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "overview", label: "Overview" },
              { value: "versions", label: "Versions", badge: p.versions.length },
            ]}
          />
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === "overview" ? (
            <div className="selectable space-y-3 text-[13.5px] leading-relaxed text-fg-2">
              {p.body.map((para) => (
                <p key={para}>{para}</p>
              ))}
              <div className="pt-2 text-[12px] text-fg-3">Supports Minecraft {p.mc.slice(0, 4).join(", ")}{p.mc.length > 4 ? "…" : ""}</div>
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
                {versions.map((v) => (
                  <div key={v.id} className="flex items-center gap-3 px-3 py-2.5 text-[12.5px]">
                    <span className="flex-1 font-mono">{v.name}</span>
                    {v.channel === "beta" && <Chip tone="warn">Beta</Chip>}
                    <span className="text-fg-3">{v.mc.join(", ")}</span>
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
  const install = useApp((s) => s.installProjects);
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
  useHotkey("/", () => searchRef.current?.focus());

  useEffect(() => {
    if (route.q !== undefined) setQ(route.q);
    if (route.kind) setKind(route.kind);
    if (route.target) setTargetId(route.target);
  }, [route.q, route.kind, route.target]);

  const categories = useMemo(() => [...new Set(projects.filter((p) => p.kind === kind).flatMap((p) => p.categories))], [kind]);
  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    let list = projects.filter((p) => p.kind === kind);
    if (query) list = list.filter((p) => `${p.title} ${p.author} ${p.summary} ${p.categories.join(" ")}`.toLowerCase().includes(query));
    if (category) list = list.filter((p) => p.categories.includes(category));
    if (matchOnly && target && kind !== "modpack") list = list.filter((p) => compat(p, target).ok || installed.has(p.id));
    if (sort === "downloads") list = [...list].sort((a, b) => b.downloads - a.downloads);
    if (sort === "updated") list = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    if (sort === "relevance")
      list = [...list].sort(
        (a, b) =>
          (query ? Number(b.title.toLowerCase().startsWith(query)) - Number(a.title.toLowerCase().startsWith(query)) : 0) ||
          Number(installed.has(a.id)) - Number(installed.has(b.id)) ||
          b.downloads - a.downloads,
      );
    return list;
  }, [q, kind, category, matchOnly, target, installed, sort]);
  const hidden = projects.filter((p) => p.kind === kind).length - results.length;
  const featured = projects.filter((p) => p.featured && p.kind === kind);
  const open = projects.find((p) => p.id === openId) ?? null;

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
        <TargetPicker target={target} onChange={(id) => { setTargetId(id); replace({ ...route, target: id }); }} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Input
          ref={searchRef}
          icon={<Search className="size-4" />}
          placeholder={`Search ${KIND_LABEL[kind].toLowerCase()}`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          right={q ? <button type="button" aria-label="Clear" onClick={() => setQ("")} className="text-fg-3 hover:text-fg"><X className="size-3.5" /></button> : <Kbd>/</Kbd>}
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

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategory(null)}
          className={cn("h-7 rounded-full border px-3 text-[12px] transition-colors", !category ? "border-fg-2 bg-fg text-void" : "border-line text-fg-2 hover:border-line-2")}
        >
          All
        </button>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat === category ? null : cat)}
            className={cn("h-7 rounded-full border px-3 text-[12px] transition-colors", category === cat ? "border-fg-2 bg-fg text-void" : "border-line text-fg-2 hover:border-line-2")}
          >
            {cat}
          </button>
        ))}
        <div className="flex-1" />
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

      {!q && !category && featured.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {featured.slice(0, 3).map((p, i) => (
            <button key={p.id} type="button" onClick={() => setOpenId(p.id)} className={cn("group overflow-hidden rounded-2xl border border-line text-left transition-colors hover:border-line-2", i === 0 && "md:col-span-1")}>
              <Cover hues={[p.hue, (p.hue + 60) % 360]} seed={p.id} className="h-40" markClassName="h-[72%] right-[5%] top-[38%] transition-transform duration-500 group-hover:scale-105">
                <div className="flex h-full flex-col justify-end p-4">
                  <Chip tone="accent" icon={<Sparkles className="size-3" />} className="mb-2 self-start bg-black/50">
                    Featured
                  </Chip>
                  <div className="text-[18px] font-semibold tracking-tight">{p.title}</div>
                  <div className="line-clamp-1 max-w-[62%] text-[12.5px] text-fg-2">{p.summary}</div>
                </div>
              </Cover>
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 mt-7 flex items-center justify-between text-[12.5px] text-fg-3">
        <span>
          {results.length} {KIND_LABEL[kind].toLowerCase()}
          {hidden > 0 && matchOnly && target && kind !== "modpack" && (
            <>
              {" "}· {hidden} hidden because they don't fit {target.name}.{" "}
              <button type="button" className="text-accent hover:underline" onClick={() => setMatchOnly(false)}>
                Show them
              </button>
            </>
          )}
        </span>
      </div>

      {results.length ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {results.map((p) => (
              <ProjectCard
                key={p.id}
                p={p}
                target={target}
                installed={installed.has(p.id)}
                onOpen={() => setOpenId(p.id)}
                onQuick={() => target && install(target.id, installPlan(p, installed).map((x) => x.id), `Installing ${p.title}`)}
              />
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <Card>
          <Empty
            icon={<Search className="size-5" />}
            title={q ? `No ${KIND_LABEL[kind].toLowerCase()} match "${q}"` : "Nothing here"}
            body={matchOnly && target ? `Filters only show what fits ${target.name}.` : undefined}
            action={
              matchOnly && target ? (
                <Button size="sm" variant="secondary" onClick={() => setMatchOnly(false)}>
                  Show everything
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      <ProjectSheet p={open} target={target} onClose={() => setOpenId(null)} />
    </div>
  );
}
