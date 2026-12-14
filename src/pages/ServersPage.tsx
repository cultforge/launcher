import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Cpu, PartyPopper, Plus, Search, Server as ServerIcon, Wifi } from "lucide-react";
import { native } from "@/backend/tauri";
import { AgentController } from "@/components/agents/LocalAgent";
import { NodesPanel } from "@/components/agents/NodesPanel";
import { RemoteController } from "@/components/agents/RemoteAgent";
import { LanLobby } from "@/components/lobby/LanLobby";
import { NetworkCheckWidget, NetworkWorldsWidget, RecentlyMetWidget } from "@/components/lobby/LobbyExtras";
import { PartyLobby } from "@/components/lobby/PartyLobby";
import { ManageServerModal } from "@/components/servers/ManageServer";
import { FeaturedServerWidget, RecentServersWidget, TopServersWidget } from "@/components/servers/ServersRail";
import { ServerRow } from "@/components/servers/ServerRow";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Empty, Input, Segmented, Tabs } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import type { Server } from "@/data/types";
import { useHotkey } from "@/lib/hooks";
import { useAgents } from "@/stores/agentsLive";
import { useLobbyCount } from "@/stores/lobby";
import { useNav, type Route, type ServersTab } from "@/stores/nav";
import { loadDiscover, usePersonal } from "@/stores/personalServers";
import { usePartyCount } from "@/stores/lobbiesOnline";
import { useServers } from "@/stores/servers";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

type Scope = "all" | "favorites" | "guild" | "personal" | "public";

const SUB: Record<ServersTab, string> = {
  list: "",
  party: "Get friends or guildmates together online and go into a server as one.",
  lobby: "Launchers on your network, who you can reach, and the worlds they host.",
  nodes: "The machines that host your servers, and what runs on them.",
  agent: "",
};

export function ServersPage({ route }: { route: Extract<Route, { to: "servers" }> }) {
  const servers = useServers((s) => s.servers);
  const discovered = usePersonal((s) => s.discovered);
  const discoverLoaded = usePersonal((s) => s.discoverLoaded);
  const discoverLoading = usePersonal((s) => s.discoverLoading);
  const me = useSocial((s) => s.me.id);
  const openModal = useUi((s) => s.openModal);
  const [scope, setScope] = useState<Scope>("all");
  const [q, setQ] = useState("");
  const [managing, setManaging] = useState<Server | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useHotkey("/", () => ref.current?.focus());

  // Public personal servers from other players (GET /v1/servers/discover), next to the ones you know.
  useEffect(() => {
    if (native && me && !discoverLoaded) void loadDiscover();
  }, [me, discoverLoaded]);

  const extra = useMemo(() => {
    const known = new Set(servers.map((s) => s.address.toLowerCase()));
    return discovered.filter((d) => !known.has(d.address.toLowerCase()));
  }, [servers, discovered]);
  const discoveredIds = useMemo(() => new Set(extra.map((s) => s.id)), [extra]);
  const all = useMemo(() => [...servers, ...extra], [servers, extra]);

  const list = useMemo(
    () =>
      all
        .filter((s) => (scope === "all" ? true : scope === "favorites" ? s.favorite : s.scope === scope))
        .filter((s) => !q || `${s.name} ${s.address} ${s.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || Number(b.status !== "offline") - Number(a.status !== "offline") || b.players - a.players),
    [all, scope, q],
  );
  const online = servers.filter((s) => s.status !== "offline");
  const players = online.reduce((a, s) => a + s.players, 0);
  const replace = useNav((s) => s.replace);
  const tab: ServersTab = route.tab ?? "list";
  const nearby = useLobbyCount();
  const party = usePartyCount();
  const nodesOnline = useAgents((s) => s.nodes.filter((n) => n.status === "online").length);

  if (tab === "agent") return route.node ? <RemoteController key={route.node} nodeId={route.node} /> : <AgentController />;

  return (
    <div className="mx-auto max-w-[1280px] px-8 pb-36 pt-7 min-[1700px]:max-w-[2200px]">
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Servers</h1>
          <p className="mt-1 text-[13px] text-fg-3">{tab === "list" ? `${online.length} online · ${players.toLocaleString()} players right now. Play picks the right build for you.` : SUB[tab]}</p>
        </div>
        {tab === "list" && (
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openModal("add-server")}>
            Add server
          </Button>
        )}
      </div>
      <Tabs
        value={tab}
        onChange={(t) => replace({ to: "servers", tab: t })}
        className="mt-4 border-b border-line"
        tabs={[
          { value: "list", label: "Servers", icon: <ServerIcon className="size-4" /> },
          { value: "party", label: "Party", icon: <PartyPopper className="size-4" />, badge: party },
          { value: "lobby", label: "LAN lobby", icon: <Wifi className="size-4" />, badge: nearby },
          { value: "nodes", label: "Nodes", icon: <Cpu className="size-4" />, badge: nodesOnline },
        ]}
      />
      {tab === "party" ? (
        <div className="mt-6">
          <PartyLobby />
        </div>
      ) : tab === "nodes" ? (
        <div className="mt-6">
          <NodesPanel />
        </div>
      ) : tab === "lobby" ? (
        <div className="mt-6 grid gap-6 min-[1700px]:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            <LanLobby />
            <div className="grid grid-cols-12 gap-5">
              <NetworkWorldsWidget className="col-span-12 xl:col-span-6 min-[1700px]:col-span-12!" />
              <RecentlyMetWidget className="col-span-12 md:col-span-6 xl:col-span-3 min-[1700px]:hidden" />
              <NetworkCheckWidget className="col-span-12 md:col-span-6 xl:col-span-3 min-[1700px]:hidden" />
            </div>
          </div>
          <aside className="hidden min-[1700px]:block">
            <div className="space-y-4">
              <RecentlyMetWidget />
              <NetworkCheckWidget />
            </div>
          </aside>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 min-[1700px]:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                value={scope}
                onChange={setScope}
                options={[
                  { value: "all", label: "All", count: all.length },
                  { value: "favorites", label: "Favorites", count: all.filter((s) => s.favorite).length },
                  { value: "guild", label: "Guild", count: all.filter((s) => s.scope === "guild").length },
                  { value: "personal", label: "Yours", count: all.filter((s) => s.scope === "personal").length },
                  { value: "public", label: "Public", count: all.filter((s) => s.scope === "public").length },
                ]}
              />
              {discoverLoading && <Spinner className="size-4 text-fg-4" />}
              <div className="flex-1" />
              <Input ref={ref} icon={<Search className="size-3.5" />} placeholder="Name, address or tag" value={q} onChange={(e) => setQ(e.target.value)} right={<Kbd>/</Kbd>} wrapClassName="w-[280px]" />
            </div>
            <div className="mt-5 flex items-center gap-4 px-4 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">
              <span className="w-[42px]" />
              <span className="flex-1">Server</span>
              <span className="hidden w-[180px] lg:block">Build</span>
              <span className="w-[110px] text-right">Players</span>
              <span className="w-[72px] text-right">Ping</span>
              <span className="w-[166px]" />
            </div>
            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {list.map((s) => (
                  <motion.div key={s.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                    <ServerRow server={s} discovered={discoveredIds.has(s.id)} onManage={s.scope === "personal" ? () => setManaging(s) : undefined} />
                  </motion.div>
                ))}
              </AnimatePresence>
              {!list.length && (
                <Card>
                  <Empty
                    icon={<ServerIcon className="size-5" />}
                    title="No servers here"
                    body={q ? `Nothing matches "${q}".` : scope === "public" ? "Nobody has made a public server you can join yet." : "Add one with its address, or star servers to keep them here."}
                  />
                </Card>
              )}
            </div>
            <div className="mt-6 grid grid-cols-12 gap-5 min-[1700px]:hidden">
              <FeaturedServerWidget className="col-span-12 md:col-span-6 xl:col-span-4" />
              <TopServersWidget className="col-span-12 md:col-span-6 xl:col-span-4" />
              <RecentServersWidget className="col-span-12 xl:col-span-4" />
            </div>
          </div>
          <aside className="hidden min-[1700px]:block">
            <div className="space-y-4">
              <FeaturedServerWidget />
              <TopServersWidget />
              <RecentServersWidget />
            </div>
          </aside>
        </div>
      )}
      <ManageServerModal server={managing} onClose={() => setManaging(null)} />
    </div>
  );
}
