import { Medal, Pickaxe } from "lucide-react";
import { Switch } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { formatStat, loadGameStats, loadGuildGameStats, setStatsPublic, STAT_LABELS, useGameStats, useLiveStats, type StatKey } from "@/stores/gameStats";
import { useSocial } from "@/stores/social";

const SHOWN: StatKey[] = ["playtime_seconds", "blocks_mined", "mob_kills", "deaths", "items_crafted", "distance_m"];

const Head = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">
    <Pickaxe className="size-3.5" /> {children}
  </div>
);

/** A player's Minecraft stats from guild servers, as CultForge stores them. `userId` "me" for your own. */
export function GameStatsCard({ userId, name, className }: { userId: string; name?: string; className?: string }) {
  const s = useGameStats((st) => st.profiles[userId]);
  const mine = userId === "me";
  const meId = useSocial((st) => st.me.id);
  // Refreshes on its own: every minute, and when you (or they) join or leave a guild server.
  useLiveStats(userId, () => loadGameStats(userId), mine ? meId || undefined : userId);
  const now = useNow(30_000);
  if (s === undefined || s === null) return null; // loading, or a server without synced stats
  if (!s.visible) {
    return (
      <div className={cn("rounded-2xl border border-line bg-ink-1 p-4", className)}>
        <Head>Guild server stats</Head>
        <p className="mt-2 text-[12.5px] text-fg-3">{name ?? "This player"} shares their Minecraft stats with their guildmates only.</p>
      </div>
    );
  }
  const empty = !s.servers.length && !s.unlocks.length;
  return (
    <div className={cn("rounded-2xl border border-line bg-ink-1 p-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <Head>Guild server stats</Head>
        {s.updatedAt ? <span className="text-[11px] text-fg-4">updated {ago(s.updatedAt, now)}</span> : null}
      </div>
      {empty ? (
        <p className="mt-2 text-[12.5px] text-fg-3">
          {!s.linked
            ? mine
              ? "Link your Minecraft account in a guild to see your stats from its servers here."
              : `${name ?? "This player"} hasn't linked a Minecraft account in a guild yet.`
            : "Nothing yet. Stats show up after playing on a guild server that a CultAgent hosts."}
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2.5">
            {SHOWN.map((k) => (
              <div key={k}>
                <div className="text-[15px] font-semibold leading-tight tabular">{formatStat(k, s.totals[k])}</div>
                <div className="text-[11px] text-fg-4">{STAT_LABELS[k]}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3 text-[12px] text-fg-2">
            <Medal className="size-3.5 text-accent" />
            <span className="tabular">{s.counts.advancements} advancements</span>
            <span className="tabular">{s.counts.missions} missions</span>
          </div>
          {s.unlocks.length > 0 && (
            <ul className="mt-2 space-y-1">
              {s.unlocks.slice(0, 4).map((u) => (
                <li key={`${u.kind}:${u.key}`} className="flex items-baseline gap-2 text-[12px]">
                  <span className="min-w-0 flex-1 truncate text-fg-2">{u.title || u.key.replace(/^minecraft:/, "").replace(/[/_]/g, " ")}</span>
                  <span className="shrink-0 text-[11px] text-fg-4">{u.unlockedAt ? ago(u.unlockedAt, now) : ""}</span>
                </li>
              ))}
            </ul>
          )}
          {s.servers.length > 1 && <p className="mt-2 text-[11px] text-fg-4">Totals across {s.servers.length} guild servers.</p>}
        </>
      )}
      {mine && (
        <div className="mt-3 flex items-center gap-3 border-t border-line pt-3 text-[12px] text-fg-3">
          <span className="flex-1">{s.public ? "Everyone can see these" : "Only you and your guildmates can see these"}</span>
          <Switch checked={s.public} onChange={(v) => void setStatsPublic(v)} label="Show my guild server stats to everyone" />
        </div>
      )}
    </div>
  );
}

/** Players on this guild's servers, from the guild's CultAgent hosts (needs guild.stats.view or guild.edit). A row opens the player. */
export function GuildGameStatsCard({ guildId, className, onPick }: { guildId: string; className?: string; onPick?: (p: { name: string; uuid?: string; userId?: string }) => void }) {
  const g = useGameStats((st) => st.guilds[guildId]);
  useLiveStats(guildId, () => loadGuildGameStats(guildId));
  if (!g || !g.players.length) return null;
  return (
    <div className={cn("rounded-2xl border border-line bg-ink-1 p-4", className)}>
      <Head>Player stats on guild servers</Head>
      <div className="mt-3 grid max-h-[420px] grid-cols-[1fr_repeat(4,minmax(72px,auto))] gap-x-4 gap-y-1.5 overflow-y-auto text-[12.5px]">
        <span className="text-[11px] text-fg-4">Player</span>
        <span className="text-right text-[11px] text-fg-4">Playtime</span>
        <span className="text-right text-[11px] text-fg-4">Mined</span>
        <span className="text-right text-[11px] text-fg-4">Mobs</span>
        <span className="text-right text-[11px] text-fg-4">Advancements</span>
        {g.players.map((p) => (
          <div key={p.uuid} className="contents">
            {onPick ? (
              <button type="button" onClick={() => onPick({ name: p.mcName ?? p.name, uuid: p.uuid, userId: p.userId })} className="truncate text-left text-fg-2 hover:text-accent" title={`Everything about ${p.name}`}>
                {p.name}
              </button>
            ) : (
              <span className="truncate text-fg-2">{p.name}</span>
            )}
            <span className="text-right tabular">{formatStat("playtime_seconds", p.totals.playtime_seconds)}</span>
            <span className="text-right tabular">{formatStat("blocks_mined", p.totals.blocks_mined)}</span>
            <span className="text-right tabular">{formatStat("mob_kills", p.totals.mob_kills)}</span>
            <span className="text-right tabular">{p.advancements}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
