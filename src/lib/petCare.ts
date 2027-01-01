/** Names, birthdays and bonds of the player's tame animals. No imports, so scripts/petCare.test.mjs can run it. */

/** An animal as `read_pets` (src-tauri/src/pets.rs) and CultAgent find it in a world. */
export interface FoundPet {
  id: string;
  kind: string;
  look: string;
  mark: string;
  collar: number;
  baby: boolean;
  /** Its name tag, or "". */
  name: string;
  /** The world or server it lives in. */
  home: string;
}
export interface Care {
  /** YYYY-MM-DD. Until the player picks a birthday, the day CultForge first saw it: the game doesn't save one. */
  born: string;
  /** Given once to an animal without a name tag. */
  nick: string;
  /** Treats and games, at most one of each a day. */
  bond: number;
  fed: string;
  played: string;
}
/** What the page on the account keeps (`Pet` in the API's store.py). */
export type PagePet = FoundPet & Omit<Care, "nick">;

export const MOST_PETS = 6;
const NAMES = "Biscuit Maple Pixel Ziggy Clover Waffles Juniper Nugget Pepper Mochi Cosmo Hazel Pickle Ember Noodle Willow Sprout Pretzel Luna Tofu Rocket Olive Bramble Socks Marble Poppy Toast Fern Domino Acorn Cricket Truffle Peanut Storm Ginger Widget Basil Comet Dumpling Rusty Sage Button Cobble Mango Nova Thistle Fudge Pebble Scout Honey Radish Copper Muffin Birch Figment Turnip Echo Sunny Flint Cocoa".split(" ");

export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A name for an animal without a tag: from its id, and not one the family already has. */
export function autoName(id: string, taken: Set<string>): string {
  const at = parseInt(id.slice(0, 8), 16) || 0;
  for (let i = 0; i < NAMES.length; i++) {
    const name = NAMES[(at + i) % NAMES.length];
    if (!taken.has(name)) return name;
  }
  return NAMES[at % NAMES.length];
}

/** 29 February is celebrated on the 28th in other years. */
export function isBirthday(born: string, today: string): boolean {
  const leap = new Date(Number(today.slice(0, 4)), 1, 29).getDate() === 29;
  return !!born && born < today && (born.slice(5) === today.slice(5) || (born.slice(5) === "02-29" && !leap && today.slice(5) === "02-28"));
}
export function ageOn(born: string, today: string): number {
  return born ? Math.max(0, Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (born.slice(5) > today.slice(5) && !isBirthday(born, today) ? 1 : 0)) : 0;
}
/** 0 to 5; the same steps as `family` in the page's main.py. */
export const heartsOf = (bond: number) => [1, 5, 15, 40, 100].filter((n) => bond >= n).length;

/** Everything found, plus what only the account remembers, each with its care and a name. New animals get both here. */
export function adopt(found: FoundPet[], onPage: PagePet[], care: Record<string, Care>, today: string): { pets: PagePet[]; care: Record<string, Care> } {
  const all = new Map<string, FoundPet>(onPage.map((p) => [p.id, p]));
  for (const p of found) all.set(p.id, p);
  const next = { ...care };
  const taken = new Set([...found.map((p) => p.name), ...onPage.map((p) => p.name), ...Object.values(care).map((c) => c.nick)].filter(Boolean));
  const pets = [...all.values()].map((p) => {
    const saved = onPage.find((x) => x.id === p.id);
    const c: Care = next[p.id] ?? { born: saved?.born || today, nick: saved && !found.some((f) => f.id === p.id && f.name) ? saved.name : "", bond: saved?.bond ?? 0, fed: saved?.fed ?? "", played: saved?.played ?? "" };
    if (!p.name && !c.nick) taken.add((c.nick = autoName(p.id, taken)));
    next[p.id] = c;
    const { nick, ...rest } = c;
    return { id: p.id, kind: p.kind, look: p.look, mark: p.mark, collar: p.collar, baby: p.baby, home: p.home, ...rest, name: p.name || nick };
  });
  return { pets, care: next };
}
