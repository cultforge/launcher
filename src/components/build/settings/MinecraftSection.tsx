import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Info, Keyboard, RotateCcw, TriangleAlert } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Chip, Empty, Segmented, Slider, Switch } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { sameValue, setValue, setValues, type ConfigEntry } from "@/lib/configFormats";
import type { InstanceOverrides } from "@/lib/options/profiles";
import { resetFile, writeFile } from "@/stores/gameSettings";
import { planLaunch, readOverrides } from "@/stores/native";
import { useUi } from "@/stores/ui";
import { GroupLabel, Heading, Hi, ResetButton, Select, SettingRow, ShowMore, TextField } from "./controls";
import { fileNumber, matches } from "./logic";
import { keybindInfo, keyFromCode, keyFromMouse, keyLabel, MC_GROUPS, MC_OPTION, MC_OPTIONS, VANILLA_KEYS, type McOption } from "./mcOptions";
import { useFile, useParsed, useWindow } from "./useSettings";

const PATH = "options.txt";
type View = "settings" | "keys" | "all";

export function MinecraftSection({ build, q }: { build: Build; q: string }) {
  const { file, error, loading } = useFile(build.id, PATH);
  const { parsed, defaults } = useParsed(PATH, file?.text, file?.defaultText);
  const [view, setView] = useState<View>("settings");
  const byKey = useMemo(() => new Map((parsed?.entries ?? []).map((e) => [e.key, e])), [parsed]);

  if (error) return <Card><Empty icon={<TriangleAlert className="size-5" />} title="Couldn't read options.txt" body={error} /></Card>;
  if (!file || loading) return <div className="grid h-40 place-items-center text-fg-3"><Spinner /></div>;
  if (!file.exists || !parsed)
    return (
      <Card>
        <Empty
          icon={<Keyboard className="size-5" />}
          title="No options.txt yet"
          body="Minecraft creates it the first time this build starts. Play once, then tune everything here."
        />
      </Card>
    );

  const text = file.text;
  const set = (e: ConfigEntry, v: string) => void writeFile(build.id, PATH, setValue(text, "options", e, v));
  const vanillaDefault = (key: string): string | undefined => {
    const o = MC_OPTION.get(key);
    if (o) return o.def;
    if (key.startsWith("key_")) return VANILLA_KEYS[key.slice(4)] ?? defaults.get(key)?.value;
    return defaults.get(key)?.value;
  };
  const resetVanilla = () => {
    const changes: Record<string, string> = {};
    for (const e of parsed.entries) {
      const d = MC_OPTION.get(e.key)?.def ?? (e.key.startsWith("key_") ? VANILLA_KEYS[e.key.slice(4)] : undefined);
      if (d !== undefined) changes[e.id] = d;
    }
    void writeFile(build.id, PATH, setValues(text, PATH, changes));
  };

  return (
    <div className="space-y-4">
      <Heading
        title="Minecraft"
        hint="options.txt. The game reads it when it starts, so changes apply next launch."
        action={
          <>
            <Segmented
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "settings", label: "Settings" },
                { value: "keys", label: "Key binds" },
                { value: "all", label: "All keys", count: parsed.entries.length },
              ]}
            />
            <Menu
              width={260}
              trigger={({ toggle }) => (
                <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} iconRight={<ChevronDown className="size-3.5" />} onClick={toggle}>
                  Reset
                </Button>
              )}
              items={[
                { label: "Vanilla defaults", hint: "Every known option and vanilla key bind", icon: <RotateCcw />, onSelect: resetVanilla },
                {
                  label: "As first seen",
                  hint: "Restore the file from before CultForge changed it",
                  icon: <RotateCcw />,
                  disabled: file.defaultText === null || file.defaultText === text,
                  onSelect: () => void resetFile(build.id, PATH),
                },
              ]}
            />
          </>
        }
      />
      <ManagedNote build={build} />
      {view === "settings" && <SettingsView entries={byKey} q={q} set={set} writeAll={(changes) => void writeFile(build.id, PATH, setValues(text, PATH, changes))} />}
      {view === "keys" && <KeysView entries={parsed.entries} q={q} set={set} defaultFor={vanillaDefault} />}
      {view === "all" && <AllView entries={parsed.entries} q={q} set={set} defaultFor={vanillaDefault} />}
    </div>
  );
}

/** Options a profile or override sets at launch: edits to them here are replaced at the next start. */
function ManagedNote({ build }: { build: Build }) {
  const game = useUi((s) => s.prefs.game);
  const [inst, setInst] = useState<InstanceOverrides | null>(null);
  useEffect(() => {
    let live = true;
    void readOverrides(build.id).then((o) => live && setInst(o));
    return () => {
      live = false;
    };
  }, [build.id]);
  if (!inst) return null;
  const plan = planLaunch(game, null, inst);
  const keys = Object.keys(plan.values).map((k) => MC_OPTION.get(k)?.label ?? k);
  if (!keys.length) return null;
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-[12.5px] text-fg-3">
      <Info className="mt-0.5 size-3.5 shrink-0" />
      <span>
        Set at each launch ({plan.profile ? `${plan.profile === "offline" ? "offline" : "online"} profile` : "no profile"}): {keys.slice(0, 8).join(", ")}
        {keys.length > 8 ? ` and ${keys.length - 8} more` : ""}. Change them in Profiles &amp; overrides or Settings → Play profiles.
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- settings */

function SettingsView({
  entries,
  q,
  set,
  writeAll,
}: {
  entries: Map<string, ConfigEntry>;
  q: string;
  set: (e: ConfigEntry, v: string) => void;
  writeAll: (changes: Record<string, string>) => void;
}) {
  const groups = MC_GROUPS.map((g) => ({
    ...g,
    options: MC_OPTIONS.filter((o) => o.group === g.id && entries.has(o.key) && matches(q, o.label, o.key, o.hint)),
  })).filter((g) => g.options.length);
  if (!groups.length)
    return (
      <Card>
        <Empty title={q ? "No game settings match" : "No known settings in this file"} body="Try All keys for everything in options.txt." className="py-10" />
      </Card>
    );
  return (
    <div className="space-y-4">
      {groups.map((g) => {
        const changed = g.options.filter((o) => !sameValue(entries.get(o.key)!.value, o.def));
        return (
          <Card key={g.id} className="pb-1">
            <GroupLabel
              action={
                changed.length > 0 && (
                  <button
                    type="button"
                    onClick={() => writeAll(Object.fromEntries(changed.map((o) => [entries.get(o.key)!.id, o.def])))}
                    className="flex items-center gap-1 text-[11.5px] font-medium text-fg-3 hover:text-accent"
                  >
                    <RotateCcw className="size-3" /> Reset {changed.length}
                  </button>
                )
              }
            >
              {g.label}
            </GroupLabel>
            <div className="px-5">
              {g.options.map((o) => {
                const e = entries.get(o.key)!;
                return (
                  <SettingRow key={o.key} q={q} title={o.label} hint={o.hint} changed={!sameValue(e.value, o.def)} onReset={() => set(e, o.def)} resetTitle="Reset to vanilla default">
                    <OptionControl o={o} e={e} onSet={(v) => set(e, v)} />
                  </SettingRow>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function OptionControl({ o, e, onSet }: { o: McOption; e: ConfigEntry; onSet: (v: string) => void }) {
  const c = o.control;
  if (c.kind === "toggle") return <Switch checked={e.value === "true"} onChange={(v) => onSet(String(v))} label={o.label} />;
  if (c.kind === "choice") {
    if (c.options.length <= 4) return <Segmented size="sm" value={e.value} onChange={onSet} options={c.options} />;
    return <Select value={e.value} options={c.options} onChange={onSet} ariaLabel={o.label} />;
  }
  const raw = Number(e.value);
  const disp = c.toDisplay ? c.toDisplay(raw) : raw;
  const fmt = c.format ?? ((v: number) => String(v));
  const isFloat = e.type === "float" || /\./.test(o.def);
  const toFile = (d: number) => (c.toFile ? c.toFile(d) : fileNumber(d, isFloat ? "float" : "int"));
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 text-right text-[12px] font-medium text-fg-2 tabular">{Number.isFinite(disp) ? fmt(Math.round(disp * 100) / 100) : e.value}</span>
      <div className="w-[220px]">
        <Slider value={Math.min(c.max, Math.max(c.min, Number.isFinite(disp) ? disp : c.min))} min={c.min} max={c.max} step={c.step} format={fmt} onChange={(d) => onSet(toFile(d))} />
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- key binds */

function KeysView({ entries, q, set, defaultFor }: { entries: ConfigEntry[]; q: string; set: (e: ConfigEntry, v: string) => void; defaultFor: (key: string) => string | undefined }) {
  const [capturing, setCapturing] = useState<string | null>(null);
  // The click that follows a captured mouse button must not start capturing again.
  const swallowClick = useRef(false);
  const binds = entries.filter((e) => e.key.startsWith("key_"));
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of binds) {
      const k = e.value.split(":")[0];
      if (k && k !== "key.keyboard.unknown") m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [binds]);
  const groups = new Map<string, ConfigEntry[]>();
  for (const e of binds) {
    const info = keybindInfo(e.key);
    if (!matches(q, info.label, e.key, keyLabel(e.value), info.mod)) continue;
    const g = info.mod ?? "Minecraft";
    groups.set(g, [...(groups.get(g) ?? []), e]);
  }
  if (!groups.size) return <Card><Empty title={q ? "No key binds match" : "No key binds in this file"} className="py-10" /></Card>;
  const order = [...groups.keys()].sort((a, b) => (a === "Minecraft" ? -1 : b === "Minecraft" ? 1 : a.localeCompare(b)));

  const capture = (e: ConfigEntry, key: string, mods: { shift: boolean; ctrl: boolean; alt: boolean }) => {
    const hadModifier = e.value.includes(":");
    const modifier = mods.ctrl ? "CONTROL" : mods.shift ? "SHIFT" : mods.alt ? "ALT" : "NONE";
    const isModKey = /left\.(shift|control|alt)|right\.(shift|control|alt)/.test(key);
    set(e, hadModifier ? `${key}:${isModKey ? "NONE" : modifier}` : key);
    setCapturing(null);
  };

  return (
    <div className="space-y-4">
      {order.map((g) => (
        <Card key={g} className="pb-1">
          <GroupLabel>{g}</GroupLabel>
          <div className="px-5">
            {groups.get(g)!.map((e) => {
              const info = keybindInfo(e.key);
              const def = defaultFor(e.key);
              const k = e.value.split(":")[0];
              const clash = k !== "key.keyboard.unknown" && (used.get(k) ?? 0) > 1;
              const on = capturing === e.id;
              return (
                <div key={e.id} className="flex items-center justify-between gap-6 border-b border-line py-2.5 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-fg">
                      <Hi text={info.label} q={q} />
                    </div>
                    <div className="truncate font-mono text-[11px] text-fg-4">{info.id}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {clash && (
                      <Chip tone="warn" icon={<TriangleAlert className="size-3" />}>
                        Shared
                      </Chip>
                    )}
                    {on && (
                      <button type="button" onClick={() => set(e, e.value.includes(":") ? "key.keyboard.unknown:NONE" : "key.keyboard.unknown")} onMouseDown={(ev) => ev.preventDefault()} className="text-[11.5px] text-fg-3 hover:text-fg">
                        Unbind
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (swallowClick.current) {
                          swallowClick.current = false;
                          return;
                        }
                        if (!on) setCapturing(e.id);
                      }}
                      onMouseDown={(ev) => {
                        if (!on) return;
                        ev.preventDefault();
                        swallowClick.current = ev.button === 0;
                        capture(e, keyFromMouse(ev.button), { shift: ev.shiftKey, ctrl: ev.ctrlKey, alt: ev.altKey });
                      }}
                      onContextMenu={(ev) => on && ev.preventDefault()}
                      onKeyDown={(ev) => {
                        if (!on) return;
                        ev.preventDefault();
                        ev.stopPropagation();
                        if (ev.key === "Escape") return setCapturing(null);
                        const key = keyFromCode(ev.code);
                        swallowClick.current = ev.code === "Space";
                        if (key) capture(e, key, { shift: ev.shiftKey, ctrl: ev.ctrlKey, alt: ev.altKey });
                      }}
                      onBlur={() => on && setCapturing(null)}
                      className={cn(
                        "h-8 min-w-[128px] rounded-lg border px-3 text-[12px] font-medium transition-colors",
                        on ? "border-accent/60 bg-accent/10 text-accent" : "border-line bg-ink-2 text-fg hover:border-line-2",
                        !on && k === "key.keyboard.unknown" && "text-fg-3",
                      )}
                    >
                      {on ? "Press a key…" : keyLabel(e.value)}
                    </button>
                    <ResetButton show={def !== undefined && def.split(":")[0] !== k} onReset={() => def !== undefined && set(e, def)} title={def ? `Reset to ${keyLabel(def)}` : undefined} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ))}
      <p className="px-1 text-[12px] text-fg-3">Click a binding, then press a key or mouse button. Esc cancels.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- all keys */

function AllView({ entries, q, set, defaultFor }: { entries: ConfigEntry[]; q: string; set: (e: ConfigEntry, v: string) => void; defaultFor: (key: string) => string | undefined }) {
  const list = entries.filter((e) => matches(q, e.key, e.value));
  const { shown, left, next } = useWindow(list);
  if (!list.length) return <Card><Empty title="No keys match" className="py-10" /></Card>;
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_28px] gap-3 border-b border-line px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3">
        <span>Key</span>
        <span>Value</span>
        <span>Default</span>
        <span />
      </div>
      <div className="divide-y divide-line">
        {shown.map((e) => {
          const def = defaultFor(e.key);
          const changed = def !== undefined && !sameValue(e.value, def);
          return (
            <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_28px] items-center gap-3 px-5 py-1.5">
              <span className="flex min-w-0 items-center gap-1.5 font-mono text-[12px] text-fg-2">
                <span className="truncate" title={e.key}>
                  <Hi text={e.key} q={q} />
                </span>
                {changed && <span className="size-1.5 shrink-0 rounded-full bg-fg-2" />}
              </span>
              {e.type === "bool" ? (
                <div>
                  <Switch checked={e.value === "true"} onChange={(v) => set(e, String(v))} label={e.key} />
                </div>
              ) : (
                <TextField value={e.value} onCommit={(v) => set(e, v)} mono className="w-full" ariaLabel={e.key} />
              )}
              <span className="truncate font-mono text-[11.5px] text-fg-4" title={def}>
                {def ?? "—"}
              </span>
              <ResetButton show={changed} onReset={() => def !== undefined && set(e, def)} />
            </div>
          );
        })}
      </div>
      <ShowMore left={left} onClick={next} />
    </Card>
  );
}
