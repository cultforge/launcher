import { useEffect, useMemo, useState } from "react";
import { ChevronDown, FileWarning, Info, Search } from "lucide-react";
import { Card, Empty, Glyph, Input } from "@/components/ui/kit";
import { Spinner } from "@/components/ui/Button";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { parseConfig } from "@/lib/configFormats";
import { size } from "@/lib/format";
import { isModConfig, loadMany, useGameSettings } from "@/stores/gameSettings";
import type { InstanceFileInfo } from "@/backend/instanceFiles";
import { ConfigEditor } from "./ConfigEditor";
import { Heading, Hi, ShowMore } from "./controls";
import { entryMatches, matches, modKey, modLabel } from "./logic";
import { useFileList, useWindow } from "./useSettings";

export function ModConfigsSection({ build, q }: { build: Build; q: string }) {
  const { list, error } = useFileList(build.id);
  const files = useGameSettings((s) => s.byBuild[build.id]?.files);
  const [local, setLocal] = useState("");
  const query = q || local;
  const configs = useMemo(() => (list ?? []).filter((f) => isModConfig(f.path)), [list]);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // Searching inside files: load them (small ones) in the background.
  useEffect(() => {
    if (query.length < 2 || !configs.length) return;
    void loadMany(build.id, configs.map((f) => f.path));
  }, [query, configs, build.id]);
  const errors = useGameSettings((s) => s.byBuild[build.id]?.errors);
  const searching = query.length >= 2 && configs.some((f) => f.sizeBytes <= 256 * 1024 && !files?.[f.path] && !errors?.[f.path]);

  const hits = useMemo(() => {
    const m = new Map<string, number>();
    if (!query) return m;
    for (const f of configs) {
      const st = files?.[f.path];
      const n = st ? parseConfig(f.path, st.text).entries.filter((e) => entryMatches(e, query)).length : 0;
      if (n || matches(query, f.path, modLabel(modKey(f.path)))) m.set(f.path, n);
    }
    return m;
  }, [configs, files, query]);

  const groups = useMemo(() => {
    const m = new Map<string, InstanceFileInfo[]>();
    for (const f of configs) {
      if (query && !hits.has(f.path)) continue;
      const k = modKey(f.path);
      m.set(k, [...(m.get(k) ?? []), f]);
    }
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  }, [configs, hits, query]);
  const { shown, left, next } = useWindow(groups, 120);

  const current = selected && configs.some((f) => f.path === selected) && (!query || hits.has(selected)) ? selected : (groups[0]?.[1][0]?.path ?? null);

  if (!list)
    return (
      <div className="grid h-40 place-items-center text-fg-3">
        <Spinner />
      </div>
    );

  return (
    <div className="space-y-4">
      <Heading
        title="Mod configs"
        hint={`${configs.length} files in config/${configs.some((f) => f.path.startsWith("defaultconfigs/")) ? " and defaultconfigs/" : ""}. Mods read them at start-up.`}
      />
      {build.kind === "guild" && (
        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-ink-1 px-3 py-2 text-[12.5px] text-fg-2">
          <Info className="size-3.5 shrink-0 text-fg-3" />
          Guild syncs can put back the guild's versions of these files.
        </div>
      )}
      {error && (
        <Card>
          <Empty icon={<FileWarning className="size-5" />} title="Couldn't list config files" body={error} />
        </Card>
      )}
      {!error && configs.length === 0 ? (
        <Card>
          <Empty
            icon={<FileWarning className="size-5" />}
            title="No mod configs yet"
            body={build.loader === "vanilla" ? "Vanilla builds don't have mods." : "Mods write their config files the first time the game starts. Play once, then come back."}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-12 lg:col-span-4">
            <Card className="sticky top-16 flex max-h-[calc(100vh-140px)] flex-col overflow-hidden">
              {!q && (
                <div className="border-b border-line p-2">
                  <Input icon={<Search className="size-3.5" />} placeholder="Search mods and keys" value={local} onChange={(e) => setLocal(e.target.value)} wrapClassName="h-8" />
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                {searching && <div className="px-2 py-1 text-[11.5px] text-fg-3">Searching inside files…</div>}
                {groups.length === 0 && !searching && <div className="px-3 py-6 text-center text-[12.5px] text-fg-3">Nothing matches.</div>}
                {shown.map(([key, fs]) => {
                  const single = fs.length === 1;
                  const expanded = open[key] ?? (!!query || fs.some((f) => f.path === current));
                  return (
                    <div key={key}>
                      <button
                        type="button"
                        onClick={() => (single ? setSelected(fs[0].path) : setOpen((o) => ({ ...o, [key]: !expanded })))}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]",
                          single && fs[0].path === current && "bg-white/[0.06]",
                        )}
                      >
                        <Glyph name={modLabel(key)} hue={hueOf(key)} size={22} />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">
                          <Hi text={modLabel(key)} q={query} />
                        </span>
                        {single ? (
                          <Count n={hits.get(fs[0].path)} />
                        ) : (
                          <>
                            <span className="text-[11px] text-fg-4 tabular">{fs.length}</span>
                            <ChevronDown className={cn("size-3.5 text-fg-4 transition-transform", expanded && "rotate-180")} />
                          </>
                        )}
                      </button>
                      {!single && expanded && (
                        <div className="mb-1 ml-[19px] border-l border-line pl-2">
                          {fs.map((f) => (
                            <FileButton key={f.path} f={f} on={f.path === current} q={query} n={hits.get(f.path)} onClick={() => setSelected(f.path)} />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <ShowMore left={left} page={120} onClick={next} />
              </div>
            </Card>
          </div>
          <div className="col-span-12 min-w-0 lg:col-span-8">
            {current ? (
              (configs.find((f) => f.path === current)?.sizeBytes ?? 0) > 1024 * 1024 ? (
                <Card>
                  <Empty icon={<FileWarning className="size-5" />} title="This file is too big to edit here" body="Files over 1 MB stay as they are. Open the build folder to edit it." />
                </Card>
              ) : (
                <ConfigEditor key={current} buildId={build.id} path={current} q={query} />
              )
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function hueOf(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

function Count({ n }: { n?: number }) {
  if (!n) return null;
  return <span className="rounded-full bg-white/[0.07] px-1.5 text-[10.5px] font-semibold text-fg-2 tabular">{n}</span>;
}

function FileButton({ f, on, q, n, onClick }: { f: InstanceFileInfo; on: boolean; q: string; n?: number; onClick: () => void }) {
  const name = f.path.split("/").slice(f.path.split("/").length > 2 ? 2 : 1).join("/");
  return (
    <button
      type="button"
      onClick={onClick}
      title={f.path}
      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-white/[0.04]", on && "bg-white/[0.06]")}
    >
      <span className={cn("min-w-0 flex-1 truncate font-mono text-[11.5px]", on ? "text-fg" : "text-fg-2")}>
        {f.path.startsWith("defaultconfigs/") && <span className="text-fg-4">defaults/</span>}
        <Hi text={name} q={q} />
      </span>
      <Count n={n} />
      <span className="shrink-0 text-[10.5px] text-fg-4 tabular">{size(f.sizeBytes / 1_048_576)}</span>
    </button>
  );
}
