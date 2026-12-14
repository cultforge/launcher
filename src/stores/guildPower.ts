/**
 * Start for guild servers that a CultAgent hosts. Every guild member gets it unless the
 * guild turned it off (the `agent.server.start` permission, on @everyone by default).
 * The server decides: this only shows what it says and asks it to start.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { Server } from "@/data/types";
import { toast } from "./ui";

/** What the server says about starting it, for this user. */
export interface GuildPower {
  state: "running" | "starting" | "stopped" | "unknown" | "no_host";
  canStart: boolean;
  /** Owner-level access (stop, console, EULA) — those controls live in the agent panel. */
  canControl: boolean;
  /** disabled | node_offline | starting | running | eula_required | no_host */
  reason: string;
  message: string;
}

interface PowerState {
  power: Record<string, GuildPower>;
  busy: Record<string, boolean>;
}

export const useGuildPower = create<PowerState>(() => ({ power: {}, busy: {} }));

const rawId = (server: Server) => server.id.replace(/^guild:/, "");

const toPower = (raw: unknown): GuildPower => {
  const d = sc.objOf(raw, ["data"]);
  const state = sc.str(d, "state") as GuildPower["state"];
  return {
    state: ["running", "starting", "stopped", "no_host"].includes(state) ? state : "unknown",
    canStart: d.can_start === true,
    canControl: d.can_control === true,
    reason: sc.str(d, "reason"),
    message: sc.str(d, "message"),
  };
};

const put = (id: string, p: GuildPower) => useGuildPower.setState((s) => ({ power: { ...s.power, [id]: p } }));
const setBusy = (id: string, on: boolean) => useGuildPower.setState((s) => ({ busy: { ...s.busy, [id]: on } }));

/** Ask the server whether this user can start it now. Quietly does nothing on older servers. */
export async function loadPower(server: Server): Promise<GuildPower | null> {
  if (!native || server.scope !== "guild" || !server.guildId) return null;
  try {
    const p = toPower(await sc.send("api", "guild_server_start_state_for_members", { guild_id: server.guildId, server_id: rawId(server) }));
    put(server.id, p);
    return p;
  } catch {
    return null;
  }
}

/** The server's reason when it refuses ({detail: {code, message}}), else the error text. */
function refusal(e: unknown): { code: string; message: string } {
  const body = (e instanceof sc.SidecarError ? e.body : null) as Record<string, unknown> | null;
  const detail = body && typeof body.detail === "object" && body.detail ? (body.detail as Record<string, unknown>) : body;
  const message = detail ? sc.str(detail, "message") : "";
  return { code: detail ? sc.str(detail, "code") : "", message: message || (e instanceof Error ? e.message : String(e)) };
}

/** Start the guild server, then follow it until it's up (or the server says why not). */
export async function startGuildServer(server: Server): Promise<void> {
  if (useGuildPower.getState().busy[server.id]) return;
  setBusy(server.id, true);
  try {
    put(server.id, toPower(await sc.mutate("api", "start_guild_server_as_member", { guild_id: server.guildId, server_id: rawId(server) })));
    toast({ title: `Starting ${server.name}`, body: "The host PC is bringing it up. It's usually ready in a minute.", tone: "ok" });
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => window.setTimeout(r, 5000));
      const p = await loadPower(server);
      if (!p || p.state !== "starting") break;
    }
  } catch (e) {
    const r = refusal(e);
    toast({ title: `Couldn't start ${server.name}`, body: r.message, tone: r.code === "starting" || r.code === "running" ? "default" : "warn" });
    void loadPower(server);
  } finally {
    setBusy(server.id, false);
  }
}
