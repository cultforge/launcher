/**
 * Words for a player's live state on a guild server (the agent's live share). Pure, so the
 * role rule is tested: only the staff view (`visibility: "full"`) ever shows coordinates, and
 * only when the server sent them; nothing hidden is worked out here.
 */

/** What the live share's player entry carries (see guildsActivity `LivePlayer`). */
export interface LiveFacts {
  gamemode?: string;
  dimension?: string;
  health?: number;
  food?: number;
  ping?: number;
  session?: Record<string, number>;
  pos?: { x: number; y: number; z: number; yaw?: number; pitch?: number };
}

const SESSION_LABEL: Record<string, string> = {
  playtime_seconds: "Playtime",
  blocks_mined: "Blocks mined",
  blocks_placed: "Blocks placed",
  items_crafted: "Items crafted",
  kills_mobs: "Mobs killed",
  kills_players: "Player kills",
  deaths: "Deaths",
  distance_m: "Distance",
  xp_gained: "XP gained",
};

const words = (s: string) => s.replace(/^minecraft:/, "").replace(/^the_/, "").replace(/_/g, " ");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function sessionValue(key: string, v: number): string {
  if (key === "playtime_seconds") return v >= 3600 ? `${Math.floor(v / 3600)} h ${Math.floor((v % 3600) / 60)} m` : `${Math.max(0, Math.floor(v / 60))} m`;
  if (key === "distance_m") return v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v)} m`;
  return Math.round(v).toLocaleString("en-US");
}

/** This session's numbers, known keys first in a fixed order, anything new after them. */
export function sessionRows(session: Record<string, number> | undefined): [string, string][] {
  if (!session) return [];
  const keys = Object.keys(session);
  const known = Object.keys(SESSION_LABEL).filter((k) => keys.includes(k));
  const rest = keys.filter((k) => !SESSION_LABEL[k]).sort();
  return [...known, ...rest].map((k) => [SESSION_LABEL[k] ?? cap(words(k)), sessionValue(k, session[k])]);
}

/** Minecraft yaw (0 = south, 90 = west) to a compass word. */
export function facing(yaw: number | undefined): string | undefined {
  if (yaw === undefined || !Number.isFinite(yaw)) return undefined;
  const dirs = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
  return dirs[(((Math.round(yaw / 45) % 8) + 8) % 8)];
}

/** The live state as label/value rows. Coordinates only for the staff view. */
export function liveRows(p: LiveFacts, visibility: "public" | "full"): [string, string][] {
  const rows: [string, string][] = [];
  if (p.health !== undefined) rows.push(["Health", `${Math.round(p.health * 10) / 10} / 20`]);
  if (p.food !== undefined) rows.push(["Food", `${Math.round(p.food)} / 20`]);
  if (p.gamemode) rows.push(["Game mode", cap(words(p.gamemode))]);
  if (p.dimension) rows.push(["Dimension", cap(words(p.dimension))]);
  if (p.ping !== undefined) rows.push(["Ping", `${Math.round(p.ping)} ms`]);
  if (visibility === "full" && p.pos) {
    rows.push(["Position", `${Math.round(p.pos.x)}, ${Math.round(p.pos.y)}, ${Math.round(p.pos.z)}`]);
    const f = facing(p.pos.yaw);
    if (f) rows.push(["Facing", f]);
  }
  return rows;
}
