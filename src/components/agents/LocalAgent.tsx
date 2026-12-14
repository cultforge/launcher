/**
 * This PC's CultAgent: the "This PC" card on Servers → Nodes, and the
 * controller page (#/servers/agent) that frames the agent's own panel
 * full-size. Remote nodes can't be framed (the panel is loopback-only); they
 * use the cloud controls in NodesPanel.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, BookOpen, Copy, ExternalLink, Monitor, RefreshCw, RotateCw, SquareTerminal } from "lucide-react";
import { openExternal } from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Dot } from "@/components/ui/kit";
import { copy } from "@/lib/actions";
import { INSTALL_DOCS, panelBrowserUrl, panelUrl, probeLocalAgent, START_COMMAND, useLocalAgent, type LocalAgentState } from "@/stores/localAgent";
import { go, useNav } from "@/stores/nav";

function openLink(url: string) {
  if (native) void openExternal(url).catch(() => window.open(url, "_blank", "noopener"));
  else window.open(url, "_blank", "noopener");
}

const TONE: Record<LocalAgentState, "ok" | "neutral" | "warn" | "bad" | "info"> = { checking: "info", running: "ok", stopped: "neutral", missing: "neutral", error: "bad" };
const LABEL: Record<LocalAgentState, string> = { checking: "Checking", running: "Running", stopped: "Not running", missing: "Not installed", error: "Problem" };

function StatusChip() {
  const state = useLocalAgent((s) => s.state);
  return (
    <Chip tone={TONE[state]} icon={state === "checking" ? <Spinner className="size-3" /> : <Dot tone={TONE[state]} />}>
      {LABEL[state]}
    </Chip>
  );
}

function StartHint() {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-black px-3 py-2">
      <SquareTerminal className="size-3.5 shrink-0 text-fg-4" />
      <code className="flex-1 font-mono text-[12.5px] text-fg">{START_COMMAND}</code>
      <IconButton label="Copy command" size="sm" onClick={() => copy(START_COMMAND, "Command copied")}>
        <Copy className="size-3.5" />
      </IconButton>
    </div>
  );
}

/** What to do when the panel can't be shown: start it, install it, or fix the port. */
function NotRunning({ compact }: { compact?: boolean }) {
  const state = useLocalAgent((s) => s.state);
  const port = useLocalAgent((s) => s.port);
  const error = useLocalAgent((s) => s.error);
  const configPath = useLocalAgent((s) => s.configPath);
  const busy = useLocalAgent((s) => s.busy);
  const again = (
    <Button size="sm" variant="ghost" loading={busy} icon={<RefreshCw className="size-3.5" />} onClick={() => void probeLocalAgent()}>
      Check again
    </Button>
  );
  let body: ReactNode;
  if (state === "missing")
    body = (
      <>
        <p>CultAgent isn't installed on this PC. Install it to host servers here and control them from the launcher.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" icon={<BookOpen className="size-3.5" />} onClick={() => openLink(INSTALL_DOCS)}>
            Install guide
          </Button>
          {again}
        </div>
      </>
    );
  else if (state === "error")
    body = (
      <>
        <p className="text-bad">{error ?? "Couldn't check CultAgent."}</p>
        <p>Set another <code className="font-mono text-fg-2">local.bind_port</code> in {configPath ? <code className="font-mono text-fg-2">{configPath}</code> : "the agent's config.yaml"}, then restart the agent.</p>
        <div>{again}</div>
      </>
    );
  else
    body = (
      <>
        <p>
          CultAgent is installed but its panel isn't answering on port {port}. Start it in a terminal{compact ? "" : " (or start the background service you set up with cf-agent service)"}:
        </p>
        <StartHint />
        <div>{again}</div>
      </>
    );
  return <div className="space-y-3 text-[12.5px] text-fg-3">{body}</div>;
}

/** Servers → Nodes: this PC's agent, with "Open controller" when it runs. */
export function ThisPcCard() {
  const state = useLocalAgent((s) => s.state);
  const version = useLocalAgent((s) => s.version);
  const port = useLocalAgent((s) => s.port);

  useEffect(() => {
    void probeLocalAgent();
  }, []);

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-ink-2 text-fg-3">
          <Monitor className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] font-semibold text-fg">This PC</span>
            <StatusChip />
          </div>
          {state === "running" || state === "checking" ? (
            <div className="mt-0.5 text-[12px] text-fg-3">
              {state === "running"
                ? `CultAgent${version ? ` ${version}` : ""} · controller on port ${port}. Everything the agent can do, right here: servers, files, backups, tunnels, automation.`
                : "Looking for CultAgent on this PC…"}
            </div>
          ) : (
            <div className="mt-1.5 max-w-[560px]">
              <NotRunning compact />
            </div>
          )}
        </div>
        {state === "running" && (
          <Button variant="primary" icon={<Monitor className="size-4" />} onClick={() => go({ to: "servers", tab: "agent" })}>
            Open controller
          </Button>
        )}
      </div>
    </Card>
  );
}

/** #/servers/agent: the agent's own panel, framed full-size under a launcher strip. */
export function AgentController() {
  const state = useLocalAgent((s) => s.state);
  const version = useLocalAgent((s) => s.version);
  const port = useLocalAgent((s) => s.port);
  const busy = useLocalAgent((s) => s.busy);
  const [frame, setFrame] = useState(0);
  const [loaded, setLoaded] = useState(false);

  // Notice the agent stopping (or coming back) while the page is open.
  useEffect(() => {
    void probeLocalAgent();
    const t = window.setInterval(() => void probeLocalAgent(), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const running = state === "running";
  const reload = () => {
    setLoaded(false);
    setFrame((f) => f + 1);
    void probeLocalAgent();
  };
  const back = () => {
    const nav = useNav.getState();
    if (nav.stack.at(-1)?.to === "servers") nav.back();
    else nav.replace({ to: "servers", tab: "nodes" });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={back}>
          Nodes
        </Button>
        <span className="h-5 w-px bg-line" />
        <Monitor className="size-4 text-fg-3" />
        <span className="text-[13px] font-semibold text-fg">This PC</span>
        <StatusChip />
        <span className="truncate text-[12px] text-fg-4">{[version && `CultAgent ${version}`, `127.0.0.1:${port}`].filter(Boolean).join(" · ")}</span>
        <div className="ml-auto flex items-center gap-1">
          <IconButton label="Reload controller" size="sm" onClick={reload} disabled={busy}>
            <RotateCw className="size-3.5" />
          </IconButton>
          <Button size="sm" variant="ghost" icon={<ExternalLink className="size-3.5" />} onClick={() => openLink(panelBrowserUrl(port))}>
            Open in browser
          </Button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 bg-black">
        {running ? (
          <>
            <iframe
              key={frame}
              title="CultAgent controller"
              src={panelUrl(port)}
              onLoad={() => setLoaded(true)}
              // The panel needs its own scripts and same-origin API; it may not navigate the launcher.
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups"
              allow="clipboard-write"
              referrerPolicy="no-referrer"
              className="absolute inset-0 size-full border-0"
            />
            {!loaded && (
              <div className="absolute inset-0 grid place-items-center text-[12.5px] text-fg-3">
                <span className="flex items-center gap-2">
                  <Spinner className="size-4" /> Opening the controller…
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="mx-auto max-w-[560px] px-6 pt-16">
            {state === "checking" ? (
              <div className="flex items-center gap-2 text-[12.5px] text-fg-3">
                <Spinner className="size-4" /> Looking for CultAgent on this PC…
              </div>
            ) : (
              <Card className="p-5">
                <h2 className="mb-3 text-[15px] font-semibold tracking-tight">{state === "missing" ? "CultAgent isn't installed" : state === "error" ? "The controller can't open" : "CultAgent isn't running"}</h2>
                <NotRunning />
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
