/**
 * Triage: one queue of things that need a decision, built from existing
 * reads. A table (j/k to move, Enter to open); the case and its actions open
 * in a drawer.
 */
import { useState, type ReactNode } from "react";
import { ArrowRight, ExternalLink, EyeOff, RefreshCw, Ticket, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Glyph } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { fullTime, pickAdminBool, pickAdminNumber, pickAdminString, relTime, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { Mono, RelTime, StatusPill } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { PageBody, PageHeader, StatStrip } from "@/components/adminkit/shell";
import { DataTable, FilterChip, Toolbar } from "@/components/adminkit/table";
import { deleteLimit, each, listNames, revokeInvite, setGuildFlag, unbanUser, unlistGuild } from "../actions";
import { askConfirm } from "../confirmStore";
import { guildName, inviteCode, isListed, limitEnds, openReports } from "../feeds";
import { SEV_TONE, triageColumns } from "./opsColumns";
import { SEV_STYLE, TRIAGE_KIND_LABEL, useTriage, type Severity, type TriageItem, type TriageKind } from "../triage";

const KINDS = Object.keys(TRIAGE_KIND_LABEL) as TriageKind[];
export function TriageSection() {
  const now = useNow(30_000);
  const { items, loading, errors, reload } = useTriage(now);
  const [kind, setKind] = useState<TriageKind | "all">("all");
  const [sevF, setSevF] = useState<Severity | "all">("all");
  const [picked, setPicked] = useState<string | null>(null);
  const shown = items.filter((i) => (kind === "all" || i.kind === kind) && (sevF === "all" || i.severity === sevF));
  const sel = items.find((i) => i.id === picked) ?? null;
  const count = (k: TriageKind) => items.filter((i) => i.kind === k).length;
  const sev = (s: Severity) => items.filter((i) => i.severity === s).length;
  const deadInvites = items.filter((i) => i.kind === "invites" && i.rec).map((i) => i.rec!);
  const pickSev = (s: Severity) => setSevF(sevF === s ? "all" : s);

  return (
    <div>
      <PageHeader
        title="Triage"
        meta={<span className="font-mono text-[12px] text-fg-3 tabular">{items.length}</span>}
        desc="Open guild reports, recent bans, live throttles, dead invites and system problems in one queue."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={reload}>
            Refresh
          </Button>
        }
      />
      <PageBody className="space-y-3">
        <StatStrip
          className="mb-2"
          items={[
            { label: "Urgent", value: sev("high"), sub: "3+ reports on a guild, outages", tone: sev("high") ? "bad" : undefined, onClick: () => pickSev("high") },
            { label: "Due soon", value: sev("medium"), sub: "Reports, live throttles, degraded services", tone: sev("medium") ? "warn" : undefined, onClick: () => pickSev("medium") },
            { label: "To review", value: sev("low"), sub: "Bans to re-check, dead invites, failed reports", onClick: () => pickSev("low") },
          ]}
        />
        <Toolbar>
          <FilterChip on={kind === "all"} onClick={() => setKind("all")} count={items.length}>
            Everything
          </FilterChip>
          {KINDS.map((k) => (
            <FilterChip key={k} on={kind === k} onClick={() => setKind(k)} count={count(k)} tone={items.some((i) => i.kind === k && i.severity === "high") ? "bad" : undefined}>
              {TRIAGE_KIND_LABEL[k]}
            </FilterChip>
          ))}
          {sevF !== "all" && (
            <FilterChip on onClick={() => setSevF("all")} tone={SEV_TONE[sevF]}>
              {SEV_STYLE[sevF].label} only ×
            </FilterChip>
          )}
          {kind === "invites" && deadInvites.length > 1 && (
            <Button
              size="sm"
              variant="danger"
              className="ml-auto"
              icon={<Ticket className="size-3.5" />}
              onClick={() =>
                askConfirm({
                  title: `Revoke ${deadInvites.length} dead invites`,
                  target: listNames(deadInvites.map(inviteCode)),
                  risk: "medium",
                  effects: ["Each code is expired or used up already; revoking removes it from the record.", "Nobody who joined is affected."],
                  confirmLabel: `Revoke ${deadInvites.length}`,
                  run: () => each(deadInvites, inviteCode, (r) => adminApi.revokeInvite(inviteCode(r))),
                  success: "Invites revoked",
                  invalidates: ["invites"],
                })
              }
            >
              Revoke all {deadInvites.length}…
            </Button>
          )}
        </Toolbar>

        <DataTable
          label="Triage queue"
          rows={shown}
          columns={triageColumns()}
          rowKey={(i) => i.id}
          loading={loading}
          error={errors[0] ?? null}
          onRetry={reload}
          activeKey={sel?.id ?? null}
          onRowClick={(i) => setPicked(i.id)}
          rowTone={(i) => (i.severity === "high" ? "bad" : undefined)}
          skeleton={8}
          empty={{ title: kind === "all" ? "Nothing needs a decision" : `No ${TRIAGE_KIND_LABEL[kind as TriageKind].toLowerCase()} items`, body: "This queue rebuilds from guilds, bans, throttles, invites, reports, Chloe and services every time you open it." }}
          rowMenu={(i) => [
            { label: "Open case", icon: <ArrowRight />, onSelect: () => setPicked(i.id) },
            ...(i.entity ? [{ label: i.entity.kind === "guild" ? "Open guild page" : "Open profile", icon: <ExternalLink />, onSelect: () => useAdmin.getState().openEntity(i.entity!) }] : []),
          ]}
        />
      </PageBody>
      <CaseDrawer item={sel} onClose={() => setPicked(null)} />
    </div>
  );
}

/** The case for one triage item: facts, guidance and the actions that fit. */
export function CaseDrawer({ item, onClose }: { item: TriageItem | null; onClose: () => void }) {
  const openEntity = useAdmin((s) => s.openEntity);
  const setSection = useAdmin((s) => s.setSection);
  const r: Rec = item?.rec ?? {};

  let lead: ReactNode = null;
  let facts: [string, ReactNode][] = [];
  let actions: ReactNode = null;
  let guidance = "";

  if (!item) {
    // drawer closed
  } else if (item.kind === "reports" && item.entity) {
    const id = item.entity.id;
    lead = <Glyph name={guildName(r)} hue={hueFor(guildName(r))} size={36} />;
    facts = [
      ["Open reports", <span key="r" className="font-semibold text-bad">{openReports(r)}</span>],
      ["Members", pickAdminString(r, ["member_count", "members"])],
      ["Owner", pickAdminString(r, ["owner_name", "owner_handle", "owner_id"])],
      ["Discovery", isListed(r) ? "Listed" : "Unlisted"],
      ["Verified", pickAdminBool(r, ["is_verified"]) ? "Yes" : "No"],
      ["Created", relTime(r.created_at)],
    ];
    guidance = "Read the guild page first: its recent activity and invites. Unlisting hides it from discovery without touching members.";
    actions = (
      <>
        <Button size="sm" variant="primary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => openEntity(item.entity!)}>
          Open guild page
        </Button>
        {pickAdminBool(r, ["is_featured"]) && (
          <Button size="sm" variant="secondary" onClick={() => setGuildFlag(id, r, "is_featured", false)}>
            Stop featuring
          </Button>
        )}
        <Button size="sm" variant="danger" icon={<EyeOff className="size-3.5" />} disabled={!isListed(r)} onClick={() => unlistGuild(id, r)}>
          {isListed(r) ? "Force-unlist…" : "Already unlisted"}
        </Button>
      </>
    );
  } else if (item.kind === "accounts" && item.entity) {
    const id = item.entity.id;
    lead = <Avatar name={userDisplayName(r)} hue={hueFor(userDisplayName(r))} size={36} />;
    facts = [
      ["Handle", userHandle(r) ? `@${userHandle(r)}` : "—"],
      ["Reason", pickAdminString(r, ["ban_reason", "reason"], "None recorded")],
      ["Last seen", relTime(r.last_seen_at ?? r.last_login_at)],
      ["Joined", relTime(r.created_at)],
      ["Email", <span key="e" className="selectable">{pickAdminString(r, ["email"])}</span>],
      ["Account", pickAdminString(r, ["account_type"]).replace(/_/g, " ")],
    ];
    guidance = "Bans stay until someone lifts them. Check the reason still holds; the profile shows their timeline.";
    actions = (
      <>
        <Button size="sm" variant="primary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => openEntity(item.entity!)}>
          Open profile
        </Button>
        <Button size="sm" variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => unbanUser(id, r)}>
          Unban…
        </Button>
      </>
    );
  } else if (item.kind === "abuse") {
    const ends = limitEnds(r);
    facts = [
      ["Scope", pickAdminString(r, ["scope", "kind"])],
      ["Key", <Mono key="k">{pickAdminString(r, ["key", "name"])}</Mono>],
      ["Limit", `${pickAdminString(r, ["times", "limit"])} per ${pickAdminString(r, ["seconds", "window_seconds"])} s`],
      ["Ends", ends ? `${relTime(ends)} (${fullTime(ends)})` : "Never"],
      ["Created", relTime(r.created_at)],
    ];
    guidance = `${pickAdminString(r, ["reason", "note"], "No reason was recorded.")} Lift it early only if the abuse has stopped.`;
    actions = (
      <>
        <Button size="sm" variant="secondary" onClick={() => setSection("limits")}>
          All throttles
        </Button>
        <Button size="sm" variant="danger" onClick={() => deleteLimit(r)}>
          Lift throttle…
        </Button>
      </>
    );
  } else if (item.kind === "invites") {
    const gid = pickAdminString(r, ["guild_id"], "");
    const gname = pickAdminString(r, ["guild_name", "guild_id"]);
    const max = pickAdminNumber(r, ["max_uses"]);
    facts = [
      ["Code", <Mono key="c" className="text-fg">{inviteCode(r)}</Mono>],
      ["Guild", gname],
      ["Uses", `${pickAdminNumber(r, ["uses", "use_count"]) ?? 0}${max !== null ? ` / ${max}` : ""}`],
      ["Expires", r.expires_at ? relTime(r.expires_at) : "Never"],
      ["Created by", pickAdminString(r, ["created_by", "creator_name"])],
    ];
    guidance = "This code no longer lets anyone in. Revoking it tidies the guild's invite list; nothing else changes.";
    actions = (
      <>
        {gid && (
          <Button size="sm" variant="secondary" onClick={() => openEntity({ kind: "guild", id: gid, label: gname })}>
            Open guild
          </Button>
        )}
        <Button size="sm" variant="danger" onClick={() => revokeInvite(r)}>
          Revoke invite…
        </Button>
      </>
    );
  } else {
    actions = item.section ? (
      <Button size="sm" variant="primary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => setSection(item.section!)}>
        Go to {item.section === "health" ? "Health" : item.section === "chloe" ? "Chloe" : item.section === "reports" ? "Reports" : "page"}
      </Button>
    ) : null;
  }

  return (
    <DetailDrawer
      open={!!item}
      onClose={onClose}
      label="Triage case"
      header={
        item && (
          <EntityHeader
            lead={lead}
            title={item.title}
            status={<StatusPill tone={SEV_TONE[item.severity]}>{SEV_STYLE[item.severity].label}</StatusPill>}
            sub={
              <>
                <span>{TRIAGE_KIND_LABEL[item.kind]}</span>
                {item.at && <RelTime at={item.at} />}
              </>
            }
          />
        )
      }
      footer={actions}
    >
      {item && (
        <>
          <p className="text-[12.5px] leading-relaxed text-fg-2">{item.detail}</p>
          {facts.length > 0 && (
            <>
              <SubHeading className="mt-5">Details</SubHeading>
              <PropertyList items={facts} />
            </>
          )}
          {guidance && (
            <>
              <SubHeading className="mt-5">Guidance</SubHeading>
              <p className="text-[12.5px] leading-relaxed text-fg-2">{guidance}</p>
            </>
          )}
        </>
      )}
    </DetailDrawer>
  );
}
