/**
 * A paired node's own controller panel, from any PC, through the CultForge relay
 * (POST /v1/agents/{id}/relay, spec 2026-12-14). Rust (`cultagent_relay.rs`) serves the
 * `cfagent` scheme: every request the framed panel makes becomes one relay call.
 * `openRemote` pins the node the scheme serves and asks `GET /v1/remote/policy` for the
 * viewer's level, or the reason the panel can't open (remote control off, offline, old agent…).
 *
 * Browser preview: no Tauri, so the page only shows a "desktop only" note.
 */
import { call, native } from "@/backend/tauri";
import { isMac, isLinux } from "@/lib/platform";

export interface RemoteOpen {
  ok: boolean;
  status: number;
  /** Relay or launcher code: remote_off, offline, old_agent, helper… */
  error?: string | null;
  title?: string | null;
  message?: string | null;
  /** viewer · operator · owner */
  level?: string | null;
}

/** Pin `agentId` for the cfagent scheme and check it. `fresh` (Reload) drops its cached panel files. */
export async function openRemote(agentId: string, fresh = false): Promise<RemoteOpen> {
  if (!native) return { ok: false, status: 0, error: "desktop_only" };
  try {
    return await call<RemoteOpen>("cultagent_relay_open", { agentId, fresh });
  } catch (e) {
    return { ok: false, status: 0, error: "launcher", title: "The controller can't open", message: e instanceof Error ? e.message : String(e) };
  }
}

/** Windows (WebView2) serves custom schemes as http://<scheme>.localhost. */
const ORIGIN = isMac || isLinux ? "cfagent://localhost" : "http://cfagent.localhost";

/** `cf_agent` is checked against the pinned node and never reaches the agent. */
export const remotePanelUrl = (agentId: string) => `${ORIGIN}/panel/dashboard?embed=1&remote=1&theme=dark&cf_agent=${encodeURIComponent(agentId)}`;

export const LEVEL_LABEL: Record<string, string> = { viewer: "Viewer", operator: "Operator", owner: "Owner" };
