/**
 * Generic rows for launcher options (from PREF_DEFS), a section with
 * "Reset to defaults", and search across every option. Options whose
 * control is "custom" are drawn by the renderer registered in CUSTOM.
 */
import { type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, Chip, Row, Segmented, Slider, Switch } from "@/components/ui/kit";
import { Select, TextField } from "@/components/build/settings/controls";
import { native } from "@/backend/tauri";
import { PROFILE_OPTIONS } from "@/lib/options/gameOptions";
import { DEF, DEFAULT_PREFS, PREF_DEFS, type GroupId, type PrefDef, type Prefs } from "@/lib/options/prefsSchema";
import { useUi } from "@/stores/ui";

export const GROUP_LABEL: Record<GroupId, string> = {
  appearance: "Appearance",
  behaviour: "Behaviour",
  downloads: "Downloads and storage",
  notifications: "Notifications",
  privacy: "Privacy",
  accessibility: "Accessibility",
  game: "Game",
  profiles: "Play profiles",
  advanced: "Advanced",
};

/** Custom controls by option key; each renders the whole row. */
export const CUSTOM: Partial<Record<keyof Prefs, () => ReactNode>> = {};

/** Rows that only make sense when another option is set. */
const VISIBLE_IF: Partial<Record<keyof Prefs, (p: Prefs) => boolean>> = {
  surface: (p) => p.theme !== "light",
  backgroundBlur: (p) => p.background !== "none",
  backgroundDim: (p) => p.background !== "none",
  startMinimized: (p) => p.startOnBoot,
  quietStart: (p) => p.quietHours,
  quietEnd: (p) => p.quietHours,
  soundVolume: (p) => p.sounds,
  logRetentionDays: (p) => p.autoCleanLogs,
};

export const matchesDef = (d: PrefDef, q: string) => {
  const n = q.trim().toLowerCase();
  return !n || [d.label, d.hint, d.keywords, GROUP_LABEL[d.group]].some((s) => s?.toLowerCase().includes(n));
};

function desktopHint(d: PrefDef, hint: ReactNode) {
  if (!d.desktop || native) return hint;
  return (
    <>
      {hint} {hint ? " " : ""}
      <Chip className="ml-1 h-[18px] align-middle">Desktop app</Chip>
    </>
  );
}

export function PrefRow({ d }: { d: PrefDef }) {
  const value = useUi((s) => s.prefs[d.key]);
  const set = useUi((s) => s.setPref);
  const visible = useUi((s) => VISIBLE_IF[d.key]?.(s.prefs) ?? true);
  if (!visible) return null;
  const c = d.control;
  if (c.kind === "custom") return <>{CUSTOM[d.key]?.() ?? null}</>;
  const put = (v: unknown) => set(d.key, v as never);
  let control: ReactNode = null;
  if (c.kind === "toggle") control = <Switch checked={value === true} onChange={put} label={d.label} />;
  else if (c.kind === "choice") {
    const opts = c.options.map((o) => ({ value: String(o.value), label: o.label }));
    const pick = (v: string) => put(c.options.find((o) => String(o.value) === v)?.value);
    control = opts.length <= 4 ? <Segmented size="sm" value={String(value)} onChange={pick} options={opts} /> : <Select value={String(value)} options={opts} onChange={pick} ariaLabel={d.label} />;
  } else if (c.kind === "range") {
    const n = Number(value);
    control = (
      <div className="flex items-center gap-3">
        <span className="w-14 text-right text-[12px] font-medium text-fg-2 tabular">{c.format ? c.format(n) : n}</span>
        <div className="w-[220px]">
          <Slider value={n} min={c.min} max={c.max} step={c.step} format={c.format} onChange={put} />
        </div>
      </div>
    );
  } else if (c.kind === "text") control = <TextField value={String(value)} onCommit={put} placeholder={c.placeholder} className="w-[260px]" ariaLabel={d.label} />;
  return (
    <Row title={d.label} hint={desktopHint(d, d.hint)}>
      {control}
    </Row>
  );
}

/** A titled card of options with "Reset to defaults" for exactly these keys. */
export function Group({ title, hint, keys, extraReset, children }: { title: string; hint?: ReactNode; keys: (keyof Prefs)[]; extraReset?: () => void; children: ReactNode }) {
  const reset = useUi((s) => s.resetPrefs);
  const changed = useUi((s) => keys.some((k) => JSON.stringify(s.prefs[k]) !== JSON.stringify(DEFAULT_PREFS[k])));
  return (
    <section className="mb-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
          {hint && <p className="mt-1 text-[13px] text-fg-3">{hint}</p>}
        </div>
        {keys.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw className="size-3.5" />}
            disabled={!changed}
            onClick={() => {
              reset(keys);
              extraReset?.();
            }}
          >
            Reset to defaults
          </Button>
        )}
      </div>
      <Card className="mt-4 px-5 py-1">{children}</Card>
    </section>
  );
}

export const defsOf = (g: GroupId) => PREF_DEFS.filter((d) => d.group === g && !d.hidden);
export const keysOf = (g: GroupId) => PREF_DEFS.filter((d) => d.group === g).map((d) => d.key);

/** Every visible option of a group, in schema order. */
export function GroupRows({ group, only }: { group: GroupId; only?: (keyof Prefs)[] }) {
  return (
    <>
      {defsOf(group)
        .filter((d) => !only || only.includes(d.key))
        .map((d) => (
          <PrefRow key={d.key} d={d} />
        ))}
    </>
  );
}

/** Search results across every launcher option, grouped. */
export function SearchResults({ q, onOpen }: { q: string; onOpen: (g: GroupId) => void }) {
  const hits = PREF_DEFS.filter((d) => !d.hidden && matchesDef(d, q));
  const n = q.trim().toLowerCase();
  const game = PROFILE_OPTIONS.filter((o) => `${o.label} ${o.key} ${o.hint ?? ""}`.toLowerCase().includes(n));
  if (!hits.length && !game.length)
    return <Card className="px-5 py-10 text-center text-[13px] text-fg-3">No options match “{q}”.</Card>;
  const groups = [...new Set(hits.map((d) => d.group))];
  return (
    <>
      {game.length > 0 && (
        <section className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">Game options</h2>
            <div className="flex gap-1">
              <Button size="xs" variant="ghost" onClick={() => onOpen("game")}>
                Every build
              </Button>
              <Button size="xs" variant="ghost" onClick={() => onOpen("profiles")}>
                Play profiles
              </Button>
            </div>
          </div>
          <Card className="px-5 py-3 text-[12.5px] text-fg-2">
            {game.map((o) => o.label).join(" · ")}
            <div className="mt-1 text-[11.5px] text-fg-4">Written into options.txt at launch. Set them for every build, per play profile, or on a build's Profiles &amp; overrides tab.</div>
          </Card>
        </section>
      )}
      {groups.map((g) => (
        <section key={g} className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">{GROUP_LABEL[g]}</h2>
            <Button size="xs" variant="ghost" onClick={() => onOpen(g)}>
              Open section
            </Button>
          </div>
          <Card className="px-5 py-1">
            {hits
              .filter((d) => d.group === g)
              .map((d) => (
                <PrefRow key={d.key} d={DEF.get(d.key)!} />
              ))}
          </Card>
        </section>
      ))}
    </>
  );
}
