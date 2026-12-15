/**
 * Manage one of your personal servers: settings, who can join, live players
 * (kick/ban through the primary CultAgent node) and which node runs it.
 */
import { useEffect, useMemo, useState } from "react";
import { Ban, Cpu, Link2, LogOut, Plus, Star, Unlink, X } from "lucide-react";
import { native } from "@/backend/tauri";
import { Button, IconButton, Spinner } from "@/components/ui/Button";
import { Avatar, Chip, Dot, Input, Segmented, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import type { Server } from "@/data/types";
import { AGENT_PLACEHOLDER } from "@/lib/agentAddress";
import { rawServerId } from "@/lib/apiRows";
import { cn } from "@/lib/cn";
import { skipWhileBusy } from "@/lib/timeout";
import { bindServer, loadBindings, makePrimary, unbindServer, useAgents, type AgentNode } from "@/stores/agentsLive";
import { kickPlayer, loadDetail, updateAcl, updateServer, usePersonal, usePersonalLive, type JoinPolicy, type PersonalServerDetail, type Visibility } from "@/stores/personalServers";
import { useSocial } from "@/stores/social";
import { useConfirm } from "./Confirm";
import { AgentAddress } from "./AgentAddress";
import { EventFeed, LiveStats } from "./LiveShare";

type Tab = "settings" | "access" | "players" | "nodes";

const Label = ({ children }: { children: string }) => <span className="mb-1.5 block text-[12px] font-medium text-fg-2">{children}</span>;

function SettingsTab({ server, d }: { server: Server; d: PersonalServerDetail }) {
  const [name, setName] = useState(d.name);
  const [address, setAddress] = useState(d.address);
  const [port, setPort] = useState(String(d.port));
  const [description, setDescription] = useState(d.description);
  const [requiredBuild, setRequiredBuild] = useState(d.requiredBuild);
  const [active, setActive] = useState(d.active);
  const [busy, setBusy] = useState(false);
  const portN = Number(port);
  // Hosted by CultAgent: the agent reports the address; the typed one is only a fallback.
  const bound = !!d.preferredNode || d.tunnel;
  const ok = name.trim().length > 0 && (bound || address.trim().length > 0) && Number.isInteger(portN) && portN >= 1 && portN <= 65535;
  const dirty = name !== d.name || address !== d.address || portN !== d.port || description !== d.description || requiredBuild !== d.requiredBuild || active !== d.active;
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || !dirty) return;
        setBusy(true);
        await updateServer(server.id, { name: name.trim(), server_address: address.trim() || AGENT_PLACEHOLDER, port: portN, description, required_build: requiredBuild.trim(), is_active: active });
        setBusy(false);
      }}
    >
      <div>
        <Label>Name</Label>
        <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </div>
      {bound && (
        <div>
          <Label>Address</Label>
          <AgentAddress nodeId={d.preferredNode} address={d.effective} tunnel={d.tunnel} at={d.tunnelAt} fallback={!!d.address} />
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
        <div>
          <Label>{bound ? "Fallback address (optional)" : "Address"}</Label>
          <Input value={address} maxLength={255} placeholder={bound ? "None" : undefined} onChange={(e) => setAddress(e.target.value)} className="font-mono" />
        </div>
        <div>
          <Label>Port</Label>
          <Input value={port} inputMode="numeric" onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} className="font-mono" />
        </div>
      </div>
      {bound && <div className="-mt-2 text-[11.5px] text-fg-4">Players use the fallback while the agent's tunnel is down.</div>}
      <div>
        <Label>Description</Label>
        <textarea
          value={description}
          maxLength={1000}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className="w-full resize-none rounded-[10px] border border-line bg-ink-2 px-3 py-2 text-[13px] text-fg outline-none focus:border-accent/60"
        />
      </div>
      <div>
        <Label>Version players need</Label>
        <Input value={requiredBuild} maxLength={100} placeholder="e.g. 1.21.4 Fabric" onChange={(e) => setRequiredBuild(e.target.value)} />
      </div>
      <div className="flex items-center justify-between rounded-xl border border-line px-3.5 py-3">
        <div>
          <div className="text-[13px] font-medium">Listed as active</div>
          <div className="text-[11.5px] text-fg-3">Inactive servers show as offline and leave discovery.</div>
        </div>
        <Switch checked={active} onChange={setActive} label="Active" />
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={!ok || !dirty} loading={busy}>
          Save
        </Button>
      </div>
    </form>
  );
}

const VIS_HINT: Record<Visibility, string> = {
  private: "Only you and the people your join rule lets in see it.",
  unlisted: "Anyone with the address can see its live status. Not listed in discovery.",
  public: "Listed in Servers → Public for everyone your join rule allows.",
};
const POLICY_HINT: Record<string, string> = {
  open: "Anyone can join.",
  allowlist: "Only the people and usernames on the list below.",
  friends: "Your CultForge friends.",
};

function AccessTab({ server, d }: { server: Server; d: PersonalServerDetail }) {
  const friends = useSocial((s) => s.friends);
  const [visibility, setVisibility] = useState<Visibility>(d.visibility);
  const [policy, setPolicy] = useState<JoinPolicy>(d.joinPolicy === "guild_members" ? "allowlist" : d.joinPolicy);
  const [names, setNames] = useState<string[]>(d.allowNames);
  const [ids, setIds] = useState<string[]>(d.allowIds);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmNode, ask] = useConfirm();
  const nameOf = (id: string) => friends.find((f) => f.id === id)?.name ?? id;
  const ruleDirty = visibility !== d.visibility || policy !== d.joinPolicy;
  const listDirty = names.join("\n") !== d.allowNames.join("\n") || [...ids].sort().join() !== [...d.allowIds].sort().join();

  return (
    <div className="space-y-5">
      {confirmNode}
      <div>
        <Label>Who can see it</Label>
        <Segmented value={visibility} onChange={setVisibility} options={[{ value: "private", label: "Private" }, { value: "unlisted", label: "Unlisted" }, { value: "public", label: "Public" }]} />
        <div className="mt-1.5 text-[11.5px] text-fg-4">{VIS_HINT[visibility]}</div>
      </div>
      <div>
        <Label>Who can join</Label>
        <Segmented value={policy} onChange={setPolicy} options={[{ value: "open", label: "Anyone" }, { value: "allowlist", label: "Allowlist" }, { value: "friends", label: "Friends" }]} />
        <div className="mt-1.5 text-[11.5px] text-fg-4">{POLICY_HINT[policy]}</div>
      </div>
      {ruleDirty && (
        <div className="flex justify-end">
          <Button
            variant="primary"
            size="sm"
            loading={busy === "rules"}
            onClick={async () => {
              setBusy("rules");
              await updateServer(server.id, { visibility, join_policy: policy });
              setBusy(null);
            }}
          >
            Save rules
          </Button>
        </div>
      )}

      {policy === "allowlist" && (
        <div className="space-y-3 rounded-xl border border-line p-3.5">
          <div className="text-[12.5px] font-semibold">Allowlist</div>
          <div className="flex flex-wrap gap-1.5">
            {names.map((n) => (
              <Chip key={`n-${n}`} className="pr-1">
                {n}
                <button type="button" aria-label={`Remove ${n}`} onClick={() => setNames((x) => x.filter((y) => y !== n))} className="grid size-4 place-items-center rounded text-fg-4 hover:text-fg">
                  <X className="size-3" />
                </button>
              </Chip>
            ))}
            {ids.map((id) => (
              <Chip key={`i-${id}`} tone="info" className="pr-1">
                {nameOf(id)}
                <button type="button" aria-label={`Remove ${nameOf(id)}`} onClick={() => setIds((x) => x.filter((y) => y !== id))} className="grid size-4 place-items-center rounded text-fg-4 hover:text-fg">
                  <X className="size-3" />
                </button>
              </Chip>
            ))}
            {!names.length && !ids.length && <span className="text-[12px] text-fg-3">Nobody yet.</span>}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = newName.trim();
              if (n && !names.includes(n)) setNames((x) => [...x, n]);
              setNewName("");
            }}
          >
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="CultForge username" wrapClassName="flex-1" />
            <Button type="submit" variant="outline" size="md" icon={<Plus className="size-4" />} disabled={!newName.trim()}>
              Add
            </Button>
          </form>
          {friends.some((f) => !ids.includes(f.id)) && (
            <div className="flex flex-wrap gap-1.5">
              {friends
                .filter((f) => !ids.includes(f.id))
                .slice(0, 10)
                .map((f) => (
                  <button key={f.id} type="button" onClick={() => setIds((x) => [...x, f.id])} className="flex h-6 items-center gap-1.5 rounded-full border border-dashed border-line px-2 text-[11.5px] text-fg-3 hover:border-line-2 hover:text-fg">
                    <Plus className="size-3" />
                    {f.name}
                  </button>
                ))}
            </div>
          )}
          {listDirty && (
            <div className="flex justify-end">
              <Button
                variant="primary"
                size="sm"
                loading={busy === "list"}
                onClick={async () => {
                  setBusy("list");
                  await updateAcl(server.id, { allowlist_usernames: names, allowlist_user_ids: ids });
                  setBusy(null);
                }}
              >
                Save allowlist
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-line p-3.5">
        <div className="text-[12.5px] font-semibold">Banned</div>
        {d.denyIds.length ? (
          d.denyIds.map((id) => (
            <div key={id} className="flex items-center gap-2 text-[12.5px]">
              <Ban className="size-3.5 text-bad" />
              <span className="flex-1 truncate text-fg-2">{nameOf(id)}</span>
              <Button
                size="xs"
                variant="ghost"
                onClick={async () => {
                  if (await ask({ title: `Unban ${nameOf(id)}?`, body: `${nameOf(id)} can join ${server.name} again if your join rule allows it.`, confirm: "Unban" })) void updateAcl(server.id, { remove_deny_user_id: id });
                }}
              >
                Unban
              </Button>
            </div>
          ))
        ) : (
          <div className="text-[12px] text-fg-3">Nobody is banned.</div>
        )}
      </div>
    </div>
  );
}

function PlayersTab({ server }: { server: Server }) {
  usePersonalLive(server.id, true);
  const snap = usePersonal((s) => s.live[rawServerId(server.id)]);
  const [confirmNode, ask] = useConfirm();
  if (snap === undefined)
    return (
      <div className="grid place-items-center py-10">
        <Spinner className="size-5 text-fg-3" />
      </div>
    );
  if (!snap) return <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-fg-3">No live share yet. Bind {server.name} to a CultAgent node on the Nodes tab; it reports players, TPS and events here.</div>;
  const act = async (name: string, userId: string | undefined, ban: boolean) => {
    const ok = await ask({
      title: `${ban ? "Ban" : "Kick"} ${name} from ${server.name}?`,
      body: ban ? `${name} is kicked now${userId ? " and their CultForge account goes on the ban list" : ""}. Your primary node carries it out.` : `${name} is disconnected and can join again. Your primary node carries it out.`,
      confirm: `${ban ? "Ban" : "Kick"} ${name}`,
      danger: true,
    });
    if (ok) void kickPlayer(server.id, { name, userId, ban });
  };
  return (
    <div className="space-y-4">
      {confirmNode}
      <LiveStats snap={snap} />
      <div className="divide-y divide-line rounded-xl border border-line">
        {snap.roster.length ? (
          snap.roster.map((p) => (
            <div key={p.key} className="flex items-center gap-3 px-3 py-2">
              <Avatar name={p.name} hue={(p.name.charCodeAt(0) * 37) % 360} size={26} square />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-fg">{p.name}</div>
                <div className="truncate text-[11px] text-fg-4">{[p.gamemode, p.dimension?.replace(/^minecraft:/, "").replace(/_/g, " "), p.ping !== undefined && `${p.ping} ms`].filter(Boolean).join(" · ")}</div>
              </div>
              <Button size="xs" variant="ghost" icon={<LogOut className="size-3" />} onClick={() => void act(p.name, p.userId, false)}>
                Kick
              </Button>
              <Button size="xs" variant="danger" icon={<Ban className="size-3" />} onClick={() => void act(p.name, p.userId, true)}>
                Ban
              </Button>
            </div>
          ))
        ) : (
          <div className="px-3 py-5 text-center text-[12.5px] text-fg-3">Nobody is on right now.</div>
        )}
      </div>
      {snap.events.length > 0 && (
        <div>
          <div className="mb-2 text-[12px] font-medium text-fg-2">Recent activity</div>
          <EventFeed snap={snap} max={8} />
        </div>
      )}
    </div>
  );
}

const EMPTY: never[] = [];

function NodesTab({ server }: { server: Server }) {
  const me = useSocial((s) => s.me.id);
  const nodes = useAgents((s) => s.nodes);
  const bindings = useAgents((s) => s.bindings);
  const [confirmNode, ask] = useConfirm();
  const id = rawServerId(server.id);
  const mine = useMemo(() => nodes.filter((n) => n.ownerId === me && !n.guildId), [nodes, me]);
  const t = { kind: "personal" as const, serverId: id };

  useEffect(() => {
    if (native) for (const n of mine) void loadBindings(n.id).catch(() => {});
  }, [mine]);

  if (!mine.length)
    return (
      <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-fg-3">
        You have no personal CultAgent nodes. Add one on Servers → Nodes, then bind {server.name} to it to start, stop and watch it from the launcher.
      </div>
    );
  return (
    <div className="space-y-2">
      {confirmNode}
      {mine.map((n: AgentNode) => {
        const b = (bindings[n.id] ?? EMPTY).find((x) => x.personalServerId === id);
        return (
          <div key={n.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/40 px-3 py-2.5">
            <Cpu className="size-4 text-fg-3" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] font-semibold">{n.name}</span>
                <Dot tone={n.status === "online" ? "ok" : n.status === "revoked" || n.status === "error" ? "bad" : "neutral"} />
              </div>
              <div className="text-[11.5px] text-fg-3">{b ? (b.primary ? "Runs this server (primary)" : "Bound, not primary") : "Not bound"}</div>
            </div>
            {b?.primary && (
              <Chip tone="accent" className="h-5" icon={<Star className="size-3" />}>
                Primary
              </Chip>
            )}
            {b && !b.primary && (
              <Button size="xs" variant="outline" icon={<Star className="size-3" />} onClick={() => void makePrimary(n, t, server.name)}>
                Make primary
              </Button>
            )}
            {b ? (
              <IconButton
                label={`Unbind from ${n.name}`}
                size="sm"
                className="hover:text-bad"
                onClick={async () => {
                  if (await ask({ title: `Unbind ${server.name} from ${n.name}?`, body: `${n.name} stops running ${server.name} for CultForge.`, confirm: "Unbind", danger: true })) void unbindServer(n, t, server.name);
                }}
              >
                <Unlink className="size-3.5" />
              </IconButton>
            ) : (
              <Button size="xs" variant="primary" icon={<Link2 className="size-3" />} disabled={n.status === "revoked"} onClick={() => void bindServer(n, t, true, server.name)}>
                Bind
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ManageServerModal({ server, onClose }: { server: Server | null; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("settings");
  const d = usePersonal((s) => (server ? s.details[rawServerId(server.id)] : undefined));
  useEffect(() => {
    if (!server) return;
    void loadDetail(server.id);
    // The agent changes the address on its own (tunnel up/down): follow it while open.
    const t = window.setInterval(skipWhileBusy(() => (document.hidden ? Promise.resolve() : loadDetail(server.id, true))), 30_000);
    return () => window.clearInterval(t);
  }, [server]);
  return (
    <Modal open={!!server} onClose={onClose} label="Manage server" className="max-w-[600px]">
      {server && (
        <>
          <ModalHeader title={server.name} sub={d ? `${d.effective || server.address} · ${d.visibility}` : server.address} onClose={onClose} />
          <div className="px-6 pt-2">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "settings", label: "Settings" },
                { value: "access", label: "Access" },
                { value: "players", label: "Players" },
                { value: "nodes", label: "Node" },
              ]}
            />
          </div>
          <div className={cn("max-h-[64vh] overflow-y-auto px-6 pb-6 pt-5")}>
            {!d ? (
              <div className="grid place-items-center py-10">
                <Spinner className="size-5 text-fg-3" />
              </div>
            ) : tab === "settings" ? (
              <SettingsTab key={d.id + d.name} server={server} d={d} />
            ) : tab === "access" ? (
              <AccessTab key={d.id + d.visibility + d.joinPolicy + d.allowNames.join() + d.allowIds.join()} server={server} d={d} />
            ) : tab === "players" ? (
              <PlayersTab server={server} />
            ) : (
              <NodesTab server={server} />
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

