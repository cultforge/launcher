/** The Family tab: the animals the player tamed in Minecraft, on one lawn, to feed, play with and celebrate. */
import { useEffect, useRef, useState } from "react";
import { Cake, Check, Cookie, Loader2, RotateCcw, Star, Volleyball } from "lucide-react";
import { native } from "@/backend/tauri";
import { usePage } from "@/components/space/PageEditor";
import { ScenePreview } from "@/components/space/PageScene";
import { Button, IconButton } from "@/components/ui/Button";
import { Switch } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { ageOn, dayOf, heartsOf, isBirthday, MOST_PETS, type PagePet } from "@/lib/petCare";
import { careFor, favourite, findPets, showPet, useFamily, usePets } from "@/stores/pets";
import { useSocial } from "@/stores/social";

const kindName = (k: string) => k[0].toUpperCase() + k.slice(1).replace("_", " ");

export function Family() {
  const [page] = usePage();
  const me = useSocial((s) => s.me);
  const family = useFamily();
  const { found, run } = usePets();
  const [looking, setLooking] = useState(false);
  const scene = useRef<HTMLDivElement>(null);
  const today = dayOf();
  const lawn = family.slice(0, MOST_PETS); // those on the page come first
  const act = (pet: unknown) => scene.current?.querySelector("iframe")?.contentWindow?.postMessage({ pet }, "*");
  const look = async () => {
    setLooking(true);
    await findPets();
    setLooking(false);
  };
  useEffect(() => {
    if (usePets.getState().found === null) void look();
    usePets.setState({ home: true });
    return () => void usePets.setState({ home: false });
  }, []);

  if (!family.length)
    return (
      <div className="max-w-[56ch] py-10">
        <h2 className="text-[20px] font-semibold tracking-tight">{looking || (native && found === null) ? "Looking through your worlds" : "No pets yet"}</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-fg-3">
          Tame a wolf, cat, parrot, horse, donkey, mule, llama or fox in one of your worlds, or on a guild server that runs on CultAgent. It shows up here after you leave the world; on a server within a few minutes. A name tag becomes its name.
        </p>
        <Button className="mt-4" size="sm" variant="secondary" loading={looking} icon={<RotateCcw className="size-3.5" />} onClick={() => void look()}>
          Look again
        </Button>
      </div>
    );

  return (
    <div className="grid grid-cols-12 gap-8">
      <div className="col-span-12 lg:col-span-7">
        <div ref={scene} className="relative h-[520px] overflow-hidden rounded-2xl">
          <ScenePreview page={{ ...page, pets: lawn }} name={me.handle.replace(/^@/, "") || me.name} open="pets" />
        </div>
        <div className="mt-3 flex items-center gap-4">
          <Switch label="Let them run over the launcher" checked={run} onChange={(v) => usePets.setState({ run: v })} />
          <span className="text-[12.5px] text-fg-2">Let them run over the launcher</span>
          <div className="flex-1" />
          <IconButton size="sm" label="Look for new pets" disabled={looking} onClick={() => void look()}>
            {looking ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
          </IconButton>
        </div>
      </div>
      <ul className="col-span-12 max-h-[570px] divide-y divide-line overflow-y-auto lg:col-span-5">
        {family.map((p, i) => (
          <PetRow
            key={p.id}
            pet={p}
            today={today}
            shown={page.pets.some((x) => x.id === p.id)}
            full={page.pets.length >= MOST_PETS}
            first={page.pets[0]?.id === p.id}
            feed={() => (careFor(p, "fed"), i < lawn.length && act({ treat: i }))}
            play={() => (careFor(p, "played"), act({ ball: true }))}
            party={() => act({ party: true })}
          />
        ))}
      </ul>
    </div>
  );
}

function PetRow({ pet: p, today, shown, full, first, feed, play, party }: { pet: PagePet; today: string; shown: boolean; full: boolean; first: boolean; feed: () => void; play: () => void; party: () => void }) {
  const hearts = heartsOf(p.bond), cake = isBirthday(p.born, today), age = ageOn(p.born, today);
  return (
    <li className="py-4 pr-2 first:pt-0">
      <div className="flex items-center gap-2">
        <span className="truncate text-[15px] font-semibold tracking-tight">{p.name}</span>
        <span role="img" aria-label={`Bond ${hearts} of 5`} title="Grows with one treat and one game a day" className="text-[12px] tracking-[0.1em] text-[#ff5f8f]">
          {"♥".repeat(hearts)}
          <span className="opacity-25">{"♥".repeat(5 - hearts)}</span>
        </span>
        <div className="flex-1" />
        <IconButton size="sm" label={first ? `${p.name} stands beside you` : `Let ${p.name} stand beside you`} aria-pressed={first} onClick={() => favourite(p)}>
          <Star className={cn("size-3.5", first && "fill-current text-accent")} />
        </IconButton>
      </div>
      <div className="mt-0.5 truncate text-[12px] text-fg-3">
        {p.baby ? "Baby " + kindName(p.kind).toLowerCase() : kindName(p.kind)}
        {p.home && ` from ${p.home}`}
        {cake ? `. Turns ${age} today` : age > 0 && `, ${age} ${age === 1 ? "year" : "years"} old`}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button size="xs" variant="secondary" icon={p.fed === today ? <Check className="size-3.5" /> : <Cookie className="size-3.5" />} onClick={feed}>
          {p.fed === today ? "Fed today" : "Feed"}
        </Button>
        <Button size="xs" variant="secondary" icon={p.played === today ? <Check className="size-3.5" /> : <Volleyball className="size-3.5" />} onClick={play}>
          {p.played === today ? "Played today" : "Play"}
        </Button>
        {cake && (
          <Button size="xs" variant="primary" icon={<Cake className="size-3.5" />} onClick={party}>
            Celebrate
          </Button>
        )}
      </div>
      <div className="mt-2.5 flex items-center gap-2 text-[12px] text-fg-3">
        <label className="flex items-center gap-2">
          Birthday
          <input type="date" value={p.born} max={today} onChange={(e) => e.target.value && e.target.value <= today && careFor(p, { born: e.target.value })} className="rounded-md bg-transparent px-1 py-0.5 text-fg-2 outline-none [color-scheme:dark] focus-visible:ring-1 focus-visible:ring-accent" />
        </label>
        <div className="flex-1" />
        <span>{!shown && full ? `Your page shows ${MOST_PETS}` : "On my page"}</span>
        <Switch label={`Show ${p.name} on your page`} checked={shown} disabled={!shown && full} onChange={(on) => showPet(p, on)} />
      </div>
    </li>
  );
}
