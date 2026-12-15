/**
 * Where players connect to a guild or personal server. A server hosted by
 * CultAgent gets its address from the agent (its playit tunnel, through the
 * API's `effective_address` / `address_source=tunnel`); the address typed in
 * the launcher is only the fallback for when that tunnel is down.
 */
import { num, text, type Row } from "./apiRows.ts";

/**
 * Sent as `server_address` for a server CultAgent will host: the API needs one on
 * create, and the `.invalid` top-level domain (RFC 2606) never resolves.
 */
export const AGENT_PLACEHOLDER = "cultagent.invalid";

export const isPlaceholder = (address: string) => address.trim().toLowerCase().split(":")[0] === AGENT_PLACEHOLDER;

const withPort = (host: string, port: number) => (host.includes(":") || port === 25565 ? host : `${host}:${port}`);

/** The address to join (`""` when there is none yet) and whether it is the agent's tunnel. */
export function joinAddressOf(o: Row): { address: string; tunnel: boolean } {
  const eff = text(o, "effective_address", "tunnel_address");
  if (eff && text(o, "address_source").toLowerCase() !== "configured" && !isPlaceholder(eff)) return { address: withPort(eff, num(o.effective_port ?? o.tunnel_port) ?? 25565), tunnel: true };
  const cfg = text(o, "configured_address", "server_address", "address");
  return { address: !cfg || isPlaceholder(cfg) ? "" : withPort(cfg, num(o.configured_port ?? o.port) ?? 25565), tunnel: false };
}

/** The typed address as the editor shows it: the placeholder reads as "none". */
export const fallbackOf = (address: string) => (isPlaceholder(address) ? "" : address);

/**
 * Players to show for a server with a fresh live share. CultAgent up to 0.2.5
 * reports 0 for most bound servers, so a ping that sees more players wins.
 */
export const shownPlayers = (liveCount: number, pingPlayers?: number) => Math.max(liveCount, pingPlayers ?? 0);
