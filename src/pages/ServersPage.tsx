import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, Search, Server as ServerIcon, Users } from "lucide-react";
import { LanLobby } from "@/components/lobby/LanLobby";
import { ServerRow } from "@/components/servers/ServerRow";
import { Button } from "@/components/ui/Button";
import { Card, Empty, Input, Segmented, Tabs } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import { useHotkey } from "@/lib/hooks";
import { useLobbyCount } from "@/stores/lobby";
import { useNav, type Route, type ServersTab } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { useUi } from "@/stores/ui";

type Scope = "all" | "favorites" | "guild" | "personal" | "public";

export function ServersPage({ route }: { route: Extract<Route, { to: "servers" }> }) {
  const servers = useServers((s) => s.servers);
  const openModal = useUi((s) => s.openModal);
  const [scope, setScope] = useState<Scope>("all");
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useHotkey("/", () => ref.current?.focus());

  const list = useMemo(
    () =>
      servers
        .filter((s) => (scope === "all" ? true : scope === "favorites" ? s.favorite : s.scope === scope))
        .filter((s) => !q || `${s.name} ${s.address} ${s.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || Number(b.status !== "offline") - Number(a.status !== "offline") || b.players - a.players),
    [servers, scope, q],
  );
  const online = servers.filter((s) => s.status !== "offline");
  const players = online.reduce((a, s) => a + s.players, 0);
  const replace = useNav((s) => s.replace);
  const tab: ServersTab = route.tab ?? "list";
  const nearby = useLobbyCount();

  return (
    <div className="mx-auto max-w-[1280px] px-8 pb-36 pt-7">
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Servers</h1>
          <p className="mt-1 text-[13px] text-fg-3">
            {tab === "lobby"
              ? "Launchers on your network, who you can reach, and the worlds they host."
              : `${online.length} online · ${players.toLocaleString()} players right now. Play picks the right build for you.`}
          </p>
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
          { value: "lobby", label: "LAN lobby", icon: <Users className="size-4" />, badge: nearby },
        ]}
      />
      {tab === "lobby" ? (
        <LanLobby className="mt-6" />
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { value: "all", label: "All", count: servers.length },
                { value: "favorites", label: "Favorites", count: servers.filter((s) => s.favorite).length },
                { value: "guild", label: "Guild", count: servers.filter((s) => s.scope === "guild").length },
                { value: "personal", label: "Yours", count: servers.filter((s) => s.scope === "personal").length },
                { value: "public", label: "Public", count: servers.filter((s) => s.scope === "public").length },
              ]}
            />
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
                  <ServerRow server={s} />
                </motion.div>
              ))}
            </AnimatePresence>
            {!list.length && (
              <Card>
                <Empty icon={<ServerIcon className="size-5" />} title="No servers here" body={q ? `Nothing matches "${q}".` : "Add one with its address, or star servers to keep them here."} />
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
