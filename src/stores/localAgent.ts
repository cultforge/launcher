/**
 * The CultAgent on this PC. Rust (`cultagent_local_probe`) reads the panel port
 * from the agent's config.yaml (default 8720) and checks `GET /health` on
 * 127.0.0.1; the webview can't, the panel refuses foreign Origins. The panel
 * itself is framed at `panelUrl()` (loopback only, see the CSP frame-src).
 *
 * Browser preview: fake states, `?agent=stopped|missing|error` (default running).
 */
import { create } from "zustand";
import { call } from "@/backend/tauri";

export type LocalAgentState = "checking" | "running" | "stopped" | "missing" | "error";

interface Probe {
  installed: boolean;
  running: boolean;
  port: number;
  version?: string | null;
  configPath?: string | null;
  error?: string | null;
}

interface LocalAgent {
  state: LocalAgentState;
  port: number;
  version?: string;
  configPath?: string;
  error?: string;
  checkedAt?: number;
  busy: boolean;
}

/** The real CLI (pyproject `cf-agent = cultagent.cli.main:app`, command `run`). */
export const START_COMMAND = "cf-agent run";
export const INSTALL_DOCS = "https://docs.cultforge.com/cultagent/install";

export const useLocalAgent = create<LocalAgent>()(() => ({ state: "checking", port: 8720, busy: false }));

function stateOf(p: Probe): LocalAgentState {
  if (p.running) return "running";
  if (p.error) return "error";
  return p.installed ? "stopped" : "missing";
}

let probing: Promise<void> | null = null;

/** Check the agent now. Concurrent calls share one probe. */
export function probeLocalAgent(): Promise<void> {
  if (probing) return probing;
  useLocalAgent.setState({ busy: true });
  probing = (async () => {
    try {
      const p = await call<Probe>("cultagent_local_probe");
      useLocalAgent.setState({ state: stateOf(p), port: p.port, version: p.version ?? undefined, configPath: p.configPath ?? undefined, error: p.error ?? undefined, checkedAt: Date.now() });
    } catch (e) {
      useLocalAgent.setState({ state: "error", error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() });
    } finally {
      useLocalAgent.setState({ busy: false });
      probing = null;
    }
  })();
  return probing;
}

/** Gen3 is always a dark UI (OLED or dim), so the panel gets `theme=dark`. */
export const panelUrl = (port: number) => `http://127.0.0.1:${port}/panel/dashboard?embed=1&theme=dark`;
export const panelBrowserUrl = (port: number) => `http://127.0.0.1:${port}/panel/dashboard`;
