/**
 * Guild lobby: a live room members gather in before playing. Join or leave, ready up,
 * chat, and start (or just join) the guild server together. Data and realtime live in
 * `stores/guildRooms.ts`; Start reuses the member start, Join the normal server join.
 */
import { useEffect, useState } from "react";
import { Check, DoorOpen, Play, Plus, Power, RefreshCw, Rocket, UserMinus, Users } from "lucide-react";
import * as sc from "@/backend/sidecar";
import { Button, Spinner } from "@/components/ui/Button";
import { Avatar, Card, Empty } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import type { Guild } from "@/data/types";
import { playServer } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import type { Lobby } from "@/lib/guildLobby";
import { createLobby, deleteLobby, joinLobby, kickFromLobby, leaveLobby, loadLobbies, setLobbyServer, setReady, startFromLobby, useRooms } from "@/stores/guildRooms";
import { lobbyChannel } from "@/stores/guildsLive";
import { useNav } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { useSocial } from "@/stores/social";
import { ChatRoom } from "./ChatRoom";

const NONE: Lobby[] = [];

/** "Join lobby": joins the guild's lobby (the one set to this server, if any) and opens it. */
export function JoinLobbyButton({ guild, serverId, size = "md", className }: { guild: Guild; serverId?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const busy = useRooms((s) => s.busy);
  const unavailable = useRooms((s) => s.unavailable[guild.id]);
  const lobbies = useRooms((s) => s.lobbies[guild.id] ?? NONE);
  const mine = useRooms((s) => s.mine);
  const here = lobbies.find((l) => l.id === mine?.lobbyId);
  if (unavailable) return null;
  const go = () => useNav.getState().replace({ to: "guilds", tab: "lobby" });
  const join = async () => {
    if (here) return go();
    const target = serverId ? lobbies.find((l) => l.targetServerId === serverId) : undefined;
    if (await joinLobby(guild.id, target?.id)) go();
  };
  return (
    <Button size={size} variant="secondary" loading={busy && !here} icon={<Users className="size-4" />} onClick={() => void join()} className={className}>
      {here ? "Open lobby" : "Join lobby"}
    </Button>
  );
}

function Seat({ lobby, seat, me, onKick }: { lobby: Lobby; seat: Lobby["members"][number]; me: string; onKick?: () => void }) {
  return (
    <div className="group flex items-center gap-3 rounded-xl border border-line bg-ink-2/50 px-3 py-2.5">
      <Avatar name={seat.name} hue={sc.hueFor(seat.userId)} src={sc.avatarUrl(seat.userId)} size={34} presence={seat.online ? "online" : "away"} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold">
          {seat.name}
          {seat.userId === me && <span className="ml-1.5 text-[11px] font-normal text-fg-4">you</span>}
        </div>
        <div className="text-[11.5px] text-fg-3">{seat.online ? `in ${lobby.name} · ${ago(seat.joinedAt)}` : "away"}</div>
      </div>
      <span className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", seat.ready ? "bg-ok/15 text-ok" : "bg-white/[0.06] text-fg-3")}>
        {seat.ready && <Check className="size-3" />}
        {seat.ready ? "Ready" : "Not ready"}
      </span>
      {onKick && (
        <Menu
          trigger={({ toggle }) => (
            <button type="button" onClick={toggle} aria-label={`Options for ${seat.name}`} className="grid size-7 place-items-center rounded-lg text-fg-3 opacity-0 hover:bg-white/[0.06] hover:text-fg group-hover:opacity-100">
              <UserMinus className="size-3.5" />
            </button>
          )}
          items={[{ label: `Remove ${seat.name} from the lobby`, icon: <UserMinus />, danger: true, onSelect: onKick }]}
        />
      )}
    </div>
  );
}

/** The Lobby tab of a guild. */
export function GuildLobbyTab({ guild }: { guild: Guild }) {
  const lobbies = useRooms((s) => s.lobbies[guild.id] ?? NONE);
  const unavailable = useRooms((s) => s.unavailable[guild.id]);
  const mine = useRooms((s) => s.mine);
  const dropped = useRooms((s) => s.dropped);
  const busy = useRooms((s) => s.busy);
  const me = useSocial((s) => s.me.id);
  const servers = useServers((s) => s.servers);
  const [pick, setPick] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const now = useNow(30_000);
  useEffect(() => {
    void loadLobbies(guild.id).finally(() => setLoaded(true));
  }, [guild.id]);

  if (unavailable) {
    return <Empty className="h-full" icon={<Users className="size-5" />} title="Guild lobbies aren't available yet" body="CultForge's servers haven't been updated for lobbies. Everything else in the guild works; check back after the next server update." />;
  }
  if (!lobbies.length) return loaded ? <Empty className="h-full" icon={<Users className="size-5" />} title="No lobby yet" body="Lobbies show up here once the guild's lobby is ready. Try again in a moment." action={<Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => void loadLobbies(guild.id)}>Reload</Button>} /> : <Empty className="h-full" icon={<Spinner />} title="Loading lobbies…" />;

  const inGuild = mine?.guildId === guild.id ? mine.lobbyId : null;
  const lobby = lobbies.find((l) => l.id === (pick ?? inGuild)) ?? lobbies[0];
  const inThis = inGuild === lobby.id;
  const you = lobby.you ?? lobbies.find((l) => l.you)?.you;
  const guildServers = servers.filter((s) => s.guildId === guild.id);
  const target = guildServers.find((s) => s.id === `guild:${lobby.targetServerId}`);
  const seat = lobby.members.find((m) => m.userId === me);
  const ready = lobby.members.filter((m) => m.ready).length;
  const launched = lobby.lastLaunch && now - lobby.lastLaunch.at < 30 * 60_000 ? lobby.lastLaunch : undefined;
  const launchServer = launched ? guildServers.find((s) => s.id === `guild:${launched.serverId}`) : undefined;
  const newLobby = async () => {
    const id = await createLobby(guild.id, `Lobby ${lobbies.length + 1}`, lobby.targetServerId);
    if (id) setPick(id);
  };

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-[232px] shrink-0 flex-col border-r border-line">
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          <div className="flex items-center px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-4">
            <span className="flex-1">Lobbies</span>
            {you?.canManage && (
              <button type="button" onClick={() => void newLobby()} aria-label="New lobby" title="New lobby" className="grid size-5 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg">
                <Plus className="size-3.5" />
              </button>
            )}
          </div>
          {lobbies.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setPick(l.id)}
              aria-current={l.id === lobby.id ? "page" : undefined}
              className={cn("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px]", l.id === lobby.id ? "bg-white/[0.08] text-fg" : "text-fg-2 hover:bg-white/[0.04]")}
            >
              <DoorOpen className="size-4 shrink-0 text-fg-3" />
              <span className="min-w-0 flex-1 truncate">{l.name}</span>
              {inGuild === l.id && <span className="size-1.5 rounded-full bg-accent" title="You're here" />}
              <span className="text-[11px] tabular text-fg-3">
                {l.members.length}/{l.capacity}
              </span>
            </button>
          ))}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col overflow-y-auto px-6 py-5">
        <header className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[18px] font-semibold tracking-tight">{lobby.name}</div>
            <div className="mt-0.5 text-[12.5px] text-fg-3">
              {lobby.members.length} of {lobby.capacity} here · {ready} ready · {target ? `plays on ${target.name}` : "no server picked"}
            </div>
          </div>
          {you?.canManage && (
            <Menu
              trigger={({ toggle }) => (
                <Button size="sm" variant="ghost" onClick={toggle}>
                  Lobby settings
                </Button>
              )}
              items={[
                ...guildServers.map((s) => ({ label: `Play on ${s.name}`, icon: <Rocket />, onSelect: () => void setLobbyServer(guild.id, lobby.id, s.id.replace(/^guild:/, "")) })),
                ...(lobby.isDefault ? [] : ["sep" as const, { label: "Delete lobby", icon: <UserMinus />, danger: true, onSelect: () => void deleteLobby(guild.id, lobby.id).then(() => setPick(null)) }]),
              ]}
            />
          )}
        </header>

        {dropped?.lobbyId === lobby.id && !inThis && (
          <Card className="mt-4 flex items-center gap-3 border-warn/30 px-4 py-3">
            <span className="min-w-0 flex-1 text-[12.5px] text-fg-2">{dropped.reason}</span>
            {you?.canJoin && (
              <Button size="sm" variant="secondary" onClick={() => void joinLobby(guild.id, lobby.id)}>
                Rejoin
              </Button>
            )}
          </Card>
        )}

        {launched && (
          <Card className="mt-4 flex items-center gap-3 border-accent/30 bg-accent/[0.06] px-4 py-3">
            <Rocket className="size-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1 text-[12.5px] text-fg-2">
              {launched.state === "starting" ? "Starting" : "Heading into"} {launchServer?.name ?? "the server"} · {ago(launched.at)}
            </span>
            {launchServer && inThis && (
              <Button size="sm" variant="primary" icon={<Play className="size-3.5 fill-current" />} onClick={() => playServer(launchServer)}>
                Join
              </Button>
            )}
          </Card>
        )}

        <div className="mt-4 grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
          {lobby.members.map((m) => (
            <Seat key={m.userId} lobby={lobby} seat={m} me={me} onKick={you?.canKick && m.userId !== me ? () => void kickFromLobby(guild.id, lobby.id, m.userId) : undefined} />
          ))}
          {!lobby.members.length && <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-fg-3 sm:col-span-2">Nobody here yet. Join and others see you right away.</div>}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {inThis ? (
            <>
              <Button variant={seat?.ready ? "secondary" : "primary"} icon={<Check className="size-4" />} disabled={busy} onClick={() => void setReady(!seat?.ready)}>
                {seat?.ready ? "Not ready" : "Ready"}
              </Button>
              {you?.canStart && (
                <Button variant="secondary" icon={<Power className="size-4" />} disabled={busy || !lobby.targetServerId} title={lobby.targetServerId ? undefined : "Pick the lobby's server first"} onClick={() => void startFromLobby()}>
                  Start server for everyone
                </Button>
              )}
              {target && (
                <Button variant="secondary" icon={<Play className="size-4 fill-current" />} onClick={() => playServer(target)}>
                  Join {target.name}
                </Button>
              )}
              <div className="flex-1" />
              <Button variant="ghost" icon={<DoorOpen className="size-4" />} onClick={() => void leaveLobby()}>
                Leave lobby
              </Button>
            </>
          ) : you?.canJoin !== false ? (
            <Button variant="primary" icon={<Users className="size-4" />} loading={busy} disabled={lobby.members.length >= lobby.capacity} onClick={() => void joinLobby(guild.id, lobby.id)}>
              {lobby.members.length >= lobby.capacity ? "Lobby full" : inGuild ? "Switch to this lobby" : "Join lobby"}
            </Button>
          ) : (
            <span className="text-[12.5px] text-fg-3">Your roles don't include joining lobbies (lobby.join).</span>
          )}
        </div>
      </section>

      {lobby.channelId && (
        <section className="flex w-[380px] shrink-0 flex-col border-l border-line">
          <ChatRoom key={lobby.id} guild={guild} channel={lobbyChannel(lobby.id)} title={`${lobby.name} chat`} members={false} readOnly={inThis ? undefined : "Join the lobby to chat here."} />
        </section>
      )}
    </div>
  );
}
