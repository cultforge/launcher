/**
 * The player's tame animals: read from the worlds on this PC and from the guild
 * servers CultAgent hosts. Nothing is made up here except a name for those
 * without a name tag. What the player shows is `pets` of the public page.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as sc from "@/backend/sidecar";
import { call, native } from "@/backend/tauri";
import { gameName } from "@/lib/gameName";
import { adopt, ageOn, dayOf, isBirthday, MOST_PETS, type Care, type FoundPet, type PagePet } from "@/lib/petCare";
import { onSession } from "./account";
import { go } from "./nav";
import { useProfile } from "./profile";
import { useSession } from "./session";
import { useSocial } from "./social";
import { toast } from "./ui";

interface PetsState {
  /** null until the worlds are read. */
  found: FoundPet[] | null;
  care: Record<string, Care>;
  /** They run over the launcher. */
  run: boolean;
  /** The Family tab is open, so they are on its lawn. */
  home: boolean;
  /** The day birthdays were last announced. */
  wished: string;
}

export const usePets = create<PetsState>()(
  persist((): PetsState => ({ found: null, care: {}, run: true, home: false, wished: "" }), { name: "cultforge.gen3.pets", partialize: ({ care, run, wished }) => ({ care, run, wished }) as PetsState }),
);

const shown = () => useProfile.getState().page.pets ?? [];

/** The whole family, those on the page first and in its order. */
export function familyOf(found: FoundPet[] | null, care: Record<string, Care>, page: PagePet[]): PagePet[] {
  const { pets } = adopt(found ?? [], page, care, dayOf());
  const at = new Map(page.map((p, i) => [p.id, i]));
  return pets.sort((a, b) => (at.get(a.id) ?? 99) - (at.get(b.id) ?? 99));
}

export function useFamily(): PagePet[] {
  const { found, care } = usePets();
  const page = useProfile((s) => s.page.pets);
  return familyOf(found, care, page ?? []);
}

function save(pets: PagePet[]): void {
  const { page, setPage } = useProfile.getState(), was = shown();
  if (JSON.stringify(pets) === JSON.stringify(was)) return;
  // someone who arranged their sections before there was a family gets it with their first pet
  const add = !was.length && pets.length && page.sections && !page.sections.includes("pets");
  setPage({ pets, ...(add && { sections: [...page.sections!, "pets"] }) });
}

export async function findPets(): Promise<void> {
  if (!native) return;
  const me = useSocial.getState().me;
  const [local, servers] = await Promise.all([
    call<FoundPet[]>("read_pets", { player: gameName(me.handle, me.name) }).catch(() => [] as FoundPet[]),
    me.id ? sc.send("api", "synced_player_stats_and_unlocks", { identifier: me.id }).then((raw) => sc.listOf(sc.objOf(raw, ["data"]).servers ?? [], []), () => []) : [],
  ]);
  const remote = servers.flatMap((s) => (Array.isArray(s.pets) ? (s.pets as FoundPet[]) : []).map((p) => ({ ...p, home: (sc.str(s, "server_name") || "Guild server").slice(0, 40) })));
  const found = [...new Map([...remote, ...local].map((p) => [p.id, p])).values()];
  const { pets, care } = adopt(found, shown(), usePets.getState().care, dayOf());
  usePets.setState({ found, care });
  // a new name tag or collar shows on the page too
  save(shown().map((p) => pets.find((x) => x.id === p.id) ?? p));
  wish(pets);
}

function wish(pets: PagePet[]): void {
  const today = dayOf(), party = pets.filter((p) => isBirthday(p.born, today));
  if (!party.length || usePets.getState().wished === today) return;
  usePets.setState({ wished: today });
  const [p] = party;
  toast({
    title: party.length > 1 ? `${party.map((x) => x.name).join(" and ")} have their birthday today` : `${p.name} turns ${ageOn(p.born, today)} today`,
    body: "There is cake in the Family tab.",
    tone: "ok",
    action: { label: "Celebrate", run: () => go({ to: "space", tab: "family" }) },
    ttl: 12_000,
  });
}

/** Show an animal on the page, or take it off. */
export function showPet(pet: PagePet, on: boolean): void {
  const rest = shown().filter((p) => p.id !== pet.id);
  save(on ? [...rest, pet].slice(0, MOST_PETS) : rest);
}
/** The first one stands beside the player. */
export const favourite = (pet: PagePet) => save([pet, ...shown().filter((p) => p.id !== pet.id)].slice(0, MOST_PETS));

export function careFor(pet: PagePet, change: "fed" | "played" | { born: string }): void {
  const today = dayOf(), c = usePets.getState().care[pet.id];
  if (!c) return;
  const next = typeof change === "object" ? { ...c, ...change } : c[change] === today ? c : { ...c, [change]: today, bond: c.bond + 1 };
  if (next === c) return;
  usePets.setState((s) => ({ care: { ...s.care, [pet.id]: next } }));
  const { nick: _, ...rest } = next;
  save(shown().map((p) => (p.id === pet.id ? { ...p, ...rest } : p)));
}

let skins: Promise<Record<string, string>> | undefined;
/** The game's own pictures of them, from the Minecraft on this PC. */
export const petSkins = () => (skins ??= call<Record<string, string>>("pet_skins").catch(() => ({})).then((all) => (Object.keys(all).length || (skins = undefined), all)));

export function startPets(): void {
  if (!native) return;
  onSession({ signedIn: () => window.setTimeout(() => void findPets(), 4000), signedOut: () => usePets.setState({ found: null }) });
  // the game has saved the world by the time it's closed
  useSession.subscribe((s, was) => void (s.phase === "idle" && was.phase !== "idle" && window.setTimeout(() => void findPets(), 3000)));
}
