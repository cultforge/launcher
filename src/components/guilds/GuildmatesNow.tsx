import { useEffect, useMemo } from "react";
import { DoorOpen, Gamepad2, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { guildmates, type Mate } from "@/lib/guildmates";
import { useNow } from "@/lib/hooks";
import { skipWhileBusy } from "@/lib/timeout";
import { useGuilds } from "@/stores/guilds";
import { isFresh, loadGuildLive, rawServerId, useActivity } from "@/stores/guildsActivity";
import { loadLobbies, useRooms } from "@/stores/guildRooms";
import { go } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

const REFRESH_MS = 60_000;

/**
 * Guildmates' activity, live: live-share frames, lobby frames and presence frames update the
 * stores; a slow poll catches servers whose room isn't joined yet. Empty while "Share what
 * you're playing" is off: sharing goes both ways.
 */
export function useGuildmates(): Mate[] {
  const meId = useSocial((s) => s.me.id);
  const friends = useSocial((s) => s.friends);
  const guilds = useGuilds((s) => s.guilds);
  const members = useGuilds((s) => s.members);
  const releases = useGuilds((s) => s.releases);
  const live = useActivity((s) => s.live);
  const lobbies = useRooms((s) => s.lobbies);
  const servers = useServers((s) => s.servers);
  const share = useUi((s) => s.prefs.shareActivity);
  const now = useNow(15_000);
  const guildKey = guilds.map((g) => g.id).join(",");

  useEffect(() => {
    if (!share || !guildKey) return;
    const ids = guildKey.split(",");
    const tick = skipWhileBusy(() => Promise.all(ids.flatMap((id) => [loadGuildLive(id), loadLobbies(id)])));
    void tick();
    const timer = window.setInterval(() => {
      if (!document.hidden) void tick();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [share, guildKey]);

  return useMemo(() => {
    if (!share || !meId) return [];
    const byServer: Record<string, { name: string; build?: string }> = {};
    for (const s of servers) {
      if (s.scope !== "guild") continue;
      const r = releases.find((x) => x.id === s.releaseId);
      byServer[rawServerId(s.id)] = { name: s.name, build: r ? `${r.name} ${r.version}` : undefined };
    }
    return guildmates({
      meId,
      guilds,
      members,
      live: Object.values(live).flatMap((l) => (isFresh(l, now) && l.status !== "offline" ? [l] : [])),
      lobbies,
      servers: byServer,
      online: new Set(friends.filter((f) => f.presence !== "offline").map((f) => f.id)),
    });
  }, [share, meId, friends, guilds, members, releases, live, lobbies, servers, now]);
}

/** One line for what a guildmate is doing. */
export function mateLine(m: Mate): string {
  if (m.status === "playing") return `Playing on ${m.where}${m.build ? ` · ${m.build}` : ""}${m.dimension && m.dimension !== "overworld" ? ` · in the ${m.dimension.replace(/^the_/, "").replace(/_/g, " ")}` : ""}`;
  if (m.status === "lobby") return `In the ${m.where} lobby${m.ready ? " · ready" : ""}`;
  return "Online";
}

const ICON = { playing: <Gamepad2 />, lobby: <DoorOpen />, online: null };

/** Space card: what people you share a guild with are doing right now. */
export function GuildmatesNow({ className }: { className?: string }) {
  const mates = useGuildmates();
  const share = useUi((s) => s.prefs.shareActivity);
  const inGuild = useGuilds((s) => s.guilds.length > 0);
  const now = useNow(30_000);
  if (!inGuild) return null;
  return (
    <div className={cn("rounded-2xl border border-line bg-ink-1 p-4", className)}>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">
        <Users className="size-3.5" /> Guildmates now
        {mates.length > 0 && <span className="ml-auto font-normal normal-case tracking-normal text-fg-4">{mates.length} active</span>}
      </div>
      {!share ? (
        <div className="mt-2 space-y-2.5 text-[12.5px] text-fg-3">
          <p>You don't share what you play, so guildmates' activity stays hidden here too.</p>
          <Button size="xs" variant="secondary" onClick={() => useUi.getState().setPref("shareActivity", true)}>
            Share and show
          </Button>
        </div>
      ) : mates.length ? (
        <ul className="mt-3 space-y-1">
          {mates.map((m) => (
            <li key={m.userId}>
              <button type="button" onClick={() => go({ to: "space", userId: m.userId })} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-white/[0.03]">
                <Avatar name={m.name} hue={m.hue} src={m.avatar} size={30} presence={m.status === "playing" ? "playing" : "online"} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-[13px] font-medium">{m.name}</span>
                    <span className="truncate text-[11px] text-fg-4">{m.guilds.join(", ")}</span>
                  </span>
                  <span className={cn("flex items-center gap-1.5 truncate text-[12px] [&>svg]:size-3 [&>svg]:shrink-0", m.status === "online" ? "text-fg-3" : "text-accent")}>
                    {ICON[m.status]}
                    <span className="truncate">{mateLine(m)}</span>
                  </span>
                </span>
                {m.since && m.status === "lobby" && <span className="shrink-0 text-[11px] text-fg-4">{ago(m.since, now)}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[12.5px] text-fg-3">Nobody from your guilds is on a guild server, in a lobby or online right now.</p>
      )}
    </div>
  );
}

/** On a guildmate's Space: what they're doing now, when it's something. */
export function MateStatus({ userId }: { userId: string }) {
  const m = useGuildmates().find((x) => x.userId === userId);
  if (!m) return null;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] [&>svg]:size-3.5 [&>svg]:shrink-0", m.status === "online" ? "border-line-2 text-fg-2" : "border-accent/40 text-accent")}>
      {ICON[m.status]}
      <span className="truncate">{mateLine(m)}</span>
    </span>
  );
}
