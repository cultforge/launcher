/** A guild's detail page: header, tabs (Overview / Invites / Activity / Moderation), flags as switches and the danger zone. */
import { useState } from "react";
import { EyeOff, Flag } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Glyph, Switch } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { pickAdminString, toTime } from "@/lib/adminParse";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { Mono, RelTime, SkeletonBar, StatusPill } from "@/components/adminkit/bits";
import { EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { DangerRow, DangerZone, SettingsSection, ToggleRow } from "@/components/adminkit/forms";
import { Callout, PageBody, Tabs } from "@/components/adminkit/shell";
import { DataTable } from "@/components/adminkit/table";
import { flagLabel, setGuildFlag, unlistGuild } from "../actions";
import { guildName, inviteCode, useEntityLabel, isListed, openReports, useGuild, useInvites, useRecentAudit } from "../feeds";
import { RawJson, UserLink } from "../ui";
import { inviteColumns, inviteMenu } from "./ledger";
import { auditColumns, auditKey } from "./opsColumns";

const FLAG_HELP: Record<string, string> = {
  is_listed: "Shows up in Discover and search.",
  is_featured: "Pinned on the Discover front page.",
  is_verified: "Badge that says staff checked the owners.",
};

/** Loading / not found / failed state for a detail page. */
export function EntityMissing({ what, loading, error, onRetry, onBack }: { what: string; loading: boolean; error: string | null; onRetry: () => void; onBack: () => void }) {
  return (
    <PageBody>
      {loading ? (
        <div className="space-y-3" aria-busy>
          <SkeletonBar width={220} className="h-4" />
          <SkeletonBar width={340} />
        </div>
      ) : (
        <Callout
          tone={error ? "bad" : "neutral"}
          title={error ? `Couldn't load this ${what.toLowerCase()}` : `${what} not found`}
          action={
            <div className="flex gap-2">
              <Button size="xs" variant="secondary" onClick={onRetry}>
                Retry
              </Button>
              <Button size="xs" variant="ghost" onClick={onBack}>
                Go back
              </Button>
            </div>
          }
        >
          {error ?? "It may have been deleted, or the id is wrong."}
        </Callout>
      )}
    </PageBody>
  );
}

type Tab = "overview" | "invites" | "activity" | "moderation";

export function GuildPage({ id }: { id: string }) {
  const now = useNow(60_000);
  const guild = useGuild(id);
  const invites = useInvites(id);
  const audit = useRecentAudit();
  const back = useAdmin((s) => s.back);
  const [tab, setTab] = useState<Tab>("overview");
  const g = guild.data;
  useEntityLabel("guild", id, g ? guildName(g) : null);

  if (!g) {
    return (
      <EntityMissing what="Guild" loading={guild.loading} error={guild.error} onRetry={() => void guild.reload()} onBack={back} />
    );
  }

  const name = guildName(g);
  const reports = openReports(g);
  const ownerId = pickAdminString(g, ["owner_id"], "");
  const ownerName = pickAdminString(g, ["owner_name", "owner_handle", "owner_id"]);
  const flags = Array.from(new Set(["is_listed", ...Object.keys(g).filter((k) => /^is_/.test(k) && typeof g[k] === "boolean")]));
  const inv = (invites.data ?? []).filter((r) => pickAdminString(r, ["guild_id"], "") === id);
  const history = (audit.data?.rows ?? []).filter((r) => pickAdminString(r, ["target_id"], "") === id);

  return (
    <div>
      <div className="border-b border-line px-6 pt-5">
        <EntityHeader
          size="lg"
          lead={<Glyph name={name} hue={hueFor(name)} size={44} />}
          title={name}
          id={id}
          sub={pickAdminString(g, ["tag", "slug"], "") ? <span className="font-mono text-fg-2">{pickAdminString(g, ["tag", "slug"], "")}</span> : undefined}
          status={
            <>
              {isListed(g) ? <StatusPill tone="ok">Listed</StatusPill> : <StatusPill tone="warn">Unlisted</StatusPill>}
              {g.is_verified === true && <StatusPill tone="info">Verified</StatusPill>}
              {g.is_featured === true && <StatusPill tone="accent">Featured</StatusPill>}
              {reports > 0 && <StatusPill tone="bad">{reports} open report{reports === 1 ? "" : "s"}</StatusPill>}
            </>
          }
          actions={
            isListed(g) && (
              <Button size="sm" variant="danger" icon={<EyeOff className="size-3.5" />} onClick={() => unlistGuild(id, g)}>
                Force-unlist…
              </Button>
            )
          }
        />
        <Tabs
          className="mt-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "invites", label: "Invites", count: invites.data ? inv.length : null },
            { id: "activity", label: "Activity", count: history.length },
            { id: "moderation", label: "Moderation" },
          ]}
        />
      </div>

      <PageBody>
        {tab === "overview" && (
          <div className="grid gap-x-10 gap-y-6 min-[1200px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <SubHeading>Properties</SubHeading>
              <PropertyList
                items={[
                  ["Name", name],
                  ["Guild id", <Mono key="i">{id}</Mono>],
                  ["Owner", <UserLink key="o" id={ownerId} name={ownerName} />],
                  ["Members", pickAdminString(g, ["member_count", "members", "memberCount"])],
                  ["Open reports", reports ? <span className="text-bad">{reports}</span> : "0"],
                  ["Invite codes", invites.loading && !invites.data ? "…" : String(inv.length)],
                  ["Created", <RelTime key="c" at={toTime(g.created_at)} />],
                  ["Description", <span key="d" className="whitespace-normal text-fg-2">{pickAdminString(g, ["description", "about"], "No description.")}</span>],
                ]}
              />
            </div>
            <div className="min-w-0">
              <SubHeading right={<span className="text-[11.5px] text-fg-3">Each change asks first</span>}>Flags</SubHeading>
              <div className="space-y-2">
                {flags.map((k) => {
                  const on = k === "is_listed" ? isListed(g) : g[k] === true;
                  return (
                    <ToggleRow key={k} label={flagLabel(k)} hint={FLAG_HELP[k] ?? <Mono className="text-[11px]">{k}</Mono>}>
                      <Switch checked={on} label={flagLabel(k)} onChange={(v) => setGuildFlag(id, g, k, v)} />
                    </ToggleRow>
                  );
                })}
              </div>
              <div className="mt-5">
                <RawJson value={g} title="Guild record" />
              </div>
            </div>
          </div>
        )}

        {tab === "invites" && (
          <DataTable
            label="Invites"
            rows={inv}
            columns={inviteColumns(now, false)}
            rowKey={inviteCode}
            loading={invites.loading}
            error={invites.error}
            onRetry={() => void invites.reload()}
            empty={{ title: "No invite codes", body: "Members can only join through Discover or a direct add." }}
            rowMenu={inviteMenu}
          />
        )}

        {tab === "activity" && (
          <DataTable
            label="Staff actions"
            rows={history}
            columns={auditColumns(true)}
            rowKey={auditKey}
            loading={audit.loading}
            error={audit.error}
            onRetry={() => void audit.reload()}
            empty={{ title: "No staff actions on this guild", body: "Only the latest audit pages are searched; older ones are on the Activity page." }}
          />
        )}

        {tab === "moderation" && (
          <div className="max-w-[920px] space-y-5">
            {reports > 0 && (
              <Callout tone="bad" icon={<Flag />} title={`${reports} open report${reports === 1 ? "" : "s"}`}>
                The staff API reports the count only. Check its history and invites, then decide whether to unlist.
              </Callout>
            )}
            <SettingsSection title="Discovery" desc="Unlisting hides the guild from Discover; members, chat and invites keep working.">
              <DangerZone>
                <DangerRow
                  title="Force-unlist from discovery"
                  desc="Hides it from Discover at once. Owners can't relist it themselves. Hold to confirm."
                  action={
                    <Button size="sm" variant="danger" icon={<EyeOff className="size-3.5" />} disabled={!isListed(g)} onClick={() => unlistGuild(id, g)}>
                      {isListed(g) ? "Unlist…" : "Unlisted"}
                    </Button>
                  }
                />
              </DangerZone>
            </SettingsSection>
          </div>
        )}
      </PageBody>
    </div>
  );
}
