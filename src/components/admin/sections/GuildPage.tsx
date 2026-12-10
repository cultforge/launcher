/** A guild's page: flags as switches, its invites, its history, and the danger zone. */
import { EyeOff, Flag, History, Settings2, Ticket } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Glyph, Switch } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { fullTime, pickAdminNumber, pickAdminString, relTime } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { flagLabel, revokeInvite, setGuildFlag, unlistGuild } from "../actions";
import { UseMeter } from "../charts";
import { auditSummary, auditWhen, guildName, useEntityLabel, inviteCode, inviteState, isListed, openReports, useGuild, useInvites, useRecentAudit } from "../feeds";
import { CopyId, Gate, Mono, RawJson, StatusChip, UserLink, Widget } from "../ui";
import { AuditGlyph } from "../widgets";

const FLAG_HELP: Record<string, string> = {
  is_listed: "Shows up in Discover and search.",
  is_featured: "Pinned on the Discover front page.",
  is_verified: "Badge that says staff checked the owners.",
};

export function GuildPage({ id }: { id: string }) {
  const now = useNow(60_000);
  const guild = useGuild(id);
  const invites = useInvites(id);
  const audit = useRecentAudit();
  const g = guild.data;
  useEntityLabel("guild", id, g ? guildName(g) : null);

  if (!g) {
    return (
      <div className="pt-4">
        <Gate loading={guild.loading} error={guild.error} empty onRetry={() => void guild.reload()} emptyTitle="Guild not found" emptyBody="It may have been deleted, or the id is wrong." skeleton={6}>
          {null}
        </Gate>
      </div>
    );
  }

  const name = guildName(g);
  const reports = openReports(g);
  const ownerId = pickAdminString(g, ["owner_id"], "");
  const ownerName = pickAdminString(g, ["owner_name", "owner_handle", "owner_id"]);
  const flags = Array.from(new Set(["is_listed", ...Object.keys(g).filter((k) => /^is_/.test(k) && typeof g[k] === "boolean")]));
  const inv = (invites.data ?? []).filter((r) => pickAdminString(r, ["guild_id"], "") === id);
  const history = (audit.data?.rows ?? []).filter((r) => pickAdminString(r, ["target_id"], "") === id);
  const hue = hueFor(name);

  return (
    <div>
      <section className="relative overflow-hidden rounded-2xl border border-line bg-ink-1">
        <div className="absolute inset-0 opacity-70" style={{ background: `radial-gradient(120% 140% at 0% 0%, hsl(${hue} 70% 30% / 0.45), transparent 55%)` }} />
        <div className="relative flex flex-wrap items-end gap-5 px-6 pb-5 pt-7">
          <Glyph name={name} hue={hue} size={72} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[24px] font-semibold tracking-[-0.02em] text-fg">{name}</h2>
              <span className="font-mono text-[12px] text-fg-2">{pickAdminString(g, ["tag", "slug"], "")}</span>
              {isListed(g) ? <StatusChip tone="ok">Listed</StatusChip> : <StatusChip tone="warn">Unlisted</StatusChip>}
              {g.is_verified === true && <StatusChip tone="info">Verified</StatusChip>}
              {g.is_featured === true && <StatusChip tone="accent">Featured</StatusChip>}
            </div>
            <p className="mt-1 max-w-[760px] text-[12.5px] leading-relaxed text-fg-3">{pickAdminString(g, ["description", "about"], "No description.")}</p>
          </div>
          <CopyId id={id} />
        </div>
        <div className="relative grid grid-cols-2 border-t border-line md:grid-cols-5">
          <div className="border-line px-6 py-3 md:border-r">
            <div className="text-[11px] text-fg-3">Owner</div>
            <div className="mt-0.5 text-[14px] font-semibold">
              <UserLink id={ownerId} name={ownerName} />
            </div>
          </div>
          {[
            ["Members", pickAdminString(g, ["member_count", "members", "memberCount"])],
            ["Open reports", String(reports)],
            ["Invites", invites.loading && !invites.data ? "…" : String(inv.length)],
            ["Created", relTime(g.created_at)],
          ].map(([k, v]) => (
            <div key={k} className="border-line px-6 py-3 [&:not(:last-child)]:md:border-r">
              <div className="text-[11px] text-fg-3">{k}</div>
              <div className={cn("mt-0.5 text-[14px] font-semibold tabular", k === "Open reports" && reports ? "text-bad" : "text-fg")}>{v}</div>
            </div>
          ))}
        </div>
      </section>

      {reports > 0 && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-bad/25 bg-bad/[0.05] px-4 py-3">
          <Flag className="size-5 shrink-0 text-bad" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-fg">
              {reports} open report{reports === 1 ? "" : "s"}
            </div>
            <div className="text-[12px] text-fg-2">The staff API reports the count only. Check its history and invites below, then decide whether to unlist.</div>
          </div>
          {isListed(g) && (
            <Button size="sm" variant="danger" icon={<EyeOff className="size-3.5" />} onClick={() => unlistGuild(id, g)}>
              Force-unlist…
            </Button>
          )}
        </div>
      )}

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)]">
        <div className="min-w-0 space-y-3">
          <Widget title="Invites" icon={<Ticket />} meta={`${inv.length} codes`} bodyClassName="p-2">
            <Gate loading={invites.loading} error={invites.error} empty={!inv.length} onRetry={() => void invites.reload()} emptyTitle="No invite codes" emptyBody="Members can only join through Discover or a direct add." skeleton={3}>
              <ul className="space-y-px">
                {inv.map((r) => {
                  const st = inviteState(r, now);
                  const used = pickAdminNumber(r, ["uses", "use_count"]) ?? 0;
                  const max = pickAdminNumber(r, ["max_uses"]);
                  return (
                    <li key={inviteCode(r)} className="group grid grid-cols-[130px_minmax(0,1fr)_110px_80px] items-center gap-4 rounded-xl px-2.5 py-2 hover:bg-white/[0.025]">
                      <Mono className={cn("text-[12px]", st === "expired" || st === "full" ? "text-fg-3 line-through" : "text-fg")}>{inviteCode(r)}</Mono>
                      <div className="min-w-0">
                        <div className="text-[11px] text-fg-2 tabular">
                          {used}
                          {max !== null ? ` / ${max}` : " uses"} · by {pickAdminString(r, ["created_by"])}
                        </div>
                        <UseMeter className="mt-1" value={used} max={max} plain />
                      </div>
                      <span className="text-[11.5px] text-fg-3">{st === "expired" ? "Expired" : st === "full" ? "Used up" : r.expires_at ? `ends ${relTime(r.expires_at)}` : "No expiry"}</span>
                      <Button size="xs" variant="ghost" className="text-bad opacity-50 hover:text-bad group-hover:opacity-100" onClick={() => revokeInvite(r)}>
                        Revoke…
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Gate>
          </Widget>

          <Widget title="History" icon={<History />} meta={`${history.length} staff actions`} bodyClassName="p-2">
            {history.length ? (
              history.map((r, i) => (
                <div key={pickAdminString(r, ["id"], String(i))} className="flex items-start gap-3 rounded-lg px-2 py-1.5">
                  <AuditGlyph action={pickAdminString(r, ["action"], "")} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] text-fg">{auditSummary(r)}</div>
                    <div className="text-[11px] text-fg-3">by {pickAdminString(r, ["actor_name", "actor_id"])}</div>
                  </div>
                  <span className="shrink-0 text-[11px] text-fg-3" title={fullTime(auditWhen(r))}>
                    {relTime(auditWhen(r))}
                  </span>
                </div>
              ))
            ) : (
              <div className="px-2 py-3 text-[12px] text-fg-3">No staff actions on this guild in the latest audit pages.</div>
            )}
          </Widget>
        </div>

        <div className="min-w-0 space-y-3">
          <Widget title="Flags" icon={<Settings2 />} meta="each change asks first" bodyClassName="p-2">
            {flags.map((k) => {
              const on = k === "is_listed" ? isListed(g) : g[k] === true;
              return (
                <div key={k} className="flex items-center gap-3 rounded-xl px-2.5 py-2.5 hover:bg-white/[0.025]">
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium text-fg">{flagLabel(k)}</div>
                    <div className="truncate text-[11.5px] text-fg-3">{FLAG_HELP[k] ?? <Mono className="text-[10.5px]">{k}</Mono>}</div>
                  </div>
                  <Switch checked={on} label={flagLabel(k)} onChange={(v) => setGuildFlag(id, g, k, v)} />
                </div>
              );
            })}
          </Widget>

          <section className="rounded-2xl border border-bad/20 bg-ink-1">
            <header className="flex h-11 items-center border-b border-bad/15 px-4 text-[12.5px] font-semibold text-bad">Danger zone</header>
            <div className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium text-fg">Force-unlist from discovery</div>
                <div className="text-[11.5px] leading-relaxed text-fg-3">Hides it from Discover at once. Members, chat and invites keep working. Hold to confirm.</div>
              </div>
              <Button size="sm" variant="danger" icon={<EyeOff className="size-3.5" />} disabled={!isListed(g)} onClick={() => unlistGuild(id, g)}>
                {isListed(g) ? "Unlist…" : "Unlisted"}
              </Button>
            </div>
          </section>

          <RawJson value={g} title="Guild record" />
        </div>
      </div>
    </div>
  );
}
