import { useState } from "react";
import { motion } from "motion/react";
import { Check, Search, Sun, TriangleAlert } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Chip, Empty, Glyph } from "@/components/ui/kit";
import type { Build, ContentItem } from "@/data/types";
import { cn } from "@/lib/cn";
import { go } from "@/stores/nav";
import { activeShader, setActiveShader, shaderBackend, shaderFileName, shaderOptionsPath, type ShaderBackend } from "@/stores/gameSettings";
import { useApp } from "@/stores/app";
import { ConfigEditor } from "./ConfigEditor";
import { GroupLabel, Heading, Hi } from "./controls";
import { matches } from "./logic";
import { useFile, useFileList } from "./useSettings";

const BACKEND_LABEL: Record<ShaderBackend, string> = { iris: "Iris", oculus: "Oculus", optifine: "OptiFine", none: "" };

export function ShadersSection({ build, q }: { build: Build; q: string }) {
  const content = useApp((s) => s.content);
  const packs = content.filter((c) => c.buildId === build.id && c.kind === "shader");
  const modNames = content.filter((c) => c.buildId === build.id && c.kind === "mod").map((c) => `${c.name} ${c.fileName ?? ""}`);
  const { list } = useFileList(build.id);
  const sb = shaderBackend(build.loader, (list ?? []).map((f) => f.path), modNames);
  const { file, loading } = useFile(build.id, sb.file);
  const [inspect, setInspect] = useState<string | null>(null);

  if (sb.kind === "none" || !sb.file)
    return (
      <div>
        <Heading title="Shaders" />
        <Card>
          <Empty
            icon={<Sun className="size-5" />}
            title="Shaders need a mod loader"
            body="Vanilla Minecraft can't load shader packs. Use a Fabric or NeoForge build with Iris, or Forge with Oculus."
          />
        </Card>
      </div>
    );

  const active = file ? activeShader(sb.kind, file.text, sb.file) : null;
  const loaderMissing = modNames.length > 0 && !modNames.some((n) => (sb.kind === "optifine" ? /optifine|optifabric/i : sb.kind === "oculus" ? /oculus/i : /\biris\b/i).test(n));
  const options = [{ file: null as string | null, item: null as ContentItem | null }, ...packs.map((p) => ({ file: shaderFileName(p), item: p }))].filter(
    (o) => !q || (o.item ? matches(q, o.item.name, o.file) : matches(q, "off", "no shaders")),
  );
  if (active && !packs.some((p) => shaderFileName(p) === active)) options.push({ file: active, item: null });
  const shown = inspect ?? active ?? (packs[0] ? shaderFileName(packs[0]) : null);

  return (
    <div className="space-y-4">
      <Heading
        title="Shaders"
        hint={
          <>
            Uses {BACKEND_LABEL[sb.kind]} · <span className="font-mono text-[11.5px]">{sb.file}</span>
          </>
        }
      />
      {loaderMissing && (
        <div className="flex items-center gap-2.5 rounded-xl border border-warn/25 bg-warn/10 px-3 py-2 text-[12.5px] text-warn">
          <TriangleAlert className="size-3.5 shrink-0" />
          <span className="flex-1">{BACKEND_LABEL[sb.kind]} isn't in this build's mods, so shader packs won't load.</span>
          {sb.kind !== "optifine" && (
            <Button size="xs" variant="outline" className="text-fg" icon={<Search className="size-3" />} onClick={() => go({ to: "store", q: BACKEND_LABEL[sb.kind], kind: "mod", target: build.id })}>
              Find {BACKEND_LABEL[sb.kind]}
            </Button>
          )}
        </div>
      )}

      <Card className="pb-2">
        <GroupLabel>Active pack</GroupLabel>
        {loading || !file ? (
          <div className="grid h-24 place-items-center text-fg-3">
            <Spinner />
          </div>
        ) : (
          <div role="radiogroup" aria-label="Shader pack" className="grid grid-cols-1 gap-2 px-3 pt-1 md:grid-cols-2">
            {options.map((o) => {
              const on = (o.file ?? null) === active;
              return (
                <button
                  key={o.file ?? "off"}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    if (!on) void setActiveShader(build.id, sb.kind, sb.file!, o.file);
                    if (o.file) setInspect(o.file);
                  }}
                  className={cn(
                    "relative flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                    on ? "border-accent/40 bg-accent/[0.06]" : "border-line bg-ink-2/40 hover:border-line-2 hover:bg-ink-2",
                  )}
                >
                  {o.item ? (
                    <Glyph name={o.item.name} hue={o.item.hue} size={32} />
                  ) : (
                    <span className="grid size-8 place-items-center rounded-[28%] border border-line bg-ink-3 text-fg-3">
                      <Sun className="size-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-fg">
                      {o.item ? <Hi text={o.item.name} q={q} /> : o.file ? o.file : "Off"}
                    </span>
                    <span className="block truncate text-[11.5px] text-fg-3">{o.item ? o.file : o.file ? "Not in shaderpacks" : "Plain Minecraft lighting"}</span>
                  </span>
                  {on && (
                    <motion.span layoutId={`shader-on-${build.id}`} className="grid size-5 place-items-center rounded-full bg-accent text-accent-ink">
                      <Check className="size-3" />
                    </motion.span>
                  )}
                </button>
              );
            })}
            {packs.length === 0 && <p className="px-1 py-2 text-[12px] text-fg-3 md:col-span-2">No shader packs installed. Add some from the Store.</p>}
          </div>
        )}
      </Card>

      {shown && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 px-1">
            <span className="text-[13px] font-semibold text-fg">Pack options</span>
            {packs.length > 1 &&
              packs.map((p) => {
                const f = shaderFileName(p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setInspect(f)}
                    className={cn("rounded-full border px-2.5 py-0.5 text-[11.5px] transition-colors", f === shown ? "border-line-2 bg-ink-3 text-fg" : "border-line text-fg-3 hover:text-fg-2")}
                  >
                    {p.name}
                  </button>
                );
              })}
            {shown === active && <Chip tone="accent">Active</Chip>}
          </div>
          <ConfigEditor
            key={shown}
            buildId={build.id}
            path={shaderOptionsPath(shown)}
            q={q}
            flat
            title={`shaderpacks/${shown}.txt`}
            emptyHint="The pack is using its own defaults. Change options in game (Video settings → Shader packs → Options), or add one here by name."
          />
        </div>
      )}

      <details className="group">
        <summary className="cursor-pointer list-none px-1 text-[13px] font-semibold text-fg-2 hover:text-fg">
          {BACKEND_LABEL[sb.kind]} settings <span className="text-[12px] font-normal text-fg-3">· everything in {sb.file}</span>
        </summary>
        <div className="mt-2">
          <ConfigEditor buildId={build.id} path={sb.file} q={q} />
        </div>
      </details>
    </div>
  );
}
