import { useEffect, useState } from "react";
import { ChevronDown, Copy, Play, Server as ServerIcon, Settings2, ShieldCheck, TriangleExclamationPoint } from "lucide-react";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { PingBars } from "@/components/ui/Charts";
import { Card, Chip, Empty } from "@/components/ui/kit";
import type { Guild, Server } from "@/data/types";
import { copy, playServer } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { freshLive, loadGuildLive, rawServerId, useActivity } from "@/stores/guildsActivity";
import { checkServer, loadServerRecs, plainDescription, serverImage, useManage } from "@/stores/guildsManage";
import { useServers } from "@/stores/servers";
import { loadLobbies } from "@/stores/guildRooms";
import { GuildGameStatsCard } from "@/components/standing/GameStats";
import { GameLog, LiveSummary, Roster } from "./GameLog";
import { GuildStart } from "./GuildStart";
import { JoinLobbyButton } from "./GuildLobby";
import { PlayerSheet, type PlayerPick } from "./PlayerSheet";

/** What the guild server says it takes to join, and whether this PC has it. */
function JoinNeeds({ server }: { server: Server }) {
  const check = useManage((s) => s.checks[server.id]);
  const build = useApp((s) => s.builds.find((b) => b.id === server.buildId));
  const release = useGuilds((s) => s.releases.find((r) => r.id === server.releaseId));
  // Keyed on the server and the build we have, not on every ping tick.
  const sid = server.id;
  const have = `${build?.id ?? ""}@${build?.releaseVersion ?? ""}`;
  useEffect(() => {
    const s = useServers.getState().servers.find((x) => x.id === sid);
    if (s) void checkServer(s);
  }, [sid, have]);
  const need = check?.requiredBuild || (release ? `${release.name} ${release.version}` : `${server.loader} ${server.mc}`);
  const problems = check ? [...check.missing.map((m) => `missing ${m}`), ...check.mismatched.map((m) => `wrong version of ${m}`)] : [];
  return (
    <div className="min-w-0 text-[12px]">
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">To join</div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-fg-2">
        <span className="truncate">{need}</span>
        {check?.canJoin ? (
          <span className="flex items-center gap-1 text-ok">
            <ShieldCheck className="size-3.5" /> ready
          </span>
        ) : build && problems.length ? (
          <span className="text-warn">· {problems.length} to fix</span>
        ) : build ? (
          <span className="text-ok">· you have it</span>
        ) : (
          <span className="text-warn">· not installed</span>
        )}
      </div>
      {build && problems.length > 0 && <div className="mt-1 line-clamp-2 text-[11.5px] text-fg-3">{problems.slice(0, 4).join(", ")}{problems.length > 4 ? ` and ${problems.length - 4} more` : ""}</div>}
      {check && !check.canJoin && check.message && !problems.length && build && <div className="mt-1 text-[11.5px] text-fg-3">{check.message}</div>}
    </div>
  );
}

function GuildServerCard({ server, guild, onManage, onPick }: { server: Server; guild: Guild; onManage?: () => void; onPick: (p: PlayerPick) => void }) {
  const [open, setOpen] = useState(false);
  const rec = useManage((s) => s.servers[guild.id]?.find((x) => x.id === rawServerId(server.id) || x.id === server.id));
  const build = useApp((s) => s.builds.find((b) => b.id === server.buildId));
  const live = useActivity((s) => s.live[rawServerId(server.id)]);
  const hasLive = !!freshLive(server);
  const offline = server.status === "offline";
  const icon = rec ? serverImage(guild.id, rec, "icon") : undefined;
  const cover = rec ? serverImage(guild.id, rec, "cover") : undefined;
  const tunnel = rec?.tunnel;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-stretch">
        <Cover hues={[server.hue, (server.hue + 60) % 360]} seed={server.id} className="w-[132px] shrink-0" markClassName="h-[70%] right-[12%]" mark={!cover && !icon} fade={false}>
          {cover && <img src={cover} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="absolute inset-0 size-full object-cover opacity-70" />}
          {icon && (
            <div className="grid h-full place-items-center">
              <img src={icon} alt="" draggable={false} onError={(e) => e.currentTarget.remove()} className="size-14 rounded-xl object-cover ring-1 ring-white/20" />
            </div>
          )}
        </Cover>
        <div className="min-w-0 flex-1 p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[15px] font-semibold">{server.name}</span>
                {!hasLive && (
                  <span className={cn("flex items-center gap-1.5 text-[11.5px]", offline ? "text-fg-4" : server.status === "starting" ? "text-warn" : "text-ok")}>
                    <span className={cn("size-1.5 rounded-full", offline ? "bg-fg-4" : server.status === "starting" ? "bg-warn" : "bg-ok")} />
                    {offline ? "Offline" : server.status === "starting" ? "Maintenance" : `${server.players}${server.max ? ` / ${server.max}` : ""} online`}
                  </span>
                )}
                {tunnel && (
                  <Chip className="h-5" tone="info">
                    Tunnel
                  </Chip>
                )}
              </div>
              <button type="button" onClick={() => copy(server.address, "Address copied")} className="mt-0.5 flex items-center gap-1.5 font-mono text-[11.5px] text-fg-3 hover:text-fg-2" title="Copy address">
                {server.address} <Copy className="size-3" />
              </button>
              {server.motd && <div className="mt-1 line-clamp-1 text-[12.5px] text-fg-3">{plainDescription(server.motd)}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {!offline && (
                <span className="flex items-center gap-1.5 text-[11.5px] text-fg-3 tabular">
                  <PingBars ping={server.ping} /> {server.ping ? `${server.ping} ms` : ""}
                </span>
              )}
              {onManage && (
                <Button size="sm" variant="ghost" icon={<Settings2 className="size-3.5" />} onClick={onManage} aria-label={`Manage ${server.name}`} />
              )}
              <GuildStart server={server} />
              <JoinLobbyButton guild={guild} serverId={rawServerId(server.id)} size="sm" />
              <Button size="md" variant={build && !offline ? "primary" : "secondary"} disabled={offline} icon={<Play className="size-3.5 fill-current" />} onClick={() => playServer(server)}>
                {build ? "Join" : "Get"}
              </Button>
            </div>
          </div>
          <LiveSummary server={server} className="mt-3" />
          {hasLive && live && live.players.length > 0 && (
            <div className="mt-2.5">
              <Roster server={server} onPick={onPick} />
            </div>
          )}
          <div className="mt-3 flex items-end justify-between gap-4">
            <JoinNeeds server={server} />
            {hasLive && (
              <button type="button" onClick={() => setOpen((o) => !o)} className="flex shrink-0 items-center gap-1 text-[12px] text-fg-3 hover:text-fg" aria-expanded={open}>
                Recent activity <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
              </button>
            )}
          </div>
          {!hasLive && !offline && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-fg-4">
              <TriangleExclamationPoint className="size-3" /> No live share from this server; status comes from a ping.
            </div>
          )}
        </div>
      </div>
      {open && (
        <div className="border-t border-line p-2">
          <GameLog guild={guild} serverId={rawServerId(server.id)} compact title="On this server" />
        </div>
      )}
    </Card>
  );
}

/** Guild servers with their live share, join requirements and the game log. */
export function GuildServersTab({ guild, onManage }: { guild: Guild; onManage?: () => void }) {
  const all = useServers((s) => s.servers);
  const servers = all.filter((s) => s.guildId === guild.id);
  const [picked, setPicked] = useState<PlayerPick | null>(null);
  useEffect(() => {
    void loadServerRecs(guild.id);
    void loadGuildLive(guild.id);
    void loadLobbies(guild.id);
  }, [guild.id]);
  return (
    <div className="mx-auto max-w-[1180px] space-y-5 px-6 py-6">
      <header className="flex items-center gap-2.5">
        <ServerIcon className="size-[18px] text-fg-3" />
        <span className="text-[16px] font-semibold tracking-tight">Servers</span>
        <span className="truncate text-[12.5px] text-fg-3">The guild checks your build and hands you the right address</span>
      </header>
      <div className="space-y-3">
        {servers.map((s) => (
          <GuildServerCard key={s.id} server={s} guild={guild} onManage={onManage} onPick={setPicked} />
        ))}
        {!servers.length && (
          <Card>
            <Empty icon={<ServerIcon className="size-5" />} title="No guild servers yet" body={onManage ? "Add one from Manage → Servers." : undefined} />
          </Card>
        )}
      </div>
      <GuildGameStatsCard guildId={guild.id} onPick={setPicked} />
      {servers.length > 0 && <GameLog guild={guild} />}
      <PlayerSheet guild={guild} player={picked} onClose={() => setPicked(null)} />
    </div>
  );
}
