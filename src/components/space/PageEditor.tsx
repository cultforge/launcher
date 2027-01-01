/** Everything a player can change on their page at me.cultforge.com. It saves by itself. */
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, ExternalLink, Plus, Trash2 } from "lucide-react";
import { openExternal } from "@/backend/sidecar";
import { ItemsTab, ScenePreview, ShaderTab, WorldTab } from "@/components/space/PageScene";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, Input, Row, Segmented, Slider, Switch, Tabs } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { profileUrl } from "@/lib/profileUrl";
import { MOTES, MUSIC, PAGE, PETS, PLATFORMS, POSES, SECTIONS, STATS, useProfile, type PublicPage, type Section } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { useStanding } from "@/stores/standing";

export const ROOMS = { forge: ["Forge", "#ff6b2c"], night: ["Night", "#5b8dff"], sakura: ["Sakura", "#ff5fb0"], deep: ["Deep dark", "#16e0bd"] } as const;
const BLOCK: Record<PublicPage["platform"], [string, string]> = {
  grass: ["Grass", "linear-gradient(#5aa846 38%, #6f4a30 38%)"], snow: ["Snow", "linear-gradient(#f2f6fa 38%, #6f4a30 38%)"], sand: ["Sand", "#dcd0a0"], stone: ["Stone", "#77777c"],
  netherrack: ["Netherrack", "#7c3434"], endstone: ["End stone", "#dfe0a5"], amethyst: ["Amethyst", "#8a63c9"], obsidian: ["Obsidian", "#1f1830"], none: ["None", "transparent"],
};
const MOTE = { room: "Room sparks", embers: "Embers", snow: "Snow", petals: "Petals", fireflies: "Fireflies", none: "None" } as const;
const SECTION: Record<Section, string> = { medals: "Achievements", stats: "Stats", chest: "Chest", squad: "Squad", journal: "Journal", worlds: "Worlds" };
const PET: Record<PublicPage["pet"], string> = { none: "None", cat: "Cat", wolf: "Wolf", fox: "Fox", slime: "Slime", bee: "Bee", chicken: "Chicken" };
const TUNE: Record<PublicPage["music"], string> = { calm: "Calm", adventure: "Adventure", spooky: "Spooky", none: "None" };
const STAT: Record<(typeof STATS)[number], string> = { playtime_seconds: "Time played", distance_m: "Distance travelled", blocks_mined: "Blocks mined", items_crafted: "Items crafted", mob_kills: "Mobs defeated", deaths: "Deaths" };
const DETAILS: [string, string][] = [["title", "Title"], ["bio", "Bio"], ["since", "Join date"], ["pins", "Featured achievements"], ["score", "Score"], ["rank", "World rank"], ["tier", "Tier"], ["level", "Level from your worlds"], ["ranks", "Places per category"], ["guilds", "Guilds and your place in them"], ["count", "Achievement count"], ["servers", "Servers you play on"], ["unlocks", "Latest unlocks"]];
const SQUAD_NAMES = ["Squad", "The Crew", "SMP Gang", "Duo", "Raid Party", "Homies"];

type Tab = "look" | "world" | "shader" | "items" | "you" | "sections" | "achievements" | "squad" | "journal";
const field = "w-full rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] outline-none placeholder:text-fg-4 focus:border-accent/60";

export const usePage = () => {
  const page = useProfile((s) => s.page);
  return [useMemo(() => ({ ...PAGE, ...page }), [page]), useProfile.getState().setPage] as const;
};

export const Head = ({ children }: { children: ReactNode }) => <div className="mb-2 mt-6 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3 first:mt-0">{children}</div>;

export function Pick({ on, onClick, label, wide, children }: { on: boolean; onClick: () => void; label: string; wide?: boolean; children?: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn(wide && "w-full", "relative flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[12.5px] font-medium", on ? "border-accent text-fg" : "border-line text-fg-2 hover:border-line-2")}>
      {children}
      {label}
      {on && <Check className="ml-auto size-3.5 text-accent" />}
    </button>
  );
}

const Swatch = ({ fill }: { fill: string }) => <span className="size-4 shrink-0 rounded-[4px] border border-line-2" style={{ background: fill }} />;

export function Colour({ title, hint, value, fallback, onChange }: { title: string; hint: string; value: string; fallback: string; onChange: (v: string) => void }) {
  return (
    <Row title={title} hint={hint}>
      {value && (
        <Button size="xs" variant="ghost" onClick={() => onChange("")}>
          Reset
        </Button>
      )}
      <input type="color" aria-label={title} value={value || fallback} onChange={(e) => onChange(e.target.value)} className="h-8 w-12 cursor-pointer rounded-lg border border-line-2 bg-transparent p-0.5" />
    </Row>
  );
}

export const Amount = ({ title, hint, value, min = 0, max = 100, onChange }: { title: string; hint?: string; value: number; min?: number; max?: number; onChange: (v: number) => void }) => (
  <Row title={title} hint={hint}>
    <div className="w-52">
      <Slider value={value} min={min} max={max} step={1} onChange={(v) => onChange(Math.round(v))} />
    </div>
    <span className="w-9 text-right text-[12px] tabular-nums text-fg-3">{value}</span>
  </Row>
);

const Toggle = ({ title, hint, on, set }: { title: string; hint?: string; on: boolean; set: (v: boolean) => void }) => (
  <Row title={title} hint={hint}>
    <Switch label={title} checked={on} onChange={set} />
  </Row>
);

/** The list with item `i` moved one place. */
const moved = <T,>(list: T[], i: number, by: number): T[] => {
  const next = [...list];
  next.splice(i + by, 0, ...next.splice(i, 1));
  return next;
};

const Order = ({ i, n, name, move }: { i: number; n: number; name: string; move: (by: number) => void }) => (
  <>
    <IconButton size="sm" label={`Move ${name} up`} disabled={i === 0} onClick={() => move(-1)}>
      <ArrowUp className="size-3.5" />
    </IconButton>
    <IconButton size="sm" label={`Move ${name} down`} disabled={i === n - 1} onClick={() => move(1)}>
      <ArrowDown className="size-3.5" />
    </IconButton>
  </>
);

function Look() {
  const [p, set] = usePage();
  return (
    <>
      <Head>Pose</Head>
      <div className="grid grid-cols-3 gap-2">{POSES.map((x) => <Pick key={x} on={p.pose === x} onClick={() => set({ pose: x })} label={x[0].toUpperCase() + x.slice(1)} />)}</div>
      <Head>Standing on</Head>
      <div className="grid grid-cols-3 gap-2">{PLATFORMS.map((x) => <Pick key={x} on={p.platform === x} onClick={() => set({ platform: x })} label={BLOCK[x][0]}><Swatch fill={BLOCK[x][1]} /></Pick>)}</div>
      <Head>Room</Head>
      <div className="grid grid-cols-4 gap-2">{(Object.keys(ROOMS) as PublicPage["room"][]).map((x) => <Pick key={x} on={p.room === x} onClick={() => set({ room: x })} label={ROOMS[x][0]}><Swatch fill={ROOMS[x][1]} /></Pick>)}</div>
      <Head>Pet</Head>
      <div className="grid grid-cols-4 gap-2">{PETS.map((x) => <Pick key={x} on={p.pet === x} onClick={() => set({ pet: x })} label={PET[x]} />)}</div>
      {p.pet !== "none" && <Row title="Its name" hint="It follows you when you visit others"><Input aria-label="Name of your pet" value={p.pet_name} maxLength={16} placeholder={PET[p.pet]} onChange={(e) => set({ pet_name: e.target.value })} wrapClassName="w-44" /></Row>}
      <Head>Floating in the air</Head>
      <div className="grid grid-cols-3 gap-2">{MOTES.map((x) => <Pick key={x} on={p.motes === x} onClick={() => set({ motes: x })} label={MOTE[x]} />)}</div>
      <Head>Light and colour</Head>
      <Colour title="Light" hint="Replaces the room's own light" value={p.light} fallback={ROOMS[p.room][1]} onChange={(light) => set({ light })} />
      <Colour title="Text accent" hint="Your title, tier and the small lines" value={p.accent} fallback="#ffb84d" onChange={(accent) => set({ accent })} />
      <Amount title="Glow" value={p.glow} onChange={(glow) => set({ glow })} />
      <Amount title="Amount in the air" value={p.motes_amount} onChange={(motes_amount) => set({ motes_amount })} />
      <Toggle title="Light ring" hint="Sparks that circle your block" on={p.ring} set={(ring) => set({ ring })} />
      <Head>For visitors</Head>
      <Row title="Music" hint="Plays when they press Music">
        <Segmented value={p.music} onChange={(music) => set({ music })} options={MUSIC.map((m) => ({ value: m, label: TUNE[m] }))} />
      </Row>
      <Toggle title="Hidden gems" hint="Five to find in every world they explore" on={p.gems} set={(gems) => set({ gems })} />
      <Head>Camera</Head>
      <Amount title="Closeness" value={p.zoom} onChange={(zoom) => set({ zoom })} />
      <Amount title="Angle" hint="Which side of you visitors see first" value={p.angle} min={-180} max={180} onChange={(angle) => set({ angle })} />
    </>
  );
}

function You() {
  const [p, set] = usePage();
  const worn = useProfile((s) => s.skin.kind);
  return (
    <>
      <Head>Bio</Head>
      <textarea value={p.bio} maxLength={140} rows={2} onChange={(e) => set({ bio: e.target.value })} placeholder="A line about you" className={cn(field, "resize-none")} />
      <Head>What you say when someone clicks you</Head>
      <div className="space-y-2">
        {p.greetings.map((g, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label={`Greeting ${i + 1}`} value={g} maxLength={80} onChange={(e) => set({ greetings: p.greetings.map((x, k) => (k === i ? e.target.value : x)) })} wrapClassName="flex-1" />
            <IconButton size="sm" label="Remove greeting" onClick={() => set({ greetings: p.greetings.filter((_, k) => k !== i) })}>
              <Trash2 className="size-3.5" />
            </IconButton>
          </div>
        ))}
        {p.greetings.length < 5 && (
          <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => set({ greetings: [...p.greetings, ""] })}>
            Add a line
          </Button>
        )}
      </div>
      <Head>Layout</Head>
      <Row title="Name size">
        <Segmented value={p.name_size} onChange={(name_size) => set({ name_size })} options={[{ value: "s", label: "Small" }, { value: "m", label: "Normal" }, { value: "l", label: "Large" }]} />
      </Row>
      <Toggle title="Name on the right" hint="Swaps your name and your score" on={p.swap} set={(swap) => set({ swap })} />
      <Head>Show</Head>
      {DETAILS.map(([id, text]) => <Toggle key={id} title={text} on={!p.hide.includes(id)} set={(on) => set({ hide: on ? p.hide.filter((x) => x !== id) : [...p.hide, id] })} />)}
      <Head>Skin</Head>
      <p className="text-[12.5px] leading-relaxed text-fg-3">
        {worn === "file"
          ? "Skins from the CultStore show on your page. A skin file you uploaded yourself only shows on this PC: publish it in the Creator Studio to wear it in public."
          : "Your page shows the head you chose with Head in your space, or the CultStore skin you wear."}
      </p>
    </>
  );
}

function Sections() {
  const [p, set] = usePage();
  const off = SECTIONS.filter((s) => !p.sections.includes(s));
  const name = (s: Section) => <Input aria-label={`Name of ${SECTION[s]}`} value={p.names[s] ?? ""} placeholder={SECTION[s]} maxLength={16} onChange={(e) => set({ names: { ...p.names, [s]: e.target.value } })} wrapClassName="w-40" />;
  return (
    <>
      <Head>Menu, in this order</Head>
      {p.sections.map((s, i) => (
        <Row key={s} title={SECTION[s]}>
          {name(s)}
          <Order i={i} n={p.sections.length} name={SECTION[s]} move={(by) => set({ sections: moved(p.sections, i, by) })} />
          <Switch label={`Show ${SECTION[s]}`} checked onChange={() => set({ sections: p.sections.filter((x) => x !== s) })} />
        </Row>
      ))}
      {off.map((s) => (
        <Row key={s} title={SECTION[s]} hint="Hidden">
          <Switch label={`Show ${SECTION[s]}`} checked={false} onChange={() => set({ sections: [...p.sections, s] })} />
        </Row>
      ))}
      <Head>Stats to show</Head>
      <p className="text-[12.5px] text-fg-3">They only show when your server stats are public (Space, Game stats).</p>
      {STATS.map((k) => {
        const shown: string[] = p.stats ?? [...STATS];
        return <Toggle key={k} title={STAT[k]} on={shown.includes(k)} set={(on) => set({ stats: STATS.filter((x) => (x === k ? on : shown.includes(x))) })} />;
      })}
    </>
  );
}

function Achievements() {
  const [p, set] = usePage();
  const all = useStanding((s) => s.achievements);
  const mine = useProfile((s) => s.card?.achievements);
  const won = new Set(mine?.map((a) => a.id));
  const ids = all.map((a) => a.id).sort((a, b) => Number(won.has(b)) - Number(won.has(a)));
  const shown = p.medals ?? ids;
  const nameOf = (id: string) => all.find((a) => a.id === id)?.name ?? id.replace(/_/g, " ");
  const state = (id: string) => (won.has(id) ? "Unlocked" : "Locked");
  return (
    <>
      <Toggle title="Choose them myself" hint={p.medals ? "Only the ones below show, in this order" : "All achievements show, unlocked ones first"} on={p.medals !== null} set={(on) => set({ medals: on ? ids.filter((id) => won.has(id)) : null })} />
      <Toggle title="Show locked ones" hint="As dark shapes, so visitors see what's left" on={p.locked} set={(locked) => set({ locked })} />
      {p.medals && (
        <>
          <Head>On your page</Head>
          {!shown.length && <p className="text-[12.5px] text-fg-3">None yet. Add some from the list below.</p>}
          {shown.map((id, i) => (
            <Row key={id} title={nameOf(id)} hint={state(id)}>
              <Order i={i} n={shown.length} name={nameOf(id)} move={(by) => set({ medals: moved(shown, i, by) })} />
              <Switch label={`Show ${nameOf(id)}`} checked onChange={() => set({ medals: shown.filter((x) => x !== id) })} />
            </Row>
          ))}
          <Head>Not shown</Head>
          {ids.filter((id) => !shown.includes(id)).map((id) => (
            <Row key={id} title={nameOf(id)} hint={state(id)}>
              <Switch label={`Show ${nameOf(id)}`} checked={false} onChange={() => set({ medals: [...shown, id] })} />
            </Row>
          ))}
        </>
      )}
    </>
  );
}

function Squad() {
  const [p, set] = usePage();
  const friends = useSocial((s) => s.friends);
  const rest = friends.filter((f) => !p.squad.some((m) => m.id === f.id));
  return (
    <>
      <Head>What you call them</Head>
      <div className="flex flex-wrap items-center gap-2">
        {SQUAD_NAMES.map((n) => <Pick key={n} on={(p.names.squad || "Squad") === n} onClick={() => set({ names: { ...p.names, squad: n } })} label={n} />)}
        <Input aria-label="Your own name for them" value={p.names.squad ?? ""} placeholder="Your own" maxLength={16} onChange={(e) => set({ names: { ...p.names, squad: e.target.value } })} wrapClassName="w-36" />
      </div>
      <Head>On your page · {p.squad.length} of 8</Head>
      {!p.squad.length && <p className="text-[12.5px] text-fg-3">Add friends below. They stand next to each other in their own skin and pose.</p>}
      {p.squad.map((m, i) => {
        const f = friends.find((x) => x.id === m.id);
        return (
          <Row key={m.id} title={f?.name ?? "Not your friend anymore"} hint={f ? undefined : "Doesn't show on your page"}>
            <Input aria-label={`Role of ${f?.name ?? "player"}`} value={m.role} placeholder="Role, e.g. Redstoner" maxLength={24} onChange={(e) => set({ squad: p.squad.map((x) => (x.id === m.id ? { ...x, role: e.target.value } : x)) })} wrapClassName="w-44" />
            <Order i={i} n={p.squad.length} name={f?.name ?? "player"} move={(by) => set({ squad: moved(p.squad, i, by) })} />
            <IconButton size="sm" label="Remove from the squad" onClick={() => set({ squad: p.squad.filter((x) => x.id !== m.id) })}>
              <Trash2 className="size-3.5" />
            </IconButton>
          </Row>
        );
      })}
      <Head>Friends</Head>
      {!rest.length && <p className="text-[12.5px] text-fg-3">{friends.length ? "All your friends are in." : "Add friends in CultForge first."}</p>}
      {rest.map((f) => (
        <div key={f.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
          <Avatar name={f.name} hue={f.hue} src={f.avatar} size={28} />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{f.name}</span>
          <Button size="xs" variant="secondary" disabled={p.squad.length >= 8} onClick={() => set({ squad: [...p.squad, { id: f.id, role: "" }] })}>
            Add
          </Button>
        </div>
      ))}
    </>
  );
}

/** Also the Journal tab of the player's space. */
export function JournalEditor() {
  const [p, set] = usePage();
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const edit = (i: number, change: Partial<PublicPage["journal"][number]>) => set({ journal: p.journal.map((e, k) => (k === i ? { ...e, ...change } : e)) });
  return (
    <div>
      <div className="mb-4 flex items-center gap-4">
        <p className="flex-1 text-[12.5px] text-fg-3">Everyone who opens your public page can read this.</p>
        <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} disabled={p.journal.length >= 30 || p.journal[0]?.text === ""} onClick={() => set({ journal: [{ title: "", text: "", date }, ...p.journal] })}>
          New entry
        </Button>
      </div>
      {!p.journal.length && <p className="py-6 text-[13px] text-fg-3">Nothing written yet. Tell people what you're building, where you've been or how you died.</p>}
      <div className="space-y-6">
        {p.journal.map((e, i) => (
          <div key={i} className="border-l-2 border-line-2 pl-4 focus-within:border-accent">
            <div className="flex items-center gap-3">
              <input type="date" aria-label="Date" value={e.date} max={date} onChange={(x) => x.target.value && edit(i, { date: x.target.value })} className="bg-transparent text-[12px] text-accent outline-none" />
              <div className="flex-1" />
              <span className="text-[11.5px] tabular-nums text-fg-4">{e.text.length}/600</span>
              <IconButton size="sm" label="Delete entry" onClick={() => set({ journal: p.journal.filter((_, k) => k !== i) })}>
                <Trash2 className="size-3.5" />
              </IconButton>
            </div>
            <input aria-label="Title" value={e.title} maxLength={60} placeholder="Title" onChange={(x) => edit(i, { title: x.target.value })} className="w-full bg-transparent text-[16px] font-semibold outline-none placeholder:text-fg-4" />
            <textarea aria-label="Entry" value={e.text} maxLength={600} rows={3} placeholder="What happened?" onChange={(x) => edit(i, { text: x.target.value })} className="mt-1 w-full resize-y bg-transparent text-[13.5px] leading-relaxed text-fg-2 outline-none placeholder:text-fg-4" />
          </div>
        ))}
      </div>
    </div>
  );
}

const BODY: Record<Tab, () => ReactNode> = { look: Look, world: WorldTab, shader: ShaderTab, items: ItemsTab, you: You, sections: Sections, achievements: Achievements, squad: Squad, journal: JournalEditor };

export function PageEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("look");
  const [p] = usePage();
  const waiting = useProfile((s) => s.unsent.length > 0);
  const me = useSocial((s) => s.me);
  const Body = BODY[tab];
  return (
    <Modal open={open} onClose={onClose} label="Your public page" className="w-[min(1240px,calc(100vw-48px))] max-w-none">
      <ModalHeader title="Your public page" sub={me.handle ? profileUrl(me.handle, me.id).replace("https://", "") : undefined} onClose={onClose} />
      <div className="flex h-[min(700px,calc(100vh-190px))]">
        <div className="relative w-[min(460px,40%)] shrink-0 bg-black">
          <ScenePreview page={p} name={me.handle.replace(/^@/, "") || me.name} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="px-6">
            <Tabs value={tab} onChange={setTab} className="-mx-1 flex-wrap" tabs={[{ value: "look", label: "Look" }, { value: "world", label: "World" }, { value: "shader", label: "Shader" }, { value: "items", label: "Items" }, { value: "you", label: "You" }, { value: "sections", label: "Sections" }, { value: "achievements", label: "Achievements" }, { value: "squad", label: "Squad" }, { value: "journal", label: "Journal" }]} />
          </div>
          <div key={tab} className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-5">
            <Body />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-line px-6 py-3">
        <span role="status" className="flex-1 text-[12px] text-fg-3">{waiting ? "Saved on this PC, not on your page yet." : "Saved. Your page follows within a few minutes."}</span>
        <Button size="sm" variant="ghost" icon={<ExternalLink className="size-3.5" />} disabled={!me.id} onClick={() => void openExternal(profileUrl(me.handle, me.id))}>
          Open my page
        </Button>
        <Button size="sm" variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
