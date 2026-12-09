import { useMemo, useState } from "react";
import { FileWarning, Plus, RotateCcw, X } from "lucide-react";
import { Button, HoldButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Empty, Segmented, Slider, Switch } from "@/components/ui/kit";
import { FORMAT_LABEL, removeFlat, sameValue, setValue, upsertFlat, type ConfigEntry, type ConfigFormat } from "@/lib/configFormats";
import { cn } from "@/lib/cn";
import { plural } from "@/lib/format";
import { resetFile, writeFile } from "@/stores/gameSettings";
import { GroupLabel, Hi, NumberField, Select, SettingRow, ShowMore, TextField } from "./controls";
import { entryMatches, fileNumber, humanize } from "./logic";
import { useFile, useParsed, useWindow } from "./useSettings";

/** The typed control for one config value. */
export function ValueControl({ entry, onSet }: { entry: ConfigEntry; onSet: (v: string) => void }) {
  const e = entry;
  if (e.type === "bool") return <Switch checked={e.value === "true"} onChange={(v) => onSet(String(v))} label={e.key} />;
  if (e.type === "int" || e.type === "float") {
    const n = Number(e.value.replace(/_/g, ""));
    const ranged = e.min !== undefined && e.max !== undefined && e.max > e.min && e.max - e.min <= 100_000 && Number.isFinite(n);
    if (ranged) {
      const span = e.max! - e.min!;
      const step = e.type === "int" ? Math.max(1, Math.round(span / 200)) : Number((span / 100).toPrecision(2));
      return (
        <div className="flex items-center gap-3">
          <div className="w-[200px]">
            <Slider value={Math.min(e.max!, Math.max(e.min!, n))} min={e.min!} max={e.max!} step={step} onChange={(v) => onSet(fileNumber(v, e.type as "int" | "float"))} />
          </div>
          <NumberField value={e.value} onCommit={onSet} int={e.type === "int"} min={e.min} max={e.max} className="w-24" ariaLabel={e.key} />
        </div>
      );
    }
    return <NumberField value={e.value} onCommit={(v) => onSet(e.type === "float" ? fileNumber(Number(v), "float", 8) : v)} int={e.type === "int"} min={e.min} max={e.max} ariaLabel={e.key} />;
  }
  if (e.type === "string" && e.choices?.length) {
    const opts = e.choices.map((c) => ({ value: c, label: humanize(c.toLowerCase()) }));
    if (e.choices.length <= 4 && e.choices.join("").length < 36) return <Segmented size="sm" value={e.value} onChange={onSet} options={opts} />;
    return <Select value={e.value} options={opts} onChange={onSet} ariaLabel={e.key} />;
  }
  if (e.type === "string") return <TextField value={e.value} onCommit={onSet} className="w-60" ariaLabel={e.key} />;
  if (e.value.includes("\n")) return <RawArea value={e.value} onCommit={onSet} />;
  return <TextField value={e.value} onCommit={onSet} mono className="w-72" ariaLabel={e.key} />;
}

function RawArea({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <textarea
      value={draft ?? value}
      spellCheck={false}
      rows={Math.min(8, value.split("\n").length)}
      onChange={(ev) => setDraft(ev.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      className="w-80 resize-y rounded-lg border border-line bg-ink-2 px-2.5 py-1.5 font-mono text-[11.5px] leading-relaxed text-fg outline-none focus:border-accent/60"
    />
  );
}

/**
 * Typed editor for a settings file, with per-key and whole-file reset and a
 * raw text view. `flat` adds "add key" and per-key remove (shader options).
 */
export function ConfigEditor({
  buildId,
  path,
  q = "",
  flat,
  title,
  emptyHint,
  bare,
}: {
  buildId: string;
  path: string;
  q?: string;
  flat?: boolean;
  title?: string;
  emptyHint?: string;
  bare?: boolean;
}) {
  const { file, error, loading } = useFile(buildId, path);
  const { parsed, defaults } = useParsed(path, file?.text, file?.defaultText);
  const [viewPref, setView] = useState<"fields" | "text">("fields");
  const format: ConfigFormat = parsed?.format ?? "raw";
  const canFields = !!parsed && format !== "raw" && !parsed.error;
  const view = canFields ? viewPref : "text";

  const entries = useMemo(() => (parsed ? parsed.entries.filter((e) => entryMatches(e, q)) : []), [parsed, q]);
  const changed = useMemo(
    () => (parsed ? parsed.entries.filter((e) => defaults.has(e.id) && !sameValue(e.value, defaults.get(e.id)!.value)).length : 0),
    [parsed, defaults],
  );
  const { shown, left, next } = useWindow(entries);
  const sections = useMemo(() => {
    const m = new Map<string, ConfigEntry[]>();
    for (const e of shown) m.set(e.section, [...(m.get(e.section) ?? []), e]);
    return [...m];
  }, [shown]);

  if (error)
    return (
      <Card className={cn(bare && "border-0 bg-transparent")}>
        <Empty icon={<FileWarning className="size-5" />} title="Couldn't open this file" body={error} />
      </Card>
    );
  if (!file || loading)
    return (
      <div className="grid h-40 place-items-center text-fg-3">
        <Spinner />
      </div>
    );

  const text = file.text;
  const set = (e: ConfigEntry, v: string) => writeFile(buildId, path, setValue(text, format, e, v));
  const added = file.defaultText !== null && !file.defaultText.trim() && text.trim();
  const fileChanged = file.defaultText !== null && file.defaultText !== text;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <div className="truncate font-mono text-[12.5px] text-fg">{title ?? path}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-fg-3">
            <span>{FORMAT_LABEL[format]}</span>
            {parsed && canFields && <span>· {plural(parsed.entries.length, "setting")}</span>}
            {changed > 0 && <span className="text-fg-2">· {changed} changed</span>}
            {added && <span className="text-fg-2">· created by CultForge</span>}
          </div>
        </div>
        {canFields && (
          <Segmented
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "fields", label: "Settings" },
              { value: "text", label: "Text" },
            ]}
          />
        )}
        <HoldButton size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} disabled={!fileChanged} onConfirm={() => void resetFile(buildId, path)} title="Hold to restore the whole file">
          Reset file
        </HoldButton>
      </div>

      {parsed?.error && (
        <div className="flex items-center gap-2 rounded-lg border border-warn/25 bg-warn/10 px-3 py-2 text-[12px] text-warn">
          <FileWarning className="size-3.5 shrink-0" />
          Couldn't read it as {FORMAT_LABEL[format]} ({parsed.error}). You can still edit the text.
        </div>
      )}

      {view === "text" ? (
        <TextView key={path} text={text} onChange={(t) => void writeFile(buildId, path, t)} />
      ) : (
        <>
          {flat && <AddKey onAdd={(k, v) => void writeFile(buildId, path, upsertFlat(text, path, k, v))} />}
          {entries.length === 0 ? (
            <Card className={cn(bare && "border-dashed")}>
              <Empty title={q ? "Nothing here matches" : "No settings in this file"} body={q ? undefined : emptyHint} className="py-8" />
            </Card>
          ) : (
            sections.map(([section, list]) => (
              <Card key={section} className="pb-1">
                {section && <GroupLabel>{section}</GroupLabel>}
                <div className={cn("px-5", !section && "pt-1")}>
                  {list.map((e) => {
                    const def = defaults.get(e.id);
                    const isChanged = def ? !sameValue(e.value, def.value) : false;
                    const human = humanize(e.key);
                    return (
                      <SettingRow
                        key={e.id}
                        q={q}
                        title={human}
                        changed={isChanged || (!def && file.defaultText !== null)}
                        hint={
                          <>
                            {human !== e.key && (
                              <span className="mr-1.5 font-mono text-[11px] text-fg-4">
                                <Hi text={e.key} q={q} />
                              </span>
                            )}
                            {e.hint && <Hi text={e.hint} q={q} />}
                            {isChanged && def && <span className="ml-1.5 text-fg-4">Default: {def.value.length > 40 ? `${def.value.slice(0, 40)}…` : def.value}</span>}
                          </>
                        }
                        onReset={def ? () => void writeFile(buildId, path, setValue(text, format, e, def.value)) : undefined}
                        resetTitle={def ? `Reset to ${def.value.length > 24 ? "default" : def.value}` : undefined}
                      >
                        <ValueControl entry={e} onSet={(v) => void set(e, v)} />
                        {flat && (
                          <button
                            type="button"
                            aria-label={`Remove ${e.key}`}
                            title="Remove (use the default)"
                            onClick={() => void writeFile(buildId, path, removeFlat(text, path, e.key))}
                            className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-bad"
                          >
                            <X className="size-3.5" />
                          </button>
                        )}
                      </SettingRow>
                    );
                  })}
                </div>
              </Card>
            ))
          )}
          <ShowMore left={left} onClick={next} />
        </>
      )}
    </div>
  );
}

function TextView({ text, onChange }: { text: string; onChange: (t: string) => void }) {
  return (
    <textarea
      value={text}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
      className="selectable block h-[520px] w-full resize-y rounded-2xl border border-line bg-ink-1 p-4 font-mono text-[12px] leading-relaxed text-fg-2 outline-none [tab-size:4] focus:border-accent/50 focus:text-fg"
    />
  );
}

function AddKey({ onAdd }: { onAdd: (key: string, value: string) => void }) {
  const [k, setK] = useState("");
  const [v, setV] = useState("");
  const ok = /^[^\s=:#!]+$/.test(k.trim()) && v.trim() !== "";
  const add = () => {
    if (!ok) return;
    onAdd(k.trim(), v.trim());
    setK("");
    setV("");
  };
  return (
    <div className="flex items-center gap-2">
      <input
        value={k}
        onChange={(e) => setK(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
        placeholder="OPTION_NAME"
        spellCheck={false}
        aria-label="Option name"
        className="h-8 w-56 rounded-lg border border-line bg-ink-2 px-2.5 font-mono text-[12px] text-fg outline-none placeholder:text-fg-4 focus:border-accent/60"
      />
      <span className="text-fg-4">=</span>
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
        placeholder="value"
        spellCheck={false}
        aria-label="Option value"
        className="h-8 w-40 rounded-lg border border-line bg-ink-2 px-2.5 font-mono text-[12px] text-fg outline-none placeholder:text-fg-4 focus:border-accent/60"
      />
      <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} disabled={!ok} onClick={add}>
        Add
      </Button>
      <Chip className="ml-auto">Only changed options are stored</Chip>
    </div>
  );
}
