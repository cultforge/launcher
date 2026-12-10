/**
 * Triage: one queue of things that need a decision, built from existing
 * reads. List on the left (j/k to move), the case and its actions on the right.
 */
import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, Ban, CircleCheck, EyeOff, RefreshCw, Ticket, Timer, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Glyph } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { fullTime, pickAdminBool, pickAdminNumber, pickAdminString, relTime, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { deleteLimit, each, listNames, revokeInvite, setGuildFlag, unbanUser, unlistGuild } from "../actions";
import { askConfirm } from "../confirmStore";
import { guildName, inviteCode, isListed, limitEnds, openReports } from "../feeds";
import { useListKeys } from "../hooks";
import { Facet, Gate, KeyVals, Mono, PageHead } from "../ui";
import { TriageRow } from "../widgets";
import { SEV_STYLE, TRIAGE_KIND_LABEL, useTriage, type TriageItem, type TriageKind } from "../triage";

const KINDS = Object.keys(TRIAGE_KIND_LABEL) as TriageKind[];

export function TriageSection() {
  const now = useNow(30_000);
  const { items, loading, errors, reload } = useTriage(now);
  const [kind, setKind] = useState<TriageKind | "all">("all");
  const [picked, setPicked] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shown = kind === "all" ? items : items.filter((i) => i.kind === kind);
  const keys = useListKeys(listRef, shown.length, { onOpen: (i) => setPicked(shown[i].id) });
  const sel = shown.find((i) => i.id === picked) ?? (keys.active >= 0 ? shown[keys.active] : shown[0]) ?? null;
  const count = (k: TriageKind) => items.filter((i) => i.kind === k).length;
  const sev = (s: TriageItem["severity"]) => items.filter((i) => i.severity === s).length;
  const deadInvites = items.filter((i) => i.kind === "invites" && i.rec).map((i) => i.rec!);

  return (
    <div>
      <PageHead
        title="Triage"
        desc="Open guild reports, recent bans, live throttles, dead invites and system problems in one queue. Use j and k to move, the panel on the right to act."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={reload}>
            Refresh
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        {(["high", "medium", "low"] as const).map((s) => (
          <div key={s} className="flex items-center gap-3 rounded-2xl border border-line bg-ink-1 px-4 py-3">
            <span className={cn("size-2.5 rounded-full", SEV_STYLE[s].dot)} />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-fg-3">{s === "high" ? "Urgent" : s === "medium" ? "Due soon" : "To review"}</div>
              <div className="text-[22px] font-semibold leading-tight tracking-tight text-fg tabular">{sev(s)}</div>
            </div>
            <div className="max-w-[60%] text-right text-[11px] leading-snug text-fg-3">
              {s === "high" ? "3+ reports on a guild, outages" : s === "medium" ? "Reports, live throttles, degraded services" : "Bans to re-check, dead invites, failed reports"}
            </div>
          </div>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Facet on={kind === "all"} onClick={() => setKind("all")} count={items.length}>
          Everything
        </Facet>
        {KINDS.map((k) => (
          <Facet key={k} on={kind === k} onClick={() => setKind(k)} count={count(k)} tone={items.some((i) => i.kind === k && i.severity === "high") ? "bad" : undefined}>
            {TRIAGE_KIND_LABEL[k]}
          </Facet>
        ))}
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
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
        <div ref={listRef} tabIndex={0} className="min-w-0 rounded-2xl border border-line bg-ink-1 p-2 outline-none focus-visible:border-line-2" aria-label="Triage queue">
          <Gate loading={loading} error={errors[0] ?? null} empty={!shown.length} onRetry={reload} emptyTitle={kind === "all" ? "Nothing needs a decision" : `No ${TRIAGE_KIND_LABEL[kind as TriageKind].toLowerCase()} items`} emptyBody="This queue rebuilds from guilds, bans, throttles, invites, reports, Chloe and services every time you open it." skeleton={7}>
            <div className="space-y-px">
              {shown.map((it, i) => (
                <TriageRow
                  key={it.id}
                  item={it}
                  active={sel?.id === it.id}
                  onClick={() => {
                    setPicked(it.id);
                    keys.setActive(i);
                  }}
                  right={
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={cn("flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em]", SEV_STYLE[it.severity].text)}>
                        <span className={cn("size-1.5 rounded-full", SEV_STYLE[it.severity].dot)} />
                        {SEV_STYLE[it.severity].label}
                      </span>
                      {it.at && <span className="text-[10.5px] text-fg-4 tabular">{relTime(it.at)}</span>}
                    </span>
                  }
                />
              ))}
            </div>
          </Gate>
        </div>
        <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">{sel ? <CasePanel key={sel.id} item={sel} /> : <EmptyCase />}</div>
      </div>
    </div>
  );
}

function EmptyCase() {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-line text-center">
      <CircleCheck className="size-6 text-ok" />
      <div className="mt-2 text-[13px] font-medium text-fg">All clear</div>
      <div className="mt-1 text-[12px] text-fg-3">Pick an item to see the case and what you can do.</div>
    </div>
  );
}

function CasePanel({ item }: { item: TriageItem }) {
  const openEntity = useAdmin((s) => s.openEntity);
  const setSection = useAdmin((s) => s.setSection);
  const r: Rec = item.rec ?? {};
  const sev = SEV_STYLE[item.severity];

  let head = null;
  let facts: [string, ReactNode][] = [];
  let actions = null;
  let guidance = "";

  if (item.kind === "reports" && item.entity) {
    const id = item.entity.id;
    head = <Glyph name={guildName(r)} hue={hueFor(guildName(r))} size={44} />;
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
        <Button variant="primary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => openEntity(item.entity!)}>
          Open guild page
        </Button>
        {pickAdminBool(r, ["is_featured"]) && (
          <Button variant="secondary" onClick={() => setGuildFlag(id, r, "is_featured", false)}>
            Stop featuring
          </Button>
        )}
        <Button variant="danger" icon={<EyeOff className="size-3.5" />} disabled={!isListed(r)} onClick={() => unlistGuild(id, r)}>
          {isListed(r) ? "Force-unlist…" : "Already unlisted"}
        </Button>
      </>
    );
  } else if (item.kind === "accounts" && item.entity) {
    const id = item.entity.id;
    head = <Avatar name={userDisplayName(r)} hue={hueFor(userDisplayName(r))} size={44} />;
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
        <Button variant="primary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => openEntity(item.entity!)}>
          Open profile
        </Button>
        <Button variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => unbanUser(id, r)}>
          Unban…
        </Button>
      </>
    );
  } else if (item.kind === "abuse") {
    const ends = limitEnds(r);
    head = (
      <span className="grid size-11 place-items-center rounded-xl border border-warn/25 bg-warn/10 text-warn">
        <Timer className="size-5" />
      </span>
    );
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
        <Button variant="secondary" onClick={() => setSection("limits")}>
          All throttles
        </Button>
        <Button variant="danger" onClick={() => deleteLimit(r)}>
          Lift throttle…
        </Button>
      </>
    );
  } else if (item.kind === "invites") {
    const gid = pickAdminString(r, ["guild_id"], "");
    const gname = pickAdminString(r, ["guild_name", "guild_id"]);
    head = (
      <span className="grid size-11 place-items-center rounded-xl border border-line bg-ink-2 text-fg-2">
        <Ticket className="size-5" />
      </span>
    );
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
          <Button variant="secondary" onClick={() => openEntity({ kind: "guild", id: gid, label: gname })}>
            Open guild
          </Button>
        )}
        <Button variant="danger" onClick={() => revokeInvite(r)}>
          Revoke invite…
        </Button>
      </>
    );
  } else {
    head = (
      <span className="grid size-11 place-items-center rounded-xl border border-line bg-ink-2 text-fg-2">
        <Ban className="size-5" />
      </span>
    );
    guidance = item.detail;
    actions = item.section ? (
      <Button variant="primary" iconRight={<ArrowRight className="size-3.5" />} onClick={() => setSection(item.section!)}>
        Go to {item.section === "health" ? "Health" : item.section === "chloe" ? "Chloe" : item.section === "reports" ? "Reports" : "page"}
      </Button>
    ) : null;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-ink-1">
      <div className={cn("h-[3px]", sev.dot)} />
      <div className="flex items-start gap-4 p-5">
        {head}
        <div className="min-w-0 flex-1">
          <div className={cn("text-[10.5px] font-semibold uppercase tracking-[0.12em]", sev.text)}>
            {sev.label} · {TRIAGE_KIND_LABEL[item.kind]}
          </div>
          <h3 className="mt-1 text-[17px] font-semibold tracking-tight text-fg">{item.title}</h3>
          <div className="mt-0.5 text-[12.5px] text-fg-3">{item.detail}</div>
        </div>
        {item.at && <span className="shrink-0 text-[11px] text-fg-3 tabular" title={fullTime(item.at)}>{relTime(item.at)}</span>}
      </div>
      {facts.length > 0 && (
        <div className="border-t border-line px-5 py-4">
          <KeyVals cols={3} items={facts} />
        </div>
      )}
      {guidance && (
        <div className="border-t border-line px-5 py-3.5 text-[12.5px] leading-relaxed text-fg-2">
          <span className="mr-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-3">Guidance</span>
          {guidance}
        </div>
      )}
      {actions && <div className="flex flex-wrap items-center gap-2 border-t border-line bg-ink-2/40 px-5 py-3.5">{actions}</div>}
    </div>
  );
}
