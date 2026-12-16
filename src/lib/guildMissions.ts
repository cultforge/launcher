/**
 * Guild missions without the helper: parse the API's records, say where a player stands on a
 * mission, and turn the agent mission document (cultagent docs/automation/missions.md) into
 * the authoring form and back. Documents the form can't hold exactly stay JSON-only.
 */

type Row = Record<string, unknown>;

const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.map(obj) : []);
const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const time = (v: unknown) => (typeof v === "string" && v ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}Z`) || 0 : 0);

export interface MissionProgress {
  current: number;
  target: number;
  state: string;
  rewardStatus?: string;
  completedAt?: number;
  reportedAt?: number;
  serverId: string;
  serverName?: string;
  /** How many of the guild's servers reported this player. */
  servers: number;
}

export interface MyMission {
  id: string;
  title: string;
  description: string;
  objectives: Row[];
  rewards: Row[];
  window: Row;
  target: number;
  revision: number;
  publishedAt: number;
  progress: MissionProgress | null;
}

export interface MyMissions {
  /** The member linked a Minecraft account in this guild (progress is matched by its UUID). */
  linked: boolean;
  missions: MyMission[];
}

export type MissionStatus = "draft" | "published" | "withdrawn";

export interface StaffMission {
  id: string;
  status: MissionStatus;
  revision: number;
  /** Editable part of the document (what create/update accept). */
  doc: Row;
  updatedAt: number;
  publishedAt: number;
}

export interface ProgressRow {
  key: string;
  player: string;
  uuid: string;
  serverId: string;
  current: number;
  target: number;
  state: string;
  rewardStatus?: string;
  reportedAt: number;
}

const toProgress = (p: Row): MissionProgress => ({
  current: n(p.current),
  target: n(p.target),
  state: s(p.state),
  rewardStatus: s(p.reward_status) || undefined,
  completedAt: time(p.completed_at) || undefined,
  reportedAt: time(p.reported_at) || time(p.updated_at) || undefined,
  serverId: s(p.guild_server_id),
  serverName: s(p.server_name) || undefined,
  servers: n(p.servers) || 1,
});

/** `GET /missions/mine` → missions with the member's own progress. */
export function toMine(raw: unknown): MyMissions {
  const d = obj(obj(raw).data ?? raw);
  return {
    linked: d.linked === true,
    missions: rows(d.missions).map((m) => ({
      id: s(m.id),
      title: s(m.title) || "Untitled mission",
      description: s(m.description),
      objectives: rows(m.objectives),
      rewards: rows(m.rewards),
      window: obj(m.window),
      target: n(m.target),
      revision: n(m.revision) || 1,
      publishedAt: time(m.published_at),
      progress: m.progress ? toProgress(obj(m.progress)) : null,
    })),
  };
}

const EDITABLE = ["title", "description", "assignment", "window", "objectives", "rewards", "guild_server_ids", "meta"];

/** Only the keys create/update accept (the API forbids the server-added ones). */
export const editableDoc = (doc: Row): Row => Object.fromEntries(EDITABLE.filter((k) => doc[k] !== undefined).map((k) => [k, doc[k]]));

export const toStaffMission = (r: Row): StaffMission => ({
  id: s(r.id),
  status: (["draft", "published", "withdrawn"].includes(s(r.status)) ? s(r.status) : "draft") as MissionStatus,
  revision: n(r.revision) || 1,
  doc: editableDoc(obj(r.document)),
  updatedAt: time(r.updated_at) || time(r.created_at),
  publishedAt: time(r.published_at),
});

/** Player rows of `GET /missions/{id}/progress` (status rows are the agent's, not a player's). */
export const toProgressRows = (raw: unknown): ProgressRow[] =>
  rows(Array.isArray(raw) ? raw : obj(raw).data)
    .filter((r) => s(r.kind) === "progress")
    .map((r) => {
      const d = obj(r.data);
      return {
        key: `${s(r.guild_server_id)}|${s(r.player_uuid)}`,
        player: s(r.player_name) || s(r.player_uuid),
        uuid: s(r.player_uuid),
        serverId: s(r.guild_server_id),
        current: n(d.current),
        target: n(d.target),
        state: s(r.state),
        rewardStatus: s(r.reward_status) || undefined,
        reportedAt: time(r.reported_at) || time(r.updated_at),
      };
    });

export type Tone = "neutral" | "accent" | "ok" | "warn" | "bad" | "info";

/** Where a player stands: label, tone and bar fill (0..1). */
export function phaseOf(p: { current: number; target: number; state: string; rewardStatus?: string } | null, target = 0, hasRewards = true): { label: string; tone: Tone; ratio: number } {
  if (!p) return { label: "Not started", tone: "neutral", ratio: 0 };
  const goal = p.target || target;
  const ratio = p.state === "completed" ? 1 : goal ? Math.min(1, p.current / goal) : 0;
  if (p.state === "completed") {
    if (!hasRewards) return { label: "Completed", tone: "ok", ratio };
    if (p.rewardStatus === "delivered") return { label: "Rewarded", tone: "ok", ratio };
    if (p.rewardStatus === "failed") return { label: "Reward failed", tone: "bad", ratio };
    return { label: p.rewardStatus ? "Reward pending" : "Completed", tone: p.rewardStatus ? "warn" : "ok", ratio };
  }
  if (p.state === "active") return { label: "Active", tone: "accent", ratio };
  if (p.state === "offered") return { label: "Offered", tone: "info", ratio };
  return { label: p.state ? p.state[0].toUpperCase() + p.state.slice(1).replace(/_/g, " ") : "Unknown", tone: "neutral", ratio };
}

/* ------------------------------------------------------------------ authoring */

export const COUNTED = ["item_collected", "block_broken", "entity_killed", "item_crafted", "item_smelted"] as const;
export const EVENTS = [...COUNTED, "level_changed", "dimension_changed", "advancement_earned"] as const;
export type MissionEvent = (typeof EVENTS)[number];
export const EVENT_LABEL: Record<MissionEvent, string> = {
  item_collected: "Collect items",
  block_broken: "Break blocks",
  entity_killed: "Kill mobs",
  item_crafted: "Craft items",
  item_smelted: "Smelt items",
  level_changed: "Reach XP level",
  dimension_changed: "Enter dimension",
  advancement_earned: "Earn advancement",
};
/** The `match` key each counted event filters on. */
const MATCH_KEY: Record<string, string> = { item_collected: "item", item_crafted: "item", item_smelted: "item", block_broken: "block", entity_killed: "entity", advancement_earned: "advancement" };

export interface ObjectiveForm {
  event: MissionEvent;
  /** Item / block / entity / advancement / dimension id, or the level for level_changed. */
  value: string;
  count: number;
}
export type RewardKind = "give_items" | "add_xp" | "message";
export interface RewardForm {
  kind: RewardKind;
  /** Item id, or message text. */
  value: string;
  /** Item count or XP levels. */
  count: number;
}
export interface MissionForm {
  title: string;
  description: string;
  mode: "auto" | "offer" | "opt_in" | "players";
  players: string;
  duration: string;
  /** ISO time or "". */
  endsAt: string;
  servers: string[];
  objectives: ObjectiveForm[];
  rewards: RewardForm[];
}

export const blankForm = (): MissionForm => ({
  title: "",
  description: "",
  mode: "auto",
  players: "",
  duration: "7d",
  endsAt: "",
  servers: [],
  objectives: [{ event: "block_broken", value: "minecraft:oak_log", count: 64 }],
  rewards: [],
});

function objective(o: Row): ObjectiveForm | null {
  const event = s(o.event) as MissionEvent;
  if (!EVENTS.includes(event)) return null;
  if (event === "level_changed") return { event, value: String(n(o.level_gte)), count: 1 };
  if (event === "dimension_changed") return { event, value: s(o.to), count: 1 };
  return { event, value: s(obj(o.match)[MATCH_KEY[event]]), count: n(o.count) || 1 };
}

function reward(r: Row): RewardForm | null {
  const items = rows(obj(r.give_items).items);
  if (r.give_items) return items.length === 1 ? { kind: "give_items", value: s(items[0].item), count: n(items[0].count) || 1 } : null;
  if (r.add_xp) return { kind: "add_xp", value: "", count: n(obj(r.add_xp).levels) };
  if (r.message) return { kind: "message", value: s(obj(r.message).text), count: 0 };
  return null;
}

export function formToDoc(f: MissionForm): Row {
  const assignment: Row = { mode: f.mode };
  if (f.mode === "players") assignment.players = f.players.split(/[\s,]+/).filter(Boolean);
  const window: Row = {};
  if (f.duration.trim()) window.duration = f.duration.trim();
  if (f.endsAt) window.ends_at = f.endsAt;
  return {
    title: f.title.trim(),
    description: f.description.trim(),
    assignment,
    window,
    objectives: f.objectives.map((o): Row => {
      if (o.event === "level_changed") return { event: o.event, level_gte: Math.max(0, Math.floor(Number(o.value) || 0)) };
      if (o.event === "dimension_changed") return { event: o.event, to: o.value.trim() };
      if (o.event === "advancement_earned") return { event: o.event, match: { advancement: o.value.trim() } };
      return { event: o.event, match: { [MATCH_KEY[o.event]]: o.value.trim() }, count: Math.max(1, Math.floor(o.count)) };
    }),
    rewards: f.rewards.map((r): Row =>
      r.kind === "give_items"
        ? { give_items: { items: [{ item: r.value.trim(), count: Math.max(1, Math.floor(r.count)) }] } }
        : r.kind === "add_xp"
          ? { add_xp: { levels: Math.max(1, Math.floor(r.count)) } }
          : { message: { to: "player", text: r.value } },
    ),
    guild_server_ids: f.servers,
  };
}

/** Sorted-key JSON, to compare documents regardless of key order. */
export const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v)
          .sort()
          .filter((k) => (v as Row)[k] !== undefined)
          .map((k) => `${JSON.stringify(k)}:${canon((v as Row)[k])}`)
          .join(",")}}`
      : JSON.stringify(v);

/** The form for a stored document, or null when the form would lose something (edit as JSON). */
export function docToForm(doc: Row): MissionForm | null {
  const a = obj(doc.assignment);
  const w = obj(doc.window);
  const objectives = rows(doc.objectives).map(objective);
  const rewards = rows(doc.rewards).map(reward);
  if (objectives.includes(null) || rewards.includes(null)) return null;
  const f: MissionForm = {
    title: s(doc.title),
    description: s(doc.description),
    mode: (["auto", "offer", "opt_in", "players"].includes(s(a.mode)) ? s(a.mode) : "auto") as MissionForm["mode"],
    players: (Array.isArray(a.players) ? a.players.map(String) : []).join("\n"),
    duration: s(w.duration),
    endsAt: s(w.ends_at),
    servers: Array.isArray(doc.guild_server_ids) ? doc.guild_server_ids.map(String) : [],
    objectives: objectives as ObjectiveForm[],
    rewards: rewards as RewardForm[],
  };
  const { meta, ...rest } = editableDoc(doc);
  const same = canon({ description: "", guild_server_ids: [], rewards: [], ...rest }) === canon(formToDoc(f));
  return same && (!meta || !Object.keys(obj(meta)).length) ? f : null;
}

/** What the form must have before saving (the API and agent check the rest). */
export function formProblems(f: MissionForm): string[] {
  const out: string[] = [];
  if (!f.title.trim()) out.push("Give the mission a title.");
  if (f.title.length > 96) out.push("The title is longer than 96 characters.");
  if (f.description.length > 512) out.push("The description is longer than 512 characters.");
  if (!f.duration.trim() && !f.endsAt) out.push("Set a duration or an end time.");
  if (f.duration.trim() && !/^\d+[smhd]$/.test(f.duration.trim())) out.push("Write the duration like 30m, 12h or 7d.");
  if (f.mode === "players" && !f.players.trim()) out.push("List at least one player UUID.");
  if (!f.objectives.length || f.objectives.length > 8) out.push("A mission needs 1 to 8 objectives.");
  if (f.objectives.some((o) => !o.value.trim())) out.push("Every objective needs a target id or value.");
  if (f.rewards.length > 8) out.push("At most 8 rewards.");
  if (f.rewards.some((r) => r.kind !== "add_xp" && !r.value.trim())) out.push("Every item reward needs an item id and every message some text.");
  return out;
}

/** One line per objective, for players. */
export function objectiveLine(o: Row): string {
  const f = objective(o);
  if (!f) return s(o.event).replace(/_/g, " ") || "Objective";
  const id = f.value.replace(/^minecraft:/, "").replace(/_/g, " ");
  if (f.event === "level_changed") return `Reach XP level ${f.value}`;
  if (f.event === "dimension_changed") return `Enter ${id}`;
  if (f.event === "advancement_earned") return `Earn the advancement ${id.replace(/^.*\//, "")}`;
  return `${EVENT_LABEL[f.event].split(" ")[0]} ${f.count} ${id}`;
}

export function rewardLine(r: Row): string {
  const items = rows(obj(r.give_items).items);
  if (items.length)
    return items
      .map(
        (i) =>
          `${n(i.count) || 1}× ${s(i.item)
            .replace(/^minecraft:/, "")
            .replace(/_/g, " ")}`,
      )
      .join(", ");
  if (r.add_xp) return `${n(obj(r.add_xp).levels) || n(obj(r.add_xp).points)} XP ${obj(r.add_xp).levels ? "levels" : "points"}`;
  if (r.message) return "A message";
  return Object.keys(r)[0]?.replace(/_/g, " ") ?? "Reward";
}
