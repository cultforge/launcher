import { useEffect } from "react";
import { Eye } from "lucide-react";
import { Spinner } from "@/components/ui/Button";
import { Chip } from "@/components/ui/kit";
import type { Guild } from "@/data/types";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { liveRows, sessionRows } from "@/lib/playerStats";
import { formatStat, loadGameStats, STAT_LABELS, useGameStats, type StatKey, type Unlock } from "@/stores/gameStats";
import { isFresh, rawServerId, useActivity, type GameEvent } from "@/stores/guildsActivity";
import { useServers } from "@/stores/servers";
import { RelTime, StatusPill } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { EventLine } from "./GameLog";

/** Who to show: a Minecraft player seen on the guild's servers (live roster or synced stats). */
export interface PlayerPick {
  name: string;
  uuid?: string;
  userId?: string;
}

const STAT_KEYS = Object.keys(STAT_LABELS) as StatKey[];
const same = (a: { uuid?: string; name: string }, b: PlayerPick) => (a.uuid && b.uuid ? a.uuid === b.uuid : a.name.toLowerCase() === b.name.toLowerCase());
const unlockName = (u: Unlock) => u.title || u.key.replace(/^minecraft:/, "").replace(/[/_]/g, " ");

/**
 * Everything the guild's servers report about one player: live state and this session from the
 * live share, synced totals and unlocks, and their recent game-log lines. Each part shows exactly
 * what the API gave this viewer: staff (`visibility: "full"`) also get coordinates; members get the
 * public view, and the totals table only with `guild.stats.view` / `guild.edit`.
 */
export function PlayerSheet({ guild, player, onClose }: { guild: Guild; player: PlayerPick | null; onClose: () => void }) {
  const lives = useActivity((s) => s.live);
  const feeds = useActivity((s) => s.feeds);
  const servers = useServers((s) => s.servers);
  const guildStats = useGameStats((s) => s.guilds[guild.id]);
  const profile = useGameStats((s) => (player?.userId ? s.profiles[player.userId] : undefined));
  const now = useNow(15_000);
  const userId = player?.userId;
  useEffect(() => {
    if (userId) void loadGameStats(userId);
  }, [userId]);

  const onLive = player ? Object.values(lives).find((l) => isFresh(l, now) && l.guildId === guild.id && l.status !== "offline" && l.players.some((p) => same(p, player))) : undefined;
  const live = onLive && player ? onLive.players.find((p) => same(p, player)) : undefined;
  const serverName = onLive ? servers.find((s) => rawServerId(s.id) === onLive.serverId)?.name : undefined;
  const synced = player ? guildStats?.players.find((p) => (player.uuid ? p.uuid === player.uuid : p.mcName?.toLowerCase() === player.name.toLowerCase())) : undefined;
  const uuid = player?.uuid ?? synced?.uuid;
  const staff = onLive?.visibility === "full";

  const events: GameEvent[] = [];
  if (player) {
    const seen = new Set<string>();
    for (const e of [...Object.values(lives).flatMap((l) => (l && l.guildId === guild.id ? l.events : [])), ...Object.values(feeds).flatMap((f) => (f.key.startsWith(`${guild.id}|`) ? f.events : []))]) {
      if (seen.has(e.id) || !(uuid && e.uuid ? e.uuid === uuid : e.player.toLowerCase() === player.name.toLowerCase())) continue;
      seen.add(e.id);
      events.push(e);
    }
    events.sort((a, b) => b.at - a.at);
  }
  const unlocks: Unlock[] = profile?.visible ? profile.unlocks : (guildStats?.recent ?? []).filter((u) => uuid && u.uuid === uuid);
  const lr = live ? liveRows(live, staff ? "full" : "public") : [];
  const sr = sessionRows(live?.session);

  return (
    <DetailDrawer
      open={!!player}
      onClose={onClose}
      label={player ? `${player.name} on ${guild.name}'s servers` : "Player"}
      header={
        player && (
          <EntityHeader
            lead={
              <img
                src={`https://mc-heads.net/avatar/${encodeURIComponent(uuid || player.name)}/40`}
                alt=""
                draggable={false}
                onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                className="size-10 shrink-0 rounded-lg bg-ink-3 [image-rendering:pixelated]"
              />
            }
            title={synced?.name && synced.name !== player.name ? `${synced.name} (${player.name})` : player.name}
            status={<StatusPill tone={live ? "accent" : "neutral"}>{live ? `Playing on ${serverName ?? "a guild server"}` : "Not on a guild server"}</StatusPill>}
            sub={
              staff ? (
                <Chip tone="info" className="h-5" icon={<Eye className="size-3" />}>
                  Staff view
                </Chip>
              ) : undefined
            }
            id={uuid}
          />
        )
      }
    >
      {player && (
        <>
          <SubHeading right={onLive ? <span className="text-[11px] text-fg-4">updated {ago(onLive.at, now)}</span> : undefined}>Right now</SubHeading>
          {live ? (
            <>
              <PropertyList items={[["Server", serverName ?? ""], ...lr, live.seenAt ? ["Last seen", <RelTime key="s" at={live.seenAt} />] : null]} />
              {!staff && <p className="mt-2 text-[11.5px] text-fg-4">Coordinates are shown to guild staff only.</p>}
            </>
          ) : (
            <p className="rounded-md border border-line px-3 py-3 text-[12px] text-fg-3">{player.name} isn't on any of the guild's servers right now.</p>
          )}

          {sr.length > 0 && (
            <>
              <SubHeading>This session</SubHeading>
              <PropertyList items={sr} />
            </>
          )}

          <SubHeading right={guildStats === undefined ? <Spinner className="size-3.5 text-fg-3" /> : undefined}>On the guild's servers</SubHeading>
          {synced ? (
            <PropertyList
              items={[
                ...STAT_KEYS.map((k): [string, string] => [STAT_LABELS[k], formatStat(k, synced.totals[k])]),
                ["Advancements", synced.advancements.toLocaleString()],
                ["Missions", synced.missions.toLocaleString()],
                ["Achievements", synced.achievements.toLocaleString()],
                ["Servers played", String(synced.servers)],
              ]}
            />
          ) : profile?.visible && profile.servers.length ? (
            <PropertyList items={[...STAT_KEYS.map((k): [string, string] => [STAT_LABELS[k], formatStat(k, profile.totals[k])]), ["Advancements", profile.counts.advancements.toLocaleString()], ["Missions", profile.counts.missions.toLocaleString()]]} />
          ) : (
            <p className="rounded-md border border-line px-3 py-3 text-[12px] text-fg-3">
              {guildStats === null && !profile?.visible
                ? "Totals for every player need the guild's stats permission. Your own and your guildmates' show on their Space."
                : "No synced totals yet. They arrive a few minutes after playing on a server a CultAgent hosts."}
            </p>
          )}

          {unlocks.length > 0 && (
            <>
              <SubHeading right={<span className="text-[11px] text-fg-4">{unlocks.length}</span>}>Advancements and unlocks</SubHeading>
              <ul className="space-y-1">
                {unlocks.slice(0, 40).map((u) => (
                  <li key={`${u.kind}:${u.key}`} className="flex items-baseline gap-2 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate text-fg-2">{unlockName(u)}</span>
                    {u.kind !== "advancement" && <span className="shrink-0 text-[10.5px] text-fg-4">{u.kind}</span>}
                    <span className="shrink-0 text-[11px] text-fg-4">{u.unlockedAt ? ago(u.unlockedAt, now) : ""}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {events.length > 0 && (
            <>
              <SubHeading>On the game log</SubHeading>
              <ol className="-mx-3">
                {events.slice(0, 12).map((e) => (
                  <EventLine key={e.id} e={e} staff={staff} dense />
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </DetailDrawer>
  );
}
