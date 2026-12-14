/**
 * Edit a set of game options (options.txt keys) that a layer sets: global
 * defaults, a play profile or one build. Only keys you add are written at
 * launch; everything else is left as the game has it.
 */
import { Plus, X } from "lucide-react";
import { Segmented, Slider, Switch } from "@/components/ui/kit";
import { Select } from "@/components/build/settings/controls";
import { PROFILE_OPTIONS, toDisplay, toFile, type GameValues } from "@/lib/options/gameOptions";
import type { McOption } from "@/components/build/settings/mcOptions";

function Control({ o, value, onSet }: { o: McOption; value: string; onSet: (v: string) => void }) {
  const c = o.control;
  if (c.kind === "toggle") return <Switch checked={value === "true"} onChange={(v) => onSet(String(v))} label={o.label} />;
  if (c.kind === "choice") {
    if (c.options.length <= 4) return <Segmented size="sm" value={value} onChange={onSet} options={c.options} />;
    return <Select value={value} options={c.options} onChange={onSet} ariaLabel={o.label} />;
  }
  const d = toDisplay(o, value);
  const fmt = c.format ?? ((v: number) => String(v));
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 text-right text-[12px] font-medium text-fg-2 tabular">{Number.isFinite(d) ? fmt(Math.round(d * 100) / 100) : value}</span>
      <div className="w-[200px]">
        <Slider value={Math.min(c.max, Math.max(c.min, Number.isFinite(d) ? d : c.min))} min={c.min} max={c.max} step={c.step} format={fmt} onChange={(n) => onSet(toFile(o, n))} />
      </div>
    </div>
  );
}

export function GameValuesEditor({ values, onChange, empty = "Nothing set here: the game keeps its own value." }: { values: GameValues; onChange: (v: GameValues) => void; empty?: string }) {
  const set = PROFILE_OPTIONS.filter((o) => values[o.key] !== undefined);
  const free = PROFILE_OPTIONS.filter((o) => values[o.key] === undefined);
  return (
    <div>
      {set.length === 0 && <div className="py-3 text-[12.5px] text-fg-3">{empty}</div>}
      {set.map((o) => (
        <div key={o.key} className="flex items-center justify-between gap-6 border-b border-line py-2.5 last:border-0">
          <div className="min-w-0 text-[13px]">
            {o.label}
            <span className="ml-2 font-mono text-[10.5px] text-fg-4">{o.key}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Control o={o} value={values[o.key]} onSet={(v) => onChange({ ...values, [o.key]: v })} />
            <button
              type="button"
              aria-label={`Stop setting ${o.label}`}
              title="Stop setting this"
              className="grid size-7 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-white/[0.06] hover:text-fg"
              onClick={() => {
                const next = { ...values };
                delete next[o.key];
                onChange(next);
              }}
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ))}
      {free.length > 0 && (
        <div className="flex items-center gap-2 py-3">
          <Plus className="size-3.5 text-fg-3" />
          <Select
            value=""
            ariaLabel="Add a game option"
            options={[{ value: "", label: "Add an option…" }, ...free.map((o) => ({ value: o.key, label: o.label }))]}
            onChange={(k) => {
              const o = PROFILE_OPTIONS.find((x) => x.key === k);
              if (o) onChange({ ...values, [k]: o.def });
            }}
          />
        </div>
      )}
    </div>
  );
}
