/** The live picture of the public page in the editor, and the tabs that change its world, shader and items. */
import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Loader2, MapPin, RotateCcw, Save, Trash2, X } from "lucide-react";
import { call, native } from "@/backend/tauri";
import { Amount, Colour, Head, Pick, usePage } from "@/components/space/PageEditor";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Row, Segmented, Switch } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import itemIds from "@/lib/pageItems.json";
import { skinUrl } from "@/lib/skin";
import { MOST_WORLDS, PLAIN_SHADER, TIMES, WEATHER, WORLDS, loadWorlds, removeWorld, shareWorld, useProfile, worldPiece, type PublicPage, type Shader, type WorldFacts, type WorldPiece } from "@/stores/profile";
import { petSkins } from "@/stores/pets";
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

export function ScenePreview({ page, name, open }: { page: PublicPage; name: string; open?: "pets" }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const skin = useProfile((s) => s.skin);
  const all = useStanding((s) => s.achievements);
  const mine = useProfile((s) => s.card?.achievements);
  const shared = useProfile((s) => s.worlds);
  const at = page.world === "build" ? shared?.find((w) => w.slot === page.build) : undefined;
  const [build, setBuild] = useState<WorldPiece | null>(null);
  useEffect(() => {
    let gone = false;
    if (!at) setBuild(null);
    else worldPiece(at).then((b) => !gone && setBuild(b), () => !gone && setBuild(null));
    return () => void (gone = true);
  }, [at]);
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
      held: page.held && path(page.held), props: page.props.map((x) => x && path(x)), open, pets: page.pets.map(({ kind, look, mark, collar, baby, name, born }) => ({ kind, look, mark, collar, baby, name, born })), world: page.world === "build" && !build ? "none" : page.world, time: page.time, weather: page.weather,
      build: page.world === "build" && build ? { ...build, pictures: Object.fromEntries(build.palette.flatMap((b, i) => (KNOWN.has(path(b.split("~")[0])) ? [[i, `${PICTURES}${path(b.split("~")[0])}.png?3d`]] : []))) } : null,
    });
  }, [page, name, open, skin, all, mine, build]);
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
      if (e.data !== "space-ready" || e.source !== frame.current?.contentWindow) return;
      const scene = JSON.parse(built);
      void (scene.pets.length ? petSkins() : Promise.resolve({})).then((pet_skins) => frame.current?.contentWindow?.postMessage({ scene: { ...scene, shader: now.current, pet_skins } }, "*"));
    };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, [built]);
  return <iframe key={built} ref={frame} src="space/index.html" title="Preview of your page" className="absolute inset-0 size-full border-0 bg-black" />;
}

/* ----------------------------------------------------------------- shader */

/** The same list as `cultLooks` in public/space/world.js, which visitors pick from (scripts/space-looks.test.mjs compares them). The time of day goes with the look. */
const LOOKS: [string, Partial<Shader>, PublicPage["time"]?][] = [
  ["None", {}],
  ["Cinematic", { brightness: -6, contrast: 40, bloom: 60, rays: 45, vignette: 65, saturation: -8, warmth: 10, shadows: "#0b3a52", lights: "#ff9d52", tint: 62 }, "sunset"],
  ["Golden hour", { brightness: 14, warmth: 85, bloom: 65, rays: 90, saturation: 25, vignette: 25, lights: "#ffb13d", shadows: "#6a2f2a", tint: 52 }, "sunset"],
  ["Moonlight", { brightness: -14, warmth: -75, saturation: -30, bloom: 55, rays: 30, vignette: 55, shadows: "#0a1f5c", lights: "#9cc4ff", tint: 62 }, "night"],
  ["Nether heat", { haze: 60, warmth: 70, contrast: 28, bloom: 65, vignette: 45, shadows: "#4d0a06", lights: "#ff6a2a", tint: 58 }, "sunset"],
  ["Dream", { brightness: 4, contrast: -22, bloom: 75, saturation: 30, haze: 14, lights: "#ffb0e6", shadows: "#5a3fa8", tint: 55 }, "day"],
  ["Retro", { pixels: 62, lines: 50, split: 25, saturation: 35, grain: 15, contrast: 15, bloom: 20 }],
  ["VHS", { split: 85, lines: 65, grain: 60, saturation: -20, contrast: 12, haze: 12, vignette: 45 }],
  ["Noir", { brightness: -14, saturation: -100, contrast: 55, vignette: 75, grain: 45, bloom: 20 }],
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
      <div className="grid grid-cols-3 gap-2">{LOOKS.map(([n, v, time]) => <Pick key={n} on={same(p.shader, v)} onClick={() => set({ shader: { ...v, name: "" }, ...(time && { time }) })} label={n} />)}</div>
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
  seed: string;
  facts: WorldFacts;
}
const keyOf = (w: SavedWorld) => `${w.build_id}/${w.world}`;

function OwnBuild() {
  const [p, set] = usePage();
  const [worlds, setWorlds] = useState<SavedWorld[] | null>(null);
  const [key, setKey] = useState("");
  const [at, setAt] = useState<string[]>(["0", "64", "0"]);
  const [radius, setRadius] = useState<"12" | "18" | "24">("18");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [withSeed, setWithSeed] = useState(false);
  const [withFacts, setWithFacts] = useState(true);
  const shared = useProfile((s) => s.worlds);
  const full = (shared?.length ?? 0) >= MOST_WORLDS;
  const pickWorld = (w: SavedWorld | undefined) => {
    setKey(w ? keyOf(w) : "");
    if (w) {
      setAt(w.at.map(String));
      setName(w.name.slice(0, 40));
    }
  };
  useEffect(() => {
    if (!native) return;
    void loadWorlds().catch(() => toast({ title: "Your shared worlds couldn't be loaded", tone: "bad" }));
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
  const share = async (make: () => Promise<Parameters<typeof shareWorld>[0] | null>) => {
    setBusy(true);
    try {
      const made = await make();
      if (made && made.piece.blocks.length > 200_000) throw new Error("There are too many different blocks. Try a smaller size.");
      if (made) {
        const slot = await shareWorld(made);
        set({ build: slot, world: "build" });
        toast({ title: `${made.name} is on your page`, body: "Visitors can walk in it. You stand in it now.", tone: "ok" });
      }
    } catch (e) {
      toast({ title: "That couldn't be shared", body: e instanceof Error ? e.message : typeof e === "string" ? e : undefined, tone: "bad" });
    }
    setBusy(false);
  };
  const cut = () =>
    share(async () => {
      if (!world) return null;
      const piece = await call<WorldPiece>("read_world_piece", { buildId: world.build_id, world: world.world, dimension: world.dimension, at: spot, radius: Number(radius) });
      return { name: name.trim(), seed: withSeed ? world.seed : "", facts: withFacts ? world.facts : null, piece };
    });
  const pickFile = () =>
    share(async () => {
      const s = await call<{ name: string; piece: WorldPiece } | null>("pick_structure");
      return s && { name: s.name.trim().slice(0, 40) || "Structure", seed: "", facts: null, piece: s.piece };
    });
  const remove = (slot: number) => removeWorld(slot).catch((e: unknown) => toast({ title: "That world couldn't be removed", body: e instanceof Error ? e.message : undefined, tone: "bad" }));
  return (
    <>
      <Head>Worlds visitors can walk in, {shared?.length ?? 0} of {MOST_WORLDS}</Head>
      <p className="text-[12.5px] leading-relaxed text-fg-3">Share a piece of any world you play, or a structure file. Coordinates, signs and what's in your chests are never sent, and ores and closed rooms are filled with stone.</p>
      {shared?.map((w) => (
        <div key={w.slot} className="mt-2 flex items-center gap-2">
          <div className="flex-1">
            <Pick on={p.world === "build" && p.build === w.slot} onClick={() => set({ world: "build", build: w.slot })} label={`${w.name}, ${w.size[0]} × ${w.size[2]} blocks${w.seed ? ", with seed" : ""}`} wide />
          </div>
          <IconButton size="sm" label={`Remove ${w.name} from the page`} onClick={() => void remove(w.slot)}>
            <Trash2 className="size-3.5" />
          </IconButton>
        </div>
      ))}
      <Head>Add one</Head>
      <Button size="sm" variant="secondary" icon={<FileUp className="size-3.5" />} disabled={!native || busy || full || shared === null} onClick={() => void pickFile()}>
        Structure file (.nbt, .schem)
      </Button>
      {worlds === null ? (
        <p className="mt-3 text-[12.5px] text-fg-3">{native ? "Looking for your worlds…" : "Your worlds show in the desktop app."}</p>
      ) : !worlds.length ? (
        <p className="mt-3 text-[12.5px] text-fg-3">No worlds yet. Play a single-player world in one of your builds first.</p>
      ) : (
        <div className="mt-3">
          <Row title="World">
            <select aria-label="World" value={key} onChange={(e) => pickWorld(worlds.find((w) => keyOf(w) === e.target.value))} className="h-9 w-64 rounded-[10px] border border-line bg-ink-2 px-2 text-[13px] outline-none focus:border-accent/60">
              {worlds.map((w) => <option key={keyOf(w)} value={keyOf(w)}>{`${w.name} (${w.build_id})`}</option>)}
            </select>
          </Row>
          <Row title="Name on your page">
            <Input aria-label="Name on your page" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} wrapClassName="w-64" />
          </Row>
          <Row title="Spot" hint="X, Y and Z. It starts where you last stood; press F3 in the game to read others.">
            {["X", "Y", "Z"].map((axis, i) => <Input key={axis} aria-label={axis} inputMode="numeric" value={at[i]} onChange={(e) => setAt(at.map((v, k) => (k === i ? e.target.value : v)))} wrapClassName="w-20" />)}
          </Row>
          <Row title="Size">
            <Segmented value={radius} onChange={setRadius} options={[{ value: "12", label: "25 blocks" }, { value: "18", label: "37 blocks" }, { value: "24", label: "49 blocks" }]} />
          </Row>
          <Row title="Show my level and stats there" hint={world ? `Level ${world.facts.level}, ${world.facts.mined.toLocaleString()} blocks mined` : undefined}>
            <Switch label="Show my level and stats there" checked={withFacts} onChange={setWithFacts} />
          </Row>
          <Row title="Show the seed" hint="Anyone who has it can make the same world and find places near your base.">
            <Switch label="Show the seed" checked={withSeed} onChange={setWithSeed} />
          </Row>
          <div className="mt-3">
            <Button size="sm" variant="primary" icon={busy ? <Loader2 className="size-3.5 animate-spin" /> : <MapPin className="size-3.5" />} disabled={busy || full || shared === null || !world || !name.trim() || spot.some((n) => !Number.isInteger(n)) || at.some((v) => !v.trim())} onClick={() => void cut()}>
              Share this world
            </Button>
          </div>
        </div>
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
