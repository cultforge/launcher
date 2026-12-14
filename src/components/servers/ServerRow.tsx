import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Copy, Play, Settings2, Star, Trash } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Meter, PingBars, Sparkline } from "@/components/ui/Charts";
import { Chip, Dot, Glyph } from "@/components/ui/kit";
import type { Server } from "@/data/types";
import { copy, playServer } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { LOADER_LABEL } from "@/lib/format";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { useServers } from "@/stores/servers";
import { useSession } from "@/stores/session";
import { GuildStart } from "@/components/guilds/GuildStart";
import { LiveStrip } from "./LiveShare";

/**
 * One server in the list. Personal servers (yours) get Manage and their live
 * share; discovered community servers (Public) show their public live share
 * and can't be starred or removed.
 */
export function ServerRow({ server, onManage, discovered }: { server: Server; onManage?: () => void; discovered?: boolean }) {
  const [open, setOpen] = useState(false);
  const build = useApp((s) => s.builds.find((b) => b.id === server.buildId));
  const release = useGuilds((s) => s.releases.find((r) => r.id === server.releaseId));
  const guild = useGuilds((s) => s.guilds.find((g) => g.id === server.guildId));
  const toggleFavorite = useServers((s) => s.toggleFavorite);
  const remove = useServers((s) => s.remove);
  const sessionServer = useSession((s) => (s.phase !== "idle" ? s.server : null));
  const offline = server.status === "offline";
  const here = sessionServer === server.name;
  const mine = server.scope === "personal";
  const live = mine || !!discovered;

  let ready: { tone: "ok" | "warn" | "neutral"; label: string };
  if (build) ready = build.status === "ready" || build.status === "update" ? { tone: "ok", label: build.name } : { tone: "warn", label: `${build.name} · ${build.status}` };
  else if (release) ready = { tone: "warn", label: `Needs ${release.name}` };
  else ready = { tone: "neutral", label: `${LOADER_LABEL[server.loader]} ${server.mc}` };

  return (
    <div className={cn("rounded-2xl border transition-colors", open ? "border-line-2 bg-ink-1" : "border-line bg-ink-1/60 hover:border-line-2")}>
      <div className="flex cursor-default items-center gap-4 px-4 py-3" onClick={() => setOpen((o) => !o)}>
        <Glyph name={server.name} hue={server.hue} size={42} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14px] font-semibold">{server.name}</span>
            {guild && <Chip className="h-5">{guild.tag}</Chip>}
            {server.status === "starting" && (
              <Chip tone="warn" className="h-5">
                Starting
              </Chip>
            )}
            {here && (
              <Chip tone="ok" className="h-5">
                You're here
              </Chip>
            )}
          </div>
          <div className="truncate text-[12px] text-fg-3">{server.motd}</div>
        </div>
        <div className="hidden w-[180px] lg:block">
          <div className="flex items-center gap-1.5 text-[12px]">
            <Dot tone={ready.tone} />
            <span className={cn("truncate", ready.tone === "ok" ? "text-fg-2" : ready.tone === "warn" ? "text-warn" : "text-fg-3")}>{ready.label}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-fg-4">
            {LOADER_LABEL[server.loader]} {server.mc}
          </div>
        </div>
        <div className="w-[110px]">
          <div className="text-right text-[12px] tabular">
            <span className={offline ? "text-fg-4" : "text-fg"}>{offline ? "Offline" : server.players}</span>
            {!offline && <span className="text-fg-4"> / {server.max}</span>}
          </div>
          <Meter value={offline ? 0 : server.players} max={server.max} className="mt-1.5" />
        </div>
        <div className="flex w-[72px] items-center justify-end gap-2 text-[12px] text-fg-3 tabular">
          <PingBars ping={server.ping} offline={offline} />
          {!offline && <span>{server.ping}</span>}
        </div>
        {discovered ? (
          <span className="size-7.5" />
        ) : (
          <IconButton
            label={server.favorite ? "Unfavorite" : "Favorite"}
            size="sm"
            className={server.favorite ? "text-accent" : ""}
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(server.id);
            }}
          >
            <Star className={cn("size-4", server.favorite && "fill-current")} />
          </IconButton>
        )}
        <Button
          size="sm"
          variant={build && !offline ? "primary" : "secondary"}
          disabled={offline || here}
          icon={<Play className="size-3.5 fill-current" />}
          onClick={(e) => {
            e.stopPropagation();
            playServer(server);
          }}
          className="w-[84px]"
        >
          {build ? "Play" : release ? "Get" : "Join"}
        </Button>
        <ChevronDown className={cn("size-4 text-fg-4 transition-transform", open && "rotate-180")} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid grid-cols-3 gap-6 border-t border-line px-4 py-4 text-[12.5px]">
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Address</div>
                <button type="button" onClick={() => copy(server.address, "Address copied")} className="flex items-center gap-2 font-mono text-fg-2 hover:text-fg">
                  {server.address} <Copy className="size-3" />
                </button>
                <div className="mt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Region</div>
                <div className="text-fg-2">{server.region}</div>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Players, last 2 hours</div>
                <Sparkline data={server.history} width={240} height={44} tone={offline ? "fg" : "accent"} />
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">To join</div>
                <div className="text-fg-2">
                  {release ? `${release.name} ${release.version}` : `${LOADER_LABEL[server.loader]} ${server.mc}`}
                  {build ? <span className="text-ok"> · you have it</span> : release ? <span className="text-warn"> · not installed</span> : null}
                </div>
                {server.scope === "guild" && <GuildStart server={server} className="mt-2" />}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {server.tags.map((t) => (
                    <Chip key={t}>{t}</Chip>
                  ))}
                </div>
                {mine && (
                  <div className="mt-3 flex items-center gap-1.5">
                    {onManage && (
                      <Button size="xs" variant="outline" icon={<Settings2 className="size-3" />} onClick={onManage}>
                        Manage
                      </Button>
                    )}
                    <Button size="xs" variant="ghost" className="text-bad hover:text-bad" icon={<Trash className="size-3" />} onClick={() => remove(server.id)}>
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            </div>
            {live && (
              <div className="border-t border-line px-4 py-3.5">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Live</div>
                <LiveStrip server={server} owner={mine} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
