import { useEffect, useMemo } from "react";
import { Award, Check, Copy, Crown, Lock, RefreshCw, Star, Trophy } from "lucide-react";
import { RARITY_COLOR, TitleTag } from "@/components/achievements/Achievements";
import { Button } from "@/components/ui/Button";
import { Avatar, Card, Chip } from "@/components/ui/kit";
import { native } from "@/backend/tauri";
import { RARITY_LABEL } from "@/lib/achievements";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { profileUrl } from "@/lib/profileUrl";
import { avatarUrl, hueFor } from "@/backend/sidecar";
import { SERVER_TITLE, useAchievements } from "@/stores/achievements";
import { go } from "@/stores/nav";
import type { ProfileCard } from "@/stores/profile";
import { useProfile } from "@/stores/profile";
import { useSocial } from "@/stores/social";
import { loadCatalogs, loadRankings, rarityOf, setActiveTitle, setFeatured, TIER_TONE, titleRarity, useStanding } from "@/stores/standing";

const CATEGORY_LABEL: Record<string, string> = {
  combat: "Combat",
  progression: "Progression",
  survival: "Survival",
  activity: "Activity",
  exploration: "Exploration",
  economy: "Economy",
  building: "Building",
  social: "Social",
  technology: "Technology",
  events: "Events",
};

/** The S+…E band from the server, as a coloured chip. */
export function TierChip({ tier, className }: { tier: string; className?: string }) {
  const c = TIER_TONE[tier] ?? TIER_TONE.E;
  return (
    <span
      className={cn("inline-flex h-6 items-center rounded-md px-2 text-[12px] font-bold tracking-wide", className)}
      style={{ color: c, background: `color-mix(in oklab, ${c} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 40%, transparent)` }}
      title={`CultForge tier ${tier}: percentile band among verified players`}
    >
      {tier}
    </span>
  );
}

/** Score, global rank, tier and category bars from a CultForge card. */
export function StandingCard({ card, className, mine }: { card: ProfileCard; className?: string; mine?: boolean }) {
  const titles = useStanding((s) => s.titles);
  const title = titles.find((t) => t.id === card.activeTitle);
  const cats = useMemo(
    () =>
      Object.entries(card.categories)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
    [card.categories],
  );
  const top = cats[0]?.[1] ?? 1;
  return (
    <div className={cn("rounded-2xl border border-line bg-ink-1 p-4", className)}>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">
        <Trophy className="size-3.5" /> CultForge standing
      </div>
      <div className="mt-3 flex items-end gap-4">
        <div>
          <div className="text-[28px] font-semibold leading-none tracking-tight tabular">{Math.round(card.score).toLocaleString()}</div>
          <div className="mt-1 text-[11px] text-fg-4">score</div>
        </div>
        <div>
          <div className="text-[20px] font-semibold leading-none tabular">{card.rank ? `#${card.rank.toLocaleString()}` : "—"}</div>
          <div className="mt-1 text-[11px] text-fg-4">{card.rank ? "worldwide" : "not ranked yet"}</div>
        </div>
        <div className="ml-auto text-right">
          <TierChip tier={card.tier} />
          <div className="mt-1 text-[11px] text-fg-4">tier</div>
        </div>
      </div>
      {title && (
        <div className="mt-3 flex items-center gap-2">
          <TitleTag name={title.name} rarity={titleRarity(title)} />
          <span className="truncate text-[11.5px] text-fg-4">{title.description}</span>
        </div>
      )}
      {cats.length > 0 ? (
        <div className="mt-4 space-y-1.5">
          {cats.map(([k, v]) => (
            <div key={k} className="flex items-center gap-2 text-[11.5px]">
              <span className="w-24 shrink-0 text-fg-3">{CATEGORY_LABEL[k] ?? k}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                <span className="block h-full rounded-full bg-accent/80" style={{ width: `${Math.max(3, (v / top) * 100)}%` }} />
              </span>
              <span className="w-12 text-right text-fg-4 tabular">{Math.round(v).toLocaleString()}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-[12px] text-fg-4">{mine ? "Play on servers that report to CultForge (guild servers with CultAgent) to build a score." : "No verified play recorded yet."}</p>
      )}
      {card.shareUrl && (
        <button type="button" onClick={() => copy(profileUrl(card.handle, card.userId), "Profile link copied")} className="mt-4 flex items-center gap-1.5 text-[11.5px] text-fg-3 hover:text-fg">
          <Copy className="size-3" /> Copy profile link
        </button>
      )}
    </div>
  );
}

/** Featured achievements on a card, as rarity-coloured chips. */
export function FeaturedStrip({ card, className }: { card: ProfileCard; className?: string }) {
  const catalog = useStanding((s) => s.achievements);
  if (!card.featured.length) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {card.featured.map((id) => {
        const a = catalog.find((x) => x.id === id);
        const c = RARITY_COLOR[rarityOf(a?.rarity ?? card.achievements.find((x) => x.id === id)?.rarity ?? "common")];
        return (
          <span key={id} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]" style={{ borderColor: `color-mix(in oklab, ${c} 40%, transparent)`, color: c }} title={a?.description}>
            <Award className="size-3" /> {a?.name ?? id.replace(/_/g, " ")}
          </span>
        );
      })}
    </div>
  );
}

function useCatalogs() {
  const status = useStanding((s) => s.catalogStatus);
  useEffect(() => {
    if (status === "idle") void loadCatalogs();
  }, [status]);
  return status;
}

/** Your CultForge titles: pick the one other players see. */
export function ServerTitles() {
  const status = useCatalogs();
  const titles = useStanding((s) => s.titles);
  const saving = useStanding((s) => s.saving);
  const card = useProfile((s) => s.card);
  const equipped = useAchievements((s) => s.equippedTitle);
  const showingServer = equipped === "auto" || equipped === SERVER_TITLE;
  if (!card) return <Unavailable what="titles" />;
  const pick = async (id: string) => {
    if (await setActiveTitle(id)) useAchievements.getState().equipTitle(SERVER_TITLE);
  };
  return (
    <section>
      <Header icon={<Crown className="size-3.5" />} title="CultForge titles" hint="Earned on CultForge. The active one is on your profile card for everyone." status={status} onRetry={() => void loadCatalogs(true)} />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {titles.map((t) => {
          const unlocked = card.titles.includes(t.id);
          const on = card.activeTitle === t.id;
          return (
            <button
              key={t.id}
              type="button"
              disabled={!unlocked || saving}
              onClick={() => void pick(t.id)}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                on ? "border-accent/60 bg-accent/[0.07]" : unlocked ? "border-line-2 bg-ink-2 hover:border-white/20" : "border-line bg-ink-1 opacity-60",
              )}
            >
              <span className="min-w-0 flex-1">
                {unlocked ? <TitleTag name={t.name} rarity={titleRarity(t)} /> : <span className="text-[12.5px] font-semibold text-fg-3">{t.name}</span>}
                <span className="mt-1 block truncate text-[11px] text-fg-4">{t.description}</span>
              </span>
              {on ? <Check className="size-4 text-accent" /> : !unlocked ? <Lock className="size-3.5 text-fg-4" /> : null}
            </button>
          );
        })}
      </div>
      {card.activeTitle && !showingServer && (
        <p className="mt-2 text-[11.5px] text-fg-4">
          Your nameplate here shows a launcher title. Friends still see your CultForge title.{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => useAchievements.getState().equipTitle(SERVER_TITLE)}>
            Show the CultForge title
          </button>
        </p>
      )}
    </section>
  );
}

/** Your CultForge achievements: feature up to five on your card. */
export function ServerAchievements() {
  const status = useCatalogs();
  const list = useStanding((s) => s.achievements);
  const saving = useStanding((s) => s.saving);
  const card = useProfile((s) => s.card);
  if (!card) return <Unavailable what="achievements" />;
  const unlocked = new Set(card.achievements.map((a) => a.id));
  const toggle = (id: string) => void setFeatured(card.featured.includes(id) ? card.featured.filter((x) => x !== id) : [...card.featured, id].slice(0, 5));
  return (
    <section>
      <Header
        icon={<Star className="size-3.5" />}
        title="CultForge achievements"
        hint={`Verified on CultForge servers. Feature up to 5 on your profile card · ${card.featured.length}/5`}
        status={status}
        onRetry={() => void loadCatalogs(true)}
      />
      <div className="grid gap-2 lg:grid-cols-2">
        {list.map((a) => {
          const got = unlocked.has(a.id);
          const on = card.featured.includes(a.id);
          const c = RARITY_COLOR[rarityOf(a.rarity)];
          return (
            <div key={a.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5", got ? "border-line-2 bg-ink-2" : "border-line bg-ink-1 opacity-60")}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: got ? `color-mix(in oklab, ${c} 20%, transparent)` : "rgb(255 255 255 / 0.04)", color: got ? c : "rgb(255 255 255 / 0.3)" }}>
                {got ? <Award className="size-4" /> : <Lock className="size-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-semibold">{a.name}</span>
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em]" style={{ color: c }}>
                    {a.rarity === "uncommon" ? "Uncommon" : RARITY_LABEL[rarityOf(a.rarity)]}
                  </span>
                </div>
                <div className="truncate text-[11.5px] text-fg-3">{a.description}</div>
              </div>
              {got && (
                <button
                  type="button"
                  disabled={saving || (!on && card.featured.length >= 5)}
                  onClick={() => toggle(a.id)}
                  className={cn("rounded-md px-2 py-1 text-[11px] transition-colors disabled:opacity-40", on ? "bg-accent/15 text-accent" : "text-fg-3 hover:bg-white/[0.06] hover:text-fg")}
                >
                  {on ? "Featured" : "Feature"}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Header({ icon, title, hint, status, onRetry }: { icon: React.ReactNode; title: string; hint: string; status: string; onRetry: () => void }) {
  return (
    <div className="mb-3 flex items-end gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">
          {icon} {title}
        </div>
        <div className="mt-0.5 text-[12px] text-fg-4">{hint}</div>
      </div>
      {status === "loading" && <Chip className="h-5">Loading…</Chip>}
      {status === "error" && (
        <Button size="xs" variant="ghost" icon={<RefreshCw className="size-3" />} onClick={onRetry}>
          Couldn't load · Retry
        </Button>
      )}
    </div>
  );
}

function Unavailable({ what }: { what: string }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-1 px-4 py-4 text-[12.5px] text-fg-3">
      {native ? `Sign in to CultForge to see your ${what} there.` : `Your CultForge ${what} show here.`}
    </div>
  );
}

/** Top players worldwide (`GET /v1/rankings/players`). */
export function RankingsCard({ limit = 8, className }: { limit?: number; className?: string }) {
  const rows = useStanding((s) => s.rankings);
  const status = useStanding((s) => s.rankingsStatus);
  const titles = useStanding((s) => s.titles);
  const meId = useSocial((s) => s.me.id);
  useEffect(() => {
    if (status === "idle") void loadRankings();
  }, [status]);
  return (
    <Card className={cn("p-4", className)}>
      <div className="mb-3 flex items-center gap-2">
        <Trophy className="size-3.5 text-fg-3" />
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Top players</span>
        <div className="flex-1" />
        <button type="button" aria-label="Refresh rankings" onClick={() => void loadRankings(true)} className="text-fg-4 hover:text-fg-2">
          <RefreshCw className={cn("size-3.5", status === "loading" && "animate-spin")} />
        </button>
      </div>
      {rows.length ? (
        <div className="space-y-0.5">
          {rows.slice(0, limit).map((r) => {
            const t = titles.find((x) => x.id === r.activeTitle);
            return (
              <button
                key={r.userId}
                type="button"
                onClick={() => go({ to: "space", userId: r.userId === meId ? undefined : r.userId })}
                className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.04]", r.userId === meId && "bg-accent/[0.06]")}
              >
                <span className={cn("w-6 text-right text-[12px] font-semibold tabular", r.rank <= 3 ? "text-accent" : "text-fg-4")}>{r.rank}</span>
                <Avatar name={r.name} hue={hueFor(r.userId)} src={native ? avatarUrl(r.userId) : undefined} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">{r.name}</span>
                  {t && <span className="block truncate text-[10.5px] text-fg-4">{t.name}</span>}
                </span>
                <TierChip tier={r.tier} className="h-5 px-1.5 text-[10.5px]" />
                <span className="w-14 text-right text-[11.5px] text-fg-3 tabular">{Math.round(r.score).toLocaleString()}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="py-4 text-center text-[12px] text-fg-4">{status === "loading" ? "Loading rankings…" : status === "error" ? "Rankings couldn't load." : "No ranked players yet."}</div>
      )}
    </Card>
  );
}
