/**
 * Head editor: pick a preset, tweak colours and features, or use a real
 * Minecraft skin (Java username or an uploaded PNG). The big preview is the
 * same McHead the space shows; drag it to turn it.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Dices, ImageUp, Pipette, Play, RotateCcw, User } from "lucide-react";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Input, Segmented, Switch, Tabs } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import {
  CLOTH_COLORS,
  DEFAULT_SKIN,
  EYE_COLORS,
  HAIR_COLORS,
  loadSkinImage,
  randomSkin,
  readSkinFile,
  renderSkin,
  sameHead,
  SKIN_PRESETS,
  SKIN_TONES,
  skinLabel,
  skinUrl,
  USERNAME_RE,
  type Accessory,
  type CustomSkin,
  type EyeStyle,
  type HairStyle,
  type Mouth,
  type SkinSpec,
  type SkinTexture,
} from "@/lib/skin";
import { HeadFace, McHead } from "./McHead";

type Tab = "presets" | "colours" | "features" | "skin";

/* ---------------------------------------------------------------- controls */

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-4 border-b border-line py-3 last:border-0", className)}>
      <div className="w-[92px] shrink-0 pt-1 text-[12px] font-medium text-fg-3">{label}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Swatches({ value, onChange, colors, label }: { value: string; onChange: (c: string) => void; colors: string[]; label: string }) {
  const custom = !colors.includes(value.toLowerCase());
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {colors.map((c) => {
        const on = value.toLowerCase() === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn("relative size-6 rounded-md shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)] transition-transform hover:scale-110", on && "ring-2 ring-accent ring-offset-2 ring-offset-ink-1")}
            style={{ background: c }}
          />
        );
      })}
      <label
        className={cn(
          "relative grid size-6 cursor-default place-items-center overflow-hidden rounded-md border border-dashed border-line-2 text-fg-3 hover:text-fg",
          custom && "border-solid ring-2 ring-accent ring-offset-2 ring-offset-ink-1",
        )}
        style={custom ? { background: value } : undefined}
        title="Custom colour"
      >
        {!custom && <Pipette className="size-3" />}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-default opacity-0" aria-label={`Custom ${label.toLowerCase()} colour`} />
      </label>
    </div>
  );
}

/* ------------------------------------------------------------------- body */

function EditorBody({ value, onClose, onSave }: { value: SkinSpec; onClose: () => void; onSave: (s: SkinSpec) => void }) {
  const [draft, setDraft] = useState<SkinSpec>(value);
  const [custom, setCustom] = useState<CustomSkin>(value.kind === "custom" ? value : DEFAULT_SKIN);
  const [tab, setTab] = useState<Tab>(value.kind === "custom" ? "presets" : "skin");
  const [replay, setReplay] = useState(0);
  const url = useMemo(() => skinUrl(draft), [draft]);

  const edit = (patch: Partial<CustomSkin>) => {
    const next = { ...custom, ...patch };
    setCustom(next);
    setDraft(next);
  };
  const pickCustom = (s: CustomSkin) => {
    setCustom(s);
    setDraft(s);
  };

  return (
    <>
      <ModalHeader title="Edit your head" sub="This is how you show up in your space, on friends' lists and in guilds." onClose={onClose} />
      <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-5 px-6 pb-5">
        {/* preview */}
        <div className="flex flex-col">
          <div className="relative grid flex-1 place-items-center overflow-hidden rounded-2xl border border-line bg-ink-2" style={{ background: "radial-gradient(90% 70% at 50% 35%, color-mix(in oklab, var(--a) 10%, var(--s-2)), var(--s-1) 75%)" }}>
            <McHead key={replay} skin={url} size={132} phase={replay ? "intro" : "loop"} drag angle={-24} />
            <div className="absolute right-2 top-2">
              <IconButton label="Play intro" size="sm" onClick={() => setReplay((n) => n + 1)}>
                <Play className="size-3.5" />
              </IconButton>
            </div>
            <div className="absolute inset-x-0 bottom-3 text-center text-[11px] text-fg-4">Drag to turn</div>
          </div>
          <div className="mt-3 truncate text-center text-[13px] font-medium text-fg-2">{skinLabel(draft)}</div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button size="sm" icon={<Dices className="size-3.5" />} onClick={() => pickCustom(randomSkin())}>
              Randomise
            </Button>
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => pickCustom(DEFAULT_SKIN)}>
              Reset
            </Button>
          </div>
        </div>

        {/* controls */}
        <div className="flex min-h-[440px] min-w-0 flex-col">
          <Tabs
            value={tab}
            onChange={setTab}
            className="-mt-1 border-b border-line"
            tabs={[
              { value: "presets", label: "Presets" },
              { value: "colours", label: "Colours" },
              { value: "features", label: "Features" },
              { value: "skin", label: "Minecraft skin" },
            ]}
          />
          <div className="min-h-0 flex-1 overflow-y-auto pt-3">
            {draft.kind !== "custom" && tab !== "skin" && (
              <div className="mb-2 rounded-xl border border-line bg-ink-2 px-3 py-2 text-[12px] text-fg-3">You're using a Minecraft skin. Changing anything here switches back to your designed head.</div>
            )}
            {tab === "presets" && <Presets current={draft.kind === "custom" ? draft : null} onPick={pickCustom} />}
            {tab === "colours" && (
              <div>
                <Field label="Skin">
                  <Swatches label="Skin" value={custom.skin} colors={SKIN_TONES} onChange={(skin) => edit({ skin })} />
                </Field>
                <Field label="Hair">
                  <Swatches label="Hair" value={custom.hair} colors={HAIR_COLORS} onChange={(hair) => edit({ hair })} />
                </Field>
                <Field label="Eyes">
                  <Swatches label="Eyes" value={custom.eyes} colors={EYE_COLORS} onChange={(eyes) => edit({ eyes })} />
                </Field>
                <Field label="Shirt">
                  <Swatches label="Shirt" value={custom.shirt} colors={CLOTH_COLORS} onChange={(shirt) => edit({ shirt })} />
                </Field>
                <Field label="Accessory">
                  <Swatches label="Accessory" value={custom.accessoryColor} colors={CLOTH_COLORS} onChange={(accessoryColor) => edit({ accessoryColor })} />
                  {custom.accessory === "none" && <div className="mt-1.5 text-[11.5px] text-fg-4">Pick an accessory under Features to see it.</div>}
                </Field>
              </div>
            )}
            {tab === "features" && (
              <div>
                <Field label="Hair">
                  <Segmented<HairStyle>
                    size="sm"
                    value={custom.hairStyle}
                    onChange={(hairStyle) => edit({ hairStyle })}
                    options={[
                      { value: "short", label: "Short" },
                      { value: "long", label: "Long" },
                      { value: "fringe", label: "Fringe" },
                      { value: "spiky", label: "Spiky" },
                      { value: "bald", label: "None" },
                    ]}
                  />
                </Field>
                <Field label="Eyes">
                  <Segmented<EyeStyle>
                    size="sm"
                    value={custom.eyeStyle}
                    onChange={(eyeStyle) => edit({ eyeStyle })}
                    options={[
                      { value: "normal", label: "Normal" },
                      { value: "wide", label: "Wide" },
                      { value: "sleepy", label: "Sleepy" },
                      { value: "visor", label: "Visor" },
                    ]}
                  />
                </Field>
                <Field label="Mouth">
                  <Segmented<Mouth>
                    size="sm"
                    value={custom.mouth}
                    onChange={(mouth) => edit({ mouth })}
                    options={[
                      { value: "smile", label: "Smile" },
                      { value: "flat", label: "Flat" },
                      { value: "open", label: "Open" },
                      { value: "none", label: "None" },
                    ]}
                  />
                </Field>
                <Field label="Beard">
                  <div className="flex flex-wrap items-center gap-3">
                    <Switch label="Beard" checked={!!custom.beard} onChange={(on) => edit({ beard: on ? custom.hair : null })} />
                    {custom.beard && <Swatches label="Beard" value={custom.beard} colors={HAIR_COLORS.slice(0, 9)} onChange={(beard) => edit({ beard })} />}
                  </div>
                </Field>
                <Field label="Accessory">
                  <Segmented<Accessory>
                    size="sm"
                    value={custom.accessory}
                    onChange={(accessory) => edit({ accessory })}
                    options={[
                      { value: "none", label: "None" },
                      { value: "glasses", label: "Glasses" },
                      { value: "headband", label: "Band" },
                      { value: "crown", label: "Crown" },
                      { value: "horns", label: "Horns" },
                      { value: "halo", label: "Halo" },
                    ]}
                  />
                </Field>
                <Field label="Texture">
                  <Segmented<SkinTexture>
                    size="sm"
                    value={custom.texture}
                    onChange={(texture) => edit({ texture })}
                    options={[
                      { value: "clean", label: "Clean" },
                      { value: "shaded", label: "Shaded" },
                      { value: "noise", label: "Grain" },
                    ]}
                  />
                </Field>
              </div>
            )}
            {tab === "skin" && <SkinSource draft={draft} onUse={setDraft} onBack={() => setDraft(custom)} />}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          icon={<Check className="size-4" />}
          onClick={() => {
            onSave(draft);
            onClose();
          }}
        >
          Save head
        </Button>
      </div>
    </>
  );
}

function Presets({ current, onPick }: { current: CustomSkin | null; onPick: (s: CustomSkin) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {SKIN_PRESETS.map((p) => {
        const on = !!current && sameHead(current, p.spec);
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p.spec)}
            className={cn("flex items-center gap-2.5 rounded-xl border bg-ink-2 p-2 text-left transition-colors", on ? "border-accent" : "border-line hover:border-line-2 hover:bg-ink-3")}
          >
            <HeadFace skin={renderSkin(p.spec)} size={36} />
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{p.name}</span>
            {on && <Check className="size-3.5 shrink-0 text-accent" />}
          </button>
        );
      })}
    </div>
  );
}

type Status = { state: "idle" } | { state: "loading" } | { state: "ok"; text: string } | { state: "error"; text: string };

function SkinSource({ draft, onUse, onBack }: { draft: SkinSpec; onUse: (s: SkinSpec) => void; onBack: () => void }) {
  const [name, setName] = useState(draft.kind === "username" ? draft.username : "");
  const [nameStatus, setNameStatus] = useState<Status>({ state: "idle" });
  const [fileStatus, setFileStatus] = useState<Status>({ state: "idle" });
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const lookUp = () => {
    const n = name.trim();
    if (!USERNAME_RE.test(n)) {
      setNameStatus({ state: "error", text: "Java names are 3–16 letters, numbers or underscores." });
      return;
    }
    const spec: SkinSpec = { kind: "username", username: n };
    const my = ++seq.current;
    setNameStatus({ state: "loading" });
    loadSkinImage(skinUrl(spec))
      .then(() => {
        if (my !== seq.current) return;
        setNameStatus({ state: "ok", text: `Using ${n}'s skin.` });
        onUse(spec);
      })
      .catch(() => my === seq.current && setNameStatus({ state: "error", text: "Couldn't load that skin. Check the name or your connection." }));
  };

  const take = async (file: File | undefined) => {
    if (!file) return;
    setFileStatus({ state: "loading" });
    const r = await readSkinFile(file);
    if (r.ok) {
      setFileStatus({ state: "ok", text: `Using ${file.name}.` });
      onUse({ kind: "file", dataUrl: r.dataUrl });
    } else setFileStatus({ state: "error", text: r.error });
  };

  const note = (s: Status) =>
    s.state === "loading" ? (
      <div className="mt-2 flex items-center gap-1.5 text-[12px] text-fg-3">
        <Spinner className="size-3" /> Loading…
      </div>
    ) : s.state === "ok" ? (
      <div className="mt-2 text-[12px] text-ok">{s.text}</div>
    ) : s.state === "error" ? (
      <div className="mt-2 text-[12px] text-bad">{s.text}</div>
    ) : null;

  return (
    <div className="space-y-4">
      {draft.kind !== "custom" && (
        <div className="flex items-center gap-3 rounded-xl border border-accent/30 bg-accent/[0.06] p-2.5">
          <HeadFace skin={skinUrl(draft)} size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{skinLabel(draft)}</div>
            <div className="text-[11.5px] text-fg-3">Your head uses this skin.</div>
          </div>
          <Button size="sm" variant="ghost" onClick={onBack}>
            Use designed head
          </Button>
        </div>
      )}
      <div>
        <div className="mb-1.5 text-[12px] font-medium text-fg-2">Java username</div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            lookUp();
          }}
        >
          <Input
            wrapClassName="flex-1"
            icon={<User className="size-3.5" />}
            value={name}
            maxLength={16}
            placeholder="e.g. Notch"
            onChange={(e) => {
              setName(e.target.value);
              setNameStatus({ state: "idle" });
            }}
          />
          <Button type="submit" disabled={!name.trim() || nameStatus.state === "loading"}>
            Use skin
          </Button>
        </form>
        {note(nameStatus)}
        <div className="mt-1.5 text-[11.5px] text-fg-4">Fetched from mc-heads.net. Needs a connection; offline you'll see the default head.</div>
      </div>
      <div>
        <div className="mb-1.5 text-[12px] font-medium text-fg-2">Skin file</div>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void take(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl border border-dashed px-4 py-4 text-left transition-colors",
            over ? "border-accent bg-accent/[0.06]" : "border-line-2 bg-ink-2 hover:border-fg-4",
          )}
        >
          <span className="grid size-9 place-items-center rounded-lg bg-ink-3 text-fg-2">
            <ImageUp className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-medium">Upload a skin PNG</span>
            <span className="block text-[11.5px] text-fg-3">64×64 or classic 64×32. Drop it here or click to choose.</span>
          </span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/png"
          className="hidden"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {note(fileStatus)}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ modal */

export function HeadEditor({ open, onClose, value, onSave }: { open: boolean; onClose: () => void; value: SkinSpec; onSave: (s: SkinSpec) => void }) {
  return (
    <Modal open={open} onClose={onClose} label="Edit your head" className="w-[min(900px,calc(100vw-48px))] max-w-none">
      <EditorBody value={value} onClose={onClose} onSave={onSave} />
    </Modal>
  );
}
