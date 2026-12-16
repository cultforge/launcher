/**
 * Guild missions (CultAgent mission documents synced to the guild's servers): every member's
 * own progress from `GET /missions/mine`, and for staff the full list, per-player progress and
 * authoring through the RX02 routes. The server enforces who may do what again.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { toMine, toProgressRows, toStaffMission, type MyMissions, type ProgressRow, type StaffMission } from "@/lib/guildMissions";
import { toast } from "./ui";

type Row = Record<string, unknown>;

interface MissionsState {
  /** By guild; null = this API has no missions route yet (older server). */
  mine: Record<string, MyMissions | null>;
  /** Why the first load failed, by guild (cleared by the next success). */
  errors: Record<string, string>;
  /** Staff list (drafts and withdrawn too), by guild. */
  all: Record<string, StaffMission[]>;
  /** Player progress, by mission id. */
  progress: Record<string, ProgressRow[]>;
}

export const useMissions = create<MissionsState>(() => ({ mine: {}, errors: {}, all: {}, progress: {} }));

// An API without the route answers 405 (PUT /missions/{id} matches "mine") or 404.
const missing = (e: unknown) => e instanceof sc.SidecarError && (e.status === 404 || e.status === 405 || /not found in (module|schema)/i.test(e.message));
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function loadMyMissions(guildId: string): Promise<void> {
  if (!native) return;
  try {
    const m = toMine(await sc.send("guilds", "list_my_guild_missions", { guild_id: guildId }));
    useMissions.setState((s) => ({ mine: { ...s.mine, [guildId]: m }, errors: { ...s.errors, [guildId]: "" } }));
  } catch (e) {
    // A failed refresh keeps what's shown; a missing route says so once.
    if (missing(e)) useMissions.setState((s) => ({ mine: { ...s.mine, [guildId]: null } }));
    else useMissions.setState((s) => ({ errors: { ...s.errors, [guildId]: errMsg(e) } }));
  }
}

export async function loadGuildMissions(guildId: string): Promise<void> {
  if (!native) return;
  const raw = await sc.send("guilds", "list_guild_missions", { guild_id: guildId });
  useMissions.setState((s) => ({ all: { ...s.all, [guildId]: sc.listOf(raw).map(toStaffMission) } }));
}

export async function loadMissionProgress(guildId: string, missionId: string): Promise<void> {
  if (!native) return;
  const raw = await sc.send("guilds", "list_guild_mission_progress", { guild_id: guildId, mission_id: missionId });
  useMissions.setState((s) => ({ progress: { ...s.progress, [missionId]: toProgressRows(raw) } }));
}

async function after(guildId: string) {
  await Promise.all([loadGuildMissions(guildId), loadMyMissions(guildId)]).catch(() => undefined);
}

/** Create (no id) or update a mission; returns the saved mission or null after a toast. */
export async function saveMission(guildId: string, id: string | undefined, doc: Row): Promise<StaffMission | null> {
  try {
    const raw = id
      ? await sc.mutate("guilds", "update_guild_mission", { ...doc, guild_id: guildId, mission_id: id }, "PUT")
      : await sc.mutate("guilds", "create_guild_mission", { ...doc, guild_id: guildId });
    toast({ title: id ? "Mission saved" : "Draft created", tone: "ok" });
    await after(guildId);
    return toStaffMission(sc.objOf(raw, ["data"]));
  } catch (e) {
    toast({ title: id ? "Couldn't save the mission" : "Couldn't create the mission", body: errMsg(e), tone: "bad" });
    return null;
  }
}

export async function setMissionPublished(guildId: string, id: string, publish: boolean): Promise<boolean> {
  try {
    await sc.mutate("guilds", publish ? "publish_guild_mission" : "withdraw_guild_mission", { guild_id: guildId, mission_id: id });
    toast({ title: publish ? "Mission published" : "Mission withdrawn", body: publish ? "Guild servers pick it up within about 15 minutes." : undefined, tone: "ok" });
    await after(guildId);
    return true;
  } catch (e) {
    toast({ title: publish ? "Couldn't publish the mission" : "Couldn't withdraw the mission", body: errMsg(e), tone: "bad" });
    return false;
  }
}

let linkedFor = "";

/**
 * Link every guild membership to the Minecraft identity this launcher plays as (offline mode,
 * the account's username), so synced stats and mission progress attach. The API derives the
 * UUID itself; staff-set links stay. Once per signed-in account per run unless `force`.
 */
export async function linkMinecraftIdentity(userId: string, force = false): Promise<boolean> {
  if (!native || !userId || (linkedFor === userId && !force)) return false;
  linkedFor = userId;
  try {
    await sc.mutate("api", "link_my_minecraft_identity");
    return true;
  } catch (e) {
    console.warn("minecraft identity link", errMsg(e));
    return false;
  }
}
