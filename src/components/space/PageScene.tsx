/** The live picture of the public page in the editor, and the tabs that change its world, shader and items. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MapPin, RotateCcw, Save, Trash2, X } from "lucide-react";
import { call, native } from "@/backend/tauri";
import { Amount, Colour, Head, Pick, usePage } from "@/components/space/PageEditor";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Row, Segmented } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import itemIds from "@/lib/pageItems.json";
import { skinUrl } from "@/lib/skin";
import { PLAIN_SHADER, TIMES, WEATHER, WORLDS, useProfile, type PublicPage, type Shader, type WorldPiece } from "@/stores/profile";
import { useStanding } from "@/stores/standing";
import { toast } from "@/stores/ui";

const PICTURES = "https://api.cultforge.com/v1/store/icons/";
const path = (id: string) => id.replace(":", "/");
const ITEMS = itemIds as string[];
const KNOWN = new Set(ITEMS);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const itemName = (id: string) => cap((id.split(/[:/]/).pop() ?? id).replace(/_/g, " "));

/** Same as MEDAL_ICON in the page's main.py. */
const MEDAL_ICON: Record<string, string> = { first_dragon: "dragon_breath", worldwalker_start: "compass", day_one_grind: "clock", end_conqueror: "end_crystal", master_engineer: "redstone", thirty_day_streak: "campfire" };
const medalItem = (p: PublicPage, id: string) => p.medal_items[id] || `minecraft:${MEDAL_ICON[id] ?? "nether_star"}`;
const TONE: Record<string, string> = { common: "#b9bfca", rare: "#5fb4ff", epic: "#b77cff", legendary: "#ffb84d", mythic: "#ff5fa8" };

/* ------------------------------------------------------------- the preview */

export function ScenePreview({ page, name }: { page: PublicPage; name: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const skin = useProfile((s) => s.skin);
  const all = useStanding((s) => s.achievements);
  const mine = useProfile((s) => s.card?.achievements);
  const scene = useMemo(() => {
    const won = new Set(mine?.map((a) => a.id));
    const shown = page.medals ? all.filter((a) => page.medals?.includes(a.id)).sort((a, b) => (page.medals ?? []).indexOf(a.id) - (page.medals ?? []).indexOf(b.id)) : [...all].sort((a, b) => Number(won.has(b.id)) - Number(won.has(a.id)));
    return JSON.stringify({
      name,
      look: { url: skinUrl(skin), pose: page.pose },
      fallback: skinUrl(skin),
      squad: [], lines: [""], board: [], icons: {}, iconBase: PICTURES,
      medals: shown.filter((a) => page.locked || won.has(a.id)).map((a) => ({ name: a.name, icon: path(medalItem(page, a.id)), tone: TONE[a.rarity] ?? TONE.common, won: won.has(a.id) })),
      room: page.room, light: page.light, accent: page.accent, platform: page.platform, motes: page.motes, motes_amount: page.motes_amount, glow: page.glow, zoom: page.zoom, angle: page.angle, ring: page.ring, swap: page.swap,
      held: page.held && path(page.held), props: page.props.map((x) => x && path(x)), world: page.world === "build" && !page.build ? "none" : page.world, time: page.time, weather: page.weather,
      build: page.world === "build" && page.build ? { ...page.build, pictures: Object.fromEntries(page.build.palette.flatMap((b, i) => (KNOWN.has(path(b.split("~")[0])) ? [[i, `${PICTURES}${path(b.split("~")[0])}.png?3d`]] : []))) } : null,
    });
  }, [page, name, skin, all, mine]);
  // The scene is built anew when something in it changes, a moment after the last change; the shader's sliders work on the running one.
  const [built, setBuilt] = useState(scene);
  useEffect(() => {
    const t = window.setTimeout(() => setBuilt(scene), 350);
    return () => window.clearTimeout(t);
  }, [scene]);
  const shader = useMemo(() => ({ ...PLAIN_SHADER, ...page.shader }), [page.shader]);
  const now = useRef(shader);
  useEffect(() => {
    now.current = shader;
    frame.current?.contentWindow?.postMessage({ shader }, "*");
  }, [shader]);
  useEffect(() => {
    const ready = (e: MessageEvent) => {
      if (e.data === "space-ready" && e.source === frame.current?.contentWindow) frame.current?.contentWindow?.postMessage({ scene: { ...JSON.parse(built), shader: now.current } }, "*");
    };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, [built]);
  return <iframe key={built} ref={frame} src="space/index.html" title="Preview of your page" className="absolute inset-0 size-full border-0 bg-black" />;
}

/* ----------------------------------------------------------------- shader */

const LOOKS: [string, Partial<Shader>][] = [
  ["None", {}],
  ["Cinematic", { contrast: 25, bloom: 45, rays: 35, vignette: 45, warmth: 12, shadows: "#12304a", lights: "#ffb070", tint: 35 }],
  ["Golden hour", { brightness: 8, warmth: 55, bloom: 50, rays: 70, saturation: 15, vignette: 25, lights: "#ffc46b", shadows: "#5a2d3a", tint: 30 }],
  ["Moonlight", { brightness: -12, warmth: -50, saturation: -25, bloom: 40, vignette: 50, shadows: "#0a1a44", lights: "#a9c8ff", tint: 40 }],
  ["Nether heat", { haze: 50, warmth: 45, contrast: 20, bloom: 55, vignette: 35, shadows: "#3a0a0a", lights: "#ff8a4a", tint: 30 }],
  ["Dream", { brightness: 10, contrast: -20, bloom: 85, saturation: 20, haze: 12, lights: "#ffc8ec", shadows: "#4a3a80", tint: 35 }],
  ["Retro", { pixels: 55, lines: 40, split: 20, saturation: 20, grain: 15, bloom: 20 }],
  ["VHS", { split: 70, lines: 55, grain: 45, saturation: -15, contrast: 10, haze: 8, vignette: 40 }],
  ["Noir", { saturation: -100, contrast: 45, vignette: 65, grain: 35, bloom: 25 }],
];
const SLIDERS: [string, [keyof typeof PLAIN_SHADER, string, string][]][] = [
  ["Light", [["brightness", "Brightness", ""], ["bloom", "Bloom", "Bright things glow"], ["rays", "Light rays", "From the sun, or the glow behind you"]]],
  ["Colour", [["contrast", "Contrast", ""], ["saturation", "Colour strength", "-100 is black and white"], ["warmth", "Warmth", "Colder or warmer"]]],
  ["Lens", [["vignette", "Dark edges", ""], ["haze", "Heat haze", "The air shimmers"], ["split", "Colour split", "Like an old lens"], ["grain", "Film grain", ""]]],
  ["Screen", [["pixels", "Big pixels", ""], ["lines", "Screen lines", ""]]],
];
const SIGNED = ["brightness", "contrast", "saturation", "warmth"];
const same = (a: Partial<Shader>, b: Partial<Shader>) => (Object.keys(PLAIN_SHADER) as (keyof Shader)[]).every((k) => (a[k] ?? PLAIN_SHADER[k]) === (b[k] ?? PLAIN_SHADER[k]));

export function ShaderTab() {
  const [p, set] = usePage();
  const [name, setName] = useState("");
  const s = { ...PLAIN_SHADER, ...p.shader };
  const change = (c: Partial<Shader>) => set({ shader: { ...p.shader, name: "", ...c } });
  const save = () => {
    const mine: Partial<Shader> = { ...p.shader, name: name.trim() };
    set({ shader: mine, shaders: [...p.shaders.filter((x) => x.name !== mine.name), mine].slice(-12) });
    setName("");
  };
  return (
    <>
      <Head>Start from</Head>
      <div className="grid grid-cols-3 gap-2">{LOOKS.map(([n, v]) => <Pick key={n} on={same(p.shader, v)} onClick={() => set({ shader: { ...v, name: "" } })} label={n} />)}</div>
      {p.shaders.length > 0 && (
        <>
          <Head>My shaders</Head>
          <div className="grid grid-cols-3 gap-2">
            {p.shaders.map((v) => (
              <div key={v.name} className="group relative">
                <Pick on={same(p.shader, v)} onClick={() => set({ shader: v })} label={v.name ?? ""} wide />
                <IconButton size="sm" label={`Delete ${v.name}`} className="absolute right-1 top-1 opacity-0 focus-visible:opacity-100 group-hover:opacity-100" onClick={() => set({ shaders: p.shaders.filter((x) => x !== v) })}>
                  <Trash2 className="size-3.5" />
                </IconButton>
              </div>
            ))}
          </div>
        </>
      )}
      {SLIDERS.map(([title, rows]) => (
        <div key={title} className="mt-6">
          <Head>{title}</Head>
          {rows.map(([k, label, hint]) => <Amount key={k} title={label} hint={hint || undefined} value={Number(s[k])} min={SIGNED.includes(k) ? -100 : 0} onChange={(v) => change({ [k]: v })} />)}
        </div>
      ))}
      <Head>Tint</Head>
      <Colour title="Dark parts" hint="The colour shadows turn to" value={s.shadows} fallback="#12304a" onChange={(shadows) => change({ shadows, tint: s.tint || 40 })} />
      <Colour title="Bright parts" hint="The colour light turns to" value={s.lights} fallback="#ffb070" onChange={(lights) => change({ lights, tint: s.tint || 40 })} />
      <Amount title="Tint strength" value={s.tint} onChange={(tint) => change({ tint })} />
      <Head>Keep it</Head>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save();
        }}
      >
        <Input aria-label="Name of your shader" value={name} maxLength={24} placeholder="Name your shader" onChange={(e) => setName(e.target.value)} wrapClassName="flex-1" />
        <Button type="submit" size="sm" variant="secondary" icon={<Save className="size-3.5" />} disabled={!name.trim()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => set({ shader: {} })}>
          Reset
        </Button>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ items */

const CORNERS = ["Front left", "Front right", "Back left", "Back right"];

function Slot({ id, label, on, onClick }: { id: string; label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("flex w-[104px] flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11.5px]", on ? "border-accent text-fg" : "border-line text-fg-3 hover:border-line-2")}>
      {id ? <img src={`${PICTURES}${path(id)}.png`} alt="" className="size-8 [image-rendering:pixelated]" /> : <span className="size-8 rounded-md border border-dashed border-line-2" />}
      <span className="line-clamp-2 text-center leading-tight">{label}</span>
    </button>
  );
}

export function ItemsTab() {
  const [p, set] = usePage();
  const all = useStanding((s) => s.achievements);
  const [slot, setSlot] = useState("held");
  const [find, setFind] = useState("");
  const current = slot === "held" ? p.held : slot.startsWith("prop") ? (p.props[Number(slot.slice(4))] ?? "") : medalItem(p, slot);
  const choose = (id: string) => {
    if (slot === "held") set({ held: id });
    else if (slot.startsWith("prop")) set({ props: CORNERS.map((_, i) => (i === Number(slot.slice(4)) ? id : (p.props[i] ?? ""))) });
    else set({ medal_items: Object.fromEntries([...Object.entries(p.medal_items).filter(([k]) => k !== slot), ...(id ? [[slot, id]] : [])]) });
  };
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (words.length ? ITEMS.filter((i) => words.every((w) => i.includes(w))) : ITEMS.filter((i) => /minecraft\/(campfire|soul_campfire|lantern|soul_lantern|diamond_sword|iron_sword|bow|fishing_rod|diamond_pickaxe|golden_pickaxe|spyglass|torch|crafting_table|bookshelf|enchanting_table|jukebox|tnt|cake|poppy|beacon|nether_star|end_crystal|clock|compass)$|create\/(wrench|cogwheel|goggles|brass_hand)$/.test(i))).slice(0, 96);
  return (
    <>
      <Head>You and your block</Head>
      <div className="flex flex-wrap gap-2">
        <Slot id={p.held} label="In your hand" on={slot === "held"} onClick={() => setSlot("held")} />
        {CORNERS.map((c, i) => <Slot key={c} id={p.props[i] ?? ""} label={c} on={slot === `prop${i}`} onClick={() => setSlot(`prop${i}`)} />)}
      </div>
      {all.length > 0 && (
        <>
          <Head>Achievements</Head>
          <div className="flex flex-wrap gap-2">{all.map((a) => <Slot key={a.id} id={medalItem(p, a.id)} label={a.name} on={slot === a.id} onClick={() => setSlot(a.id)} />)}</div>
        </>
      )}
      <div className="mt-6 flex items-center gap-2">
        <Input aria-label="Find an item" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find an item, a block or a mod: lantern, create, car…" wrapClassName="flex-1" />
        <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} disabled={!current} onClick={() => choose("")}>
          {slot === "held" || slot.startsWith("prop") ? "Nothing" : "Original"}
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5">
        {hits.map((i) => {
          const id = i.replace("/", ":");
          return (
            <button key={i} type="button" title={`${itemName(i)} (${i.split("/")[0]})`} aria-label={itemName(i)} aria-pressed={current === id} onClick={() => choose(id)} className={cn("grid aspect-square place-items-center rounded-lg border", current === id ? "border-accent" : "border-line hover:border-line-2")}>
              <img src={`${PICTURES}${i}.png`} alt="" loading="lazy" className="size-7 [image-rendering:pixelated]" />
            </button>
          );
        })}
      </div>
      {!hits.length && <p className="mt-3 text-[12.5px] text-fg-3">No item like that.</p>}
      <p className="mt-3 text-[12px] text-fg-3">{ITEMS.length.toLocaleString()} items from Minecraft and mods. Campfires burn, lanterns and torches give light.</p>
    </>
  );
}

/* ------------------------------------------------------------------ world */

const WORLD: Record<(typeof WORLDS)[number], string> = { none: "The void", cherry: "Cherry grove", nether: "Nether", end: "The End", snow: "Snowy forest", beach: "Beach" };
const TIME = { sunset: "Sunset", day: "Day", night: "Night", cycle: "Day and night" } as const;

interface SavedWorld {
  build_id: string;
  world: string;
  name: string;
  dimension: string;
  at: [number, number, number];
}
const keyOf = (w: SavedWorld) => `${w.build_id}/${w.world}`;

function OwnBuild() {
  const [p, set] = usePage();
  const [worlds, setWorlds] = useState<SavedWorld[] | null>(null);
  const [key, setKey] = useState("");
  const [at, setAt] = useState<string[]>(["0", "64", "0"]);
  const [radius, setRadius] = useState<"12" | "18" | "24">("18");
  const [busy, setBusy] = useState(false);
  const pickWorld = (w: SavedWorld | undefined) => {
    setKey(w ? keyOf(w) : "");
    if (w) setAt(w.at.map(String));
  };
  useEffect(() => {
    if (!native) return;
    let gone = false;
    call<SavedWorld[]>("list_page_worlds").then(
      (list) => {
        if (gone) return;
        setWorlds(list);
        pickWorld(list[0]);
      },
      () => !gone && setWorlds([]),
    );
    return () => void (gone = true);
  }, []);
  const world = worlds?.find((w) => keyOf(w) === key);
  const spot = at.map(Number);
  const cut = async () => {
    if (!world) return;
    setBusy(true);
    try {
      const piece = await call<WorldPiece>("read_world_piece", { buildId: world.build_id, world: world.world, dimension: world.dimension, at: spot, radius: Number(radius) });
      if (piece.blocks.length > 200_000) throw new Error("This spot has too many different blocks. Try a smaller size.");
      set({ build: { ...piece, name: "" }, world: "build" });
    } catch (e) {
      toast({ title: "That spot couldn't be used", body: e instanceof Error ? e.message : undefined, tone: "bad" });
    }
    setBusy(false);
  };
  return (
    <>
      <Head>Your own build</Head>
      <p className="text-[12.5px] leading-relaxed text-fg-3">Stand in a piece of one of your worlds. Visitors see its blocks. Coordinates, signs and what's in your chests are never sent, and ores and closed rooms are filled with stone.</p>
      {p.build && (
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1">
            <Pick on={p.world === "build"} onClick={() => set({ world: "build" })} label={`My build, ${p.build.size[0]} × ${p.build.size[2]} blocks`} wide />
          </div>
          <IconButton size="sm" label="Remove my build from the page" onClick={() => set({ build: null, ...(p.world === "build" && { world: "none" as const }) })}>
            <Trash2 className="size-3.5" />
          </IconButton>
        </div>
      )}
      {worlds === null ? (
        <p className="mt-3 text-[12.5px] text-fg-3">{native ? "Looking for your worlds…" : "Your worlds show in the desktop app."}</p>
      ) : !worlds.length ? (
        <p className="mt-3 text-[12.5px] text-fg-3">No worlds yet. Play a single-player world in one of your builds first.</p>
      ) : (
        <>
          <Row title="World">
            <select aria-label="World" value={key} onChange={(e) => pickWorld(worlds.find((w) => keyOf(w) === e.target.value))} className="h-9 w-64 rounded-[10px] border border-line bg-ink-2 px-2 text-[13px] outline-none focus:border-accent/60">
              {worlds.map((w) => <option key={keyOf(w)} value={keyOf(w)}>{`${w.name} (${w.build_id})`}</option>)}
            </select>
          </Row>
          <Row title="Spot" hint="X, Y and Z. It starts where you last stood; press F3 in the game to read others.">
            {["X", "Y", "Z"].map((axis, i) => <Input key={axis} aria-label={axis} inputMode="numeric" value={at[i]} onChange={(e) => setAt(at.map((v, k) => (k === i ? e.target.value : v)))} wrapClassName="w-20" />)}
          </Row>
          <Row title="Size">
            <Segmented value={radius} onChange={setRadius} options={[{ value: "12", label: "25 blocks" }, { value: "18", label: "37 blocks" }, { value: "24", label: "49 blocks" }]} />
          </Row>
          <div className="mt-3">
            <Button size="sm" variant="primary" icon={busy ? <Loader2 className="size-3.5 animate-spin" /> : <MapPin className="size-3.5" />} disabled={busy || !world || spot.some((n) => !Number.isInteger(n)) || at.some((v) => !v.trim())} onClick={() => void cut()}>
              Put me there
            </Button>
          </div>
        </>
      )}
    </>
  );
}

export function WorldTab() {
  const [p, set] = usePage();
  const sky = p.world !== "nether" && p.world !== "end" && p.world !== "none";
  return (
    <>
      <Head>Where you are</Head>
      <div className="grid grid-cols-3 gap-2">{WORLDS.map((w) => <Pick key={w} on={p.world === w} onClick={() => set({ world: w })} label={WORLD[w]} />)}</div>
      {sky && (
        <>
          <Head>Time</Head>
          <div className="grid grid-cols-4 gap-2">{TIMES.map((t) => <Pick key={t} on={p.time === t} onClick={() => set({ time: t })} label={TIME[t]} />)}</div>
        </>
      )}
      {p.world !== "none" && (
        <>
          <Head>Weather</Head>
          <div className="grid grid-cols-3 gap-2">{WEATHER.map((w) => <Pick key={w} on={p.weather === w} onClick={() => set({ weather: w })} label={cap(w)} />)}</div>
        </>
      )}
      <div className="mt-6" />
      <OwnBuild />
    </>
  );
}
