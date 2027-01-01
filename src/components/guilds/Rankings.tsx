/** Ranking boards: this guild, players worldwide, guilds worldwide. Scores come from verified servers. */
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, RefreshCw } from "lucide-react";
import { MotionIcon } from "@/components/ui/MotionIcon";
import { avatarUrl, hueFor } from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { TierChip } from "@/components/standing/Standing";
import { Button, IconButton } from "@/components/ui/Button";
import { Avatar, Card, Empty, Glyph, Segmented } from "@/components/ui/kit";
import type { Guild } from "@/data/types";
import { cn } from "@/lib/cn";
import { go } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { fetchBoard, type Board, type GuildRankRow, type RankingRow } from "@/stores/standing";

const MEDAL = ["#ffd65c", "#dfe6ef", "#e7a56d"];

export function Rankings({ guild }: { guild: Guild }) {
  const [kind, setKind] = useState<Board["kind"]>("guild");
  const [rows, setRows] = useState<(RankingRow | GuildRankRow)[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const meId = useSocial((s) => s.me.id);
  const guildId = guild.id;
  const load = useCallback(() => (native ? fetchBoard(kind === "guild" ? { kind, guildId } : { kind }) : Promise.resolve([])), [kind, guildId]);

  useEffect(() => {
    let live = true;
    setRows(null);
    setError(null);
    load().then(
      (r) => live && setRows(r),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [load, attempt]);

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <Segmented
          size="sm"
          value={kind}
          onChange={setKind}
          options={[
            { value: "guild", label: guild.name },
            { value: "players", label: "World players" },
            { value: "guilds", label: "World guilds" },
          ]}
        />
        <div className="flex-1" />
        {kind !== "guild" && <MotionIcon name="dragon" size={32} />}
        <IconButton label="Refresh" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          <RefreshCw className={cn("size-4", !rows && !error && "animate-spin")} />
        </IconButton>
      </div>
      <Card className="divide-y divide-line overflow-hidden">
        {error ? (
          <Empty title="Rankings couldn't load" body={error} action={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} />
        ) : !rows ? (
          <div className="px-4 py-10 text-center text-[12.5px] text-fg-3">Loading rankings…</div>
        ) : !rows.length ? (
          <Empty art={<MotionIcon name="dragon" size={88} />} title="Nobody is ranked yet" body="Scores come from playing on a verified guild's server that runs CultAgent." />
        ) : (
          rows.map((r) => {
            const player = "userId" in r ? r : null;
            const mine = player ? player.userId === meId : "guildId" in r && r.guildId === guildId;
            const body = (
              <>
                <span className="w-8 text-right text-[13px] font-semibold tabular" style={{ color: MEDAL[r.rank - 1] ?? "var(--color-fg-3)" }}>
                  {r.rank}
                </span>
                {player ? <Avatar name={r.name} hue={hueFor(player.userId)} src={native ? avatarUrl(player.userId) : undefined} size={30} /> : <Glyph name={r.name} hue={hueFor((r as GuildRankRow).guildId)} size={30} />}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                    {r.name}
                    {!player && (r as GuildRankRow).verified && <BadgeCheck className="size-3.5 text-accent" aria-label="Verified" />}
                    {mine && <span className="text-fg-3">{player ? "(you)" : "(this guild)"}</span>}
                  </span>
                  {player && player.handle && <span className="block truncate text-[11.5px] text-fg-4">@{player.handle}</span>}
                </span>
                <TierChip tier={r.tier} className="h-5 px-1.5 text-[10.5px]" />
                <span className="w-20 text-right text-[12.5px] tabular">{Math.round(r.score).toLocaleString()}</span>
              </>
            );
            const cls = cn("flex w-full items-center gap-4 px-4 py-2.5 text-left", mine && "bg-accent/[0.06]");
            return player ? (
              <button key={player.userId} type="button" onClick={() => go({ to: "space", userId: player.userId === meId ? undefined : player.userId })} className={cn(cls, "hover:bg-white/[0.03]")}>
                {body}
              </button>
            ) : (
              <div key={(r as GuildRankRow).guildId} className={cls}>
                {body}
              </div>
            );
          })
        )}
      </Card>
    </>
  );
}
