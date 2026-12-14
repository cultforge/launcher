/**
 * #/servers/agent/<node id>: a paired node's full controller panel, from any PC. Same page as
 * "This PC", framed from the `cfagent` scheme (every request goes through the CultForge relay,
 * see stores/remoteAgent.ts). Only nodes in your own node list open; offline nodes, a node with
 * remote control off or an agent too old for the relay get a clear state instead of a frame.
 * RemoteTools on the Nodes page stay as quick actions.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Cpu, MonitorSmartphone, RefreshCw, RotateCw, ShieldCheck } from "lucide-react";
import { native } from "@/backend/tauri";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Card, Chip, Dot } from "@/components/ui/kit";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { loadNodes, useAgents } from "@/stores/agentsLive";
import { useNav } from "@/stores/nav";
import { LEVEL_LABEL, openRemote, remotePanelUrl, type RemoteOpen } from "@/stores/remoteAgent";
import { useSocial } from "@/stores/social";

type Tone = "ok" | "neutral" | "bad";
const NODE_TONE: Record<string, Tone> = { online: "ok", offline: "neutral", error: "bad", revoked: "bad" };
const NODE_LABEL: Record<string, string> = { online: "Online", offline: "Offline", error: "Error", revoked: "Revoked" };

/** Browser preview of the launcher-side states: `?relay=remote_off|old_agent`. */
function previewOpen(): RemoteOpen {
  const want = new URLSearchParams(window.location.search).get("relay");
  if (want === "remote_off")
    return { ok: false, status: 409, error: "remote_off", title: "Remote control is off on this node", message: "Turn it on in the node's Advanced settings (the CultAgent panel on that PC), then reload." };
  if (want === "old_agent")
    return { ok: false, status: 404, error: "old_agent", title: "This node's CultAgent is too old", message: "Update cf-agent on that PC to use the full controller remotely. Quick actions on the Nodes page still work." };
  return { ok: false, status: 0, error: "desktop_only" };
}

function State({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto max-w-[560px] px-6 pt-16">
      <Card className="p-5">
        <div className="flex items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-ink-2 text-fg-3">{icon}</div>
          <div className="min-w-0 flex-1 space-y-3 text-[12.5px] text-fg-3">
            <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
            <div>{children}</div>
            {action && <div className="flex flex-wrap gap-2">{action}</div>}
          </div>
        </div>
      </Card>
    </div>
  );
}

export function RemoteController({ nodeId }: { nodeId: string }) {
  const nodes = useAgents((s) => s.nodes);
  const listed = useAgents((s) => s.loaded);
  const me = useSocial((s) => s.me.id);
  const node = nodes.find((n) => n.id === nodeId);
  const now = useNow(30_000);
  const [open, setOpen] = useState<RemoteOpen | null>(null);
  const [busy, setBusy] = useState(false);
  const [frame, setFrame] = useState(0);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const online = node?.status === "online";

  // Deep links land here before the Nodes tab loaded the list; keep the online state fresh.
  useEffect(() => {
    if (!native || !me) return;
    if (!useAgents.getState().loaded) void loadNodes();
    const t = window.setInterval(() => void loadNodes(), 30_000);
    return () => window.clearInterval(t);
  }, [me]);

  const connect = useCallback(
    async (fresh: boolean) => {
      setBusy(true);
      const r = native ? await openRemote(nodeId, fresh) : previewOpen();
      setOpen(r);
      setFrameLoaded(false);
      setFrame((f) => f + 1);
      setBusy(false);
    },
    [nodeId],
  );

  // Only a node from your own list is ever pinned for the cfagent scheme.
  useEffect(() => {
    if (online) void connect(false);
  }, [online, connect]);

  const back = () => {
    const nav = useNav.getState();
    if (nav.stack.at(-1)?.to === "servers") nav.back();
    else nav.replace({ to: "servers", tab: "nodes" });
  };
  const reload = () => {
    if (native && me) void loadNodes();
    if (online) void connect(true);
  };

  const tone = NODE_TONE[node?.status ?? ""] ?? "neutral";
  const level = open?.ok && open.level ? (LEVEL_LABEL[open.level] ?? open.level) : null;
  const again = (
    <Button size="sm" variant="ghost" loading={busy} icon={<RefreshCw className="size-3.5" />} onClick={reload}>
      Try again
    </Button>
  );

  let body: ReactNode;
  if (!node)
    body =
      native && !listed ? (
        <div className="flex items-center gap-2 px-6 pt-16 text-[12.5px] text-fg-3 sm:justify-center">
          <Spinner className="size-4" /> Looking for this node…
        </div>
      ) : (
        <State icon={<Cpu className="size-4" />} title="This node isn't in your list" action={<Button size="sm" variant="primary" onClick={back}>Back to nodes</Button>}>
          Only nodes you own, or that your guild lets you see, can be opened. It may have been removed or its access changed.
        </State>
      );
  else if (node.status === "revoked")
    body = (
      <State icon={<ShieldCheck className="size-4" />} title={`${node.name} was revoked`}>
        Its credentials were revoked, so it can't be controlled until it's paired again with <code className="font-mono text-fg-2">cf-agent login</code>.
      </State>
    );
  else if (!online)
    body = (
      <State icon={<Cpu className="size-4" />} title={`${node.name} is offline`} action={again}>
        {node.lastSeen ? `Last seen ${ago(node.lastSeen, now)}. ` : ""}The controller opens once the node is connected to CultForge again.
      </State>
    );
  else if (!open || (busy && !open.ok))
    body = (
      <div className="flex items-center gap-2 px-6 pt-16 text-[12.5px] text-fg-3 sm:justify-center">
        <Spinner className="size-4" /> Connecting to {node.name} through CultForge…
      </div>
    );
  else if (open.error === "desktop_only")
    body = (
      <State icon={<MonitorSmartphone className="size-4" />} title="Desktop only">
        The controller of a node on another PC runs through the CultForge desktop app, which relays it to the node. Open this page in the launcher to use it; the browser preview shows the layout only.
      </State>
    );
  else if (!open.ok)
    body = (
      <State icon={<Cpu className="size-4" />} title={open.title ?? "The controller can't open"} action={again}>
        {open.message}
      </State>
    );
  else
    body = (
      <>
        <iframe
          key={frame}
          title={`${node?.name ?? "Node"} controller`}
          src={remotePanelUrl(nodeId)}
          onLoad={() => setFrameLoaded(true)}
          // Scripts, its own origin and forms only: no popups, no navigating the launcher.
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"
          allow="clipboard-write"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full border-0"
        />
        {!frameLoaded && (
          <div className="absolute inset-0 grid place-items-center text-[12.5px] text-fg-3">
            <span className="flex items-center gap-2">
              <Spinner className="size-4" /> Opening the controller…
            </span>
          </div>
        )}
      </>
    );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={back}>
          Nodes
        </Button>
        <span className="h-5 w-px bg-line" />
        <Cpu className="size-4 text-fg-3" />
        <span className="truncate text-[13px] font-semibold text-fg">{node?.name ?? "Node"}</span>
        {node && (
          <Chip tone={tone} icon={<Dot tone={tone} pulse={online} />}>
            {NODE_LABEL[node.status] ?? node.status}
          </Chip>
        )}
        <Chip tone={level ? "accent" : "neutral"}>{level ? `Remote · ${level}` : "Remote"}</Chip>
        <span className="truncate text-[12px] text-fg-4">{[node?.version && `CultAgent ${node.version}`, node?.platform].filter(Boolean).join(" · ")}</span>
        <div className="ml-auto flex items-center gap-1">
          <IconButton label="Reload controller" size="sm" onClick={reload} disabled={busy}>
            <RotateCw className="size-3.5" />
          </IconButton>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 bg-black">{body}</div>
    </div>
  );
}
