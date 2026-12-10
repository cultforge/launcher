import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ExternalLink, Megaphone, Newspaper, RefreshCw, Shield, Wrench, X } from "lucide-react";
import { create } from "zustand";
import { openLink, RichText } from "@/components/guilds/RichText";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, Chip, Segmented } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useGuilds } from "@/stores/guilds";
import { useLauncherUpdate } from "@/stores/launcherUpdate";
import { go } from "@/stores/nav";
import { appliesTo, isBannerWorthy, useCfNews, useNews, type FeedCard, type HotUpdate, type NewsItem } from "@/stores/news";
import { useSocial } from "@/stores/social";

/** Which update record is open in the detail view. */
const useOpenUpdate = create<{ id: string | null }>(() => ({ id: null }));
export const openUpdate = (id: string) => useOpenUpdate.setState({ id });

const SEVERITY_TONE: Record<string, "bad" | "warn" | "info"> = { critical: "bad", warning: "warn" };
const channelLabel = (c?: string) => (c === "hotfix" ? "Hotfix" : c === "announcement" ? "Announcement" : "Update");
const ChannelIcon = ({ c, className }: { c?: string; className?: string }) =>
  c === "hotfix" ? <Wrench className={className} /> : c === "announcement" ? <Megaphone className={className} /> : <Newspaper className={className} />;

/** The newest hotfix or warning for this launcher version that you haven't dismissed. */
function useBannerUpdate(): HotUpdate | undefined {
  const updates = useCfNews((s) => s.updates);
  const dismissed = useCfNews((s) => s.dismissed);
  const version = useLauncherUpdate((s) => s.appVersion);
  return useMemo(() => updates.filter((u) => isBannerWorthy(u) && !dismissed.includes(u.id) && appliesTo(u, version)).sort((a, b) => b.at - a.at)[0], [updates, dismissed, version]);
}

/** A calm strip above Home for hotfixes and warnings from CultForge. */
export function HotfixBanner() {
  const u = useBannerUpdate();
  const now = useNow(60_000);
  return (
    <AnimatePresence>
      {u && (
        <motion.div
          key={u.id}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          className={cn(
            "flex items-center gap-3 rounded-2xl border px-4 py-3",
            u.severity === "critical" ? "border-bad/35 bg-bad/[0.07]" : u.severity === "warning" ? "border-warn/35 bg-warn/[0.06]" : "border-accent/30 bg-accent/[0.05]",
          )}
        >
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", u.severity === "critical" ? "bg-bad/15 text-bad" : u.severity === "warning" ? "bg-warn/15 text-warn" : "bg-accent/15 text-accent")}>
            {u.severity === "critical" || u.severity === "warning" ? <AlertTriangle className="size-4" /> : <ChannelIcon c={u.channel} className="size-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold">{u.title}</div>
            <div className="truncate text-[12px] text-fg-3">
              {channelLabel(u.channel)} from CultForge · {ago(u.at, now)}
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => openUpdate(u.id)}>
            Read
          </Button>
          <IconButton label="Dismiss" size="sm" onClick={() => useCfNews.getState().dismiss(u.id)}>
            <X className="size-4" />
          </IconButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Full text of an update / hotfix / announcement. */
export function UpdateDetail() {
  const id = useOpenUpdate((s) => s.id);
  const u = useCfNews((s) => (id ? s.updates.find((x) => x.id === id) : undefined));
  const me = useSocial((s) => s.me.handle);
  const close = () => useOpenUpdate.setState({ id: null });
  return (
    <Modal open={!!u} onClose={close} label={u?.title ?? "Update"} className="w-[min(640px,calc(100vw-48px))]">
      {u && (
        <>
          <ModalHeader
            title={u.title}
            sub={
              <span className="flex flex-wrap items-center gap-2">
                <Chip tone={SEVERITY_TONE[u.severity] ?? "info"} icon={<ChannelIcon c={u.channel} className="size-3" />}>
                  {channelLabel(u.channel)}
                </Chip>
                <span>{new Date(u.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
                {(u.versionMin || u.versionMax) && <span>· for {u.versionMin && u.versionMax ? `${u.versionMin} to ${u.versionMax}` : u.versionMin ? `${u.versionMin} and newer` : `up to ${u.versionMax}`}</span>}
              </span>
            }
            onClose={close}
          />
          <div className="max-h-[60vh] overflow-y-auto px-6 pb-4">{u.body ? <RichText text={u.body} me={me} /> : <p className="text-[13px] text-fg-3">No details.</p>}</div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-6 py-4">
            {u.links.map((l) => (
              <Button key={l.url} size="sm" variant="secondary" icon={<ExternalLink className="size-3.5" />} onClick={() => openLink(l.url)}>
                {l.label}
              </Button>
            ))}
            <div className="flex-1" />
            {isBannerWorthy(u) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  useCfNews.getState().dismiss(u.id);
                  close();
                }}
              >
                Don't show again
              </Button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function FeedRow({ c, now }: { c: FeedCard; now: number }) {
  const known = useCfNews((s) => s.updates.some((u) => u.id === c.id));
  const open = () => {
    if (c.kind === "global") {
      if (known) openUpdate(c.id);
      return;
    }
    if (c.guildId && useGuilds.getState().guilds.some((g) => g.id === c.guildId)) useGuilds.getState().setActive(c.guildId);
    go({ to: "guilds", tab: "home" });
  };
  return (
    <button type="button" onClick={open} className="group flex w-full gap-3 rounded-xl p-2 text-left hover:bg-white/[0.04]">
      <div className="grid h-12 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-ink-3 text-fg-4">
        {c.cover ? <img src={c.cover} alt="" loading="lazy" className="size-full object-cover" /> : c.kind === "guild_news" ? <Shield className="size-4" /> : <ChannelIcon c={c.channel} className="size-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[12.5px] font-medium leading-snug group-hover:text-fg">{c.title}</div>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-fg-4">
          {c.kind === "guild_news" ? c.guildName ?? "Guild news" : channelLabel(c.channel)}
          {c.severity === "critical" || c.severity === "warning" ? <span className={c.severity === "critical" ? "text-bad" : "text-warn"}>· {c.severity}</span> : null}
          <span>· {ago(c.at, now)}</span>
        </div>
      </div>
    </button>
  );
}

function McRows({ now }: { now: number }) {
  const items = useNews((s) => s.items);
  const status = useNews((s) => s.status);
  if (!items.length) return <div className="py-6 text-center text-[12.5px] text-fg-3">{status === "loading" ? "Loading news…" : "News couldn't load. Check your connection."}</div>;
  return (
    <div className="space-y-1">
      {items.slice(0, 5).map((n: NewsItem) => (
        <button key={n.id} type="button" onClick={() => n.link && openLink(n.link)} className="group flex w-full gap-3 rounded-xl p-2 text-left hover:bg-white/[0.04]">
          <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-ink-3">{n.image && <img src={n.image} alt="" loading="lazy" className="size-full object-cover" />}</div>
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 text-[12.5px] font-medium leading-snug group-hover:text-fg">{n.title}</div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-fg-4">
              {ago(n.date, now)} {n.link && <ExternalLink className="size-2.5" />}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

/** Home's news card: CultForge (updates, hotfixes, your guilds' news) and Minecraft. */
export function NewsCard() {
  const feed = useCfNews((s) => s.feed);
  const cfStatus = useCfNews((s) => s.status);
  const cfError = useCfNews((s) => s.error);
  const mcStatus = useNews((s) => s.status);
  const signedIn = useSocial((s) => !!s.me.id);
  const [tab, setTab] = useState<"cf" | "mc">("cf");
  const now = useNow(60_000);
  // Nothing from CultForge yet (or signed out): start on Minecraft.
  useEffect(() => {
    if (cfStatus === "ready" && !feed.length) setTab("mc");
  }, [cfStatus, feed.length]);
  const refresh = () => (tab === "cf" ? void useCfNews.getState().load(true) : void useNews.getState().load(true));
  const loading = tab === "cf" ? cfStatus === "loading" : mcStatus === "loading";
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center gap-2">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "cf", label: "CultForge" },
            { value: "mc", label: "Minecraft" },
          ]}
        />
        <div className="flex-1" />
        <button type="button" aria-label="Refresh news" onClick={refresh} className="text-fg-4 hover:text-fg-2">
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
        </button>
      </div>
      {tab === "mc" ? (
        <McRows now={now} />
      ) : feed.length ? (
        <div className="space-y-1">
          {feed.slice(0, 5).map((c) => (
            <FeedRow key={`${c.kind}-${c.id}`} c={c} now={now} />
          ))}
        </div>
      ) : (
        <div className="py-6 text-center text-[12.5px] text-fg-3">
          {!signedIn ? "Sign in to see CultForge news and your guilds' posts." : cfStatus === "loading" || cfStatus === "idle" ? "Loading news…" : cfStatus === "error" ? `News couldn't load${cfError ? `: ${cfError}` : "."}` : "No news from CultForge yet."}
        </div>
      )}
    </Card>
  );
}
