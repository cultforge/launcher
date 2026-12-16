/**
 * CultAgent self-update state on a node card. Agents 0.2.8+ send it with their
 * heartbeat; the API returns it as the node's `update` (null when unknown).
 */
import { asRow, strings, text } from "./apiRows.ts";

export interface AgentUpdate {
  state: string;
  available?: string;
  waitingFor: string[];
  error?: string;
}

export function toAgentUpdate(v: unknown): AgentUpdate | undefined {
  const o = asRow(v);
  const state = text(o, "state").toLowerCase();
  if (!state) return undefined;
  return { state, available: text(o, "available_version") || undefined, waitingFor: strings(o.waiting_for), error: text(o, "last_error") || undefined };
}

const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

/** One line for the node card, or nothing when there's nothing to say (idle, up to date, off). */
export function updateLine(u: AgentUpdate | undefined): { text: string; tone: "warn" | "bad" | "muted" } | undefined {
  if (!u) return undefined;
  const to = u.available ? `Updating to ${u.available}` : "Updating";
  switch (u.state) {
    case "pending":
      return { text: u.waitingFor.length ? `${to} when ${listed(u.waitingFor)} ${u.waitingFor.length > 1 ? "stop" : "stops"}` : `${to} when its servers stop`, tone: "warn" };
    case "failed":
      return { text: `Update failed: ${u.error ?? "unknown error"}`, tone: "bad" };
    case "downloading":
    case "applying":
    case "restarting":
      return { text: `${to}…`, tone: "muted" };
    default:
      return undefined;
  }
}
