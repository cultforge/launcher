/** A person's detail page: header, tabs (Overview / Sessions / Activity / Moderation), properties, sessions and audit as tables, danger zone. */
import { useState } from "react";
import { Ban, Clock, Copy, LogOut, Megaphone, Monitor, ShieldCheck, ShieldOff, Smartphone, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { pickAdminNumber, pickAdminString, stringList, toTime, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { Mono, RelTime, StatusPill } from "@/components/adminkit/bits";
import { EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { DangerRow, DangerZone, Field, SettingsSection, TextInput } from "@/components/adminkit/forms";
import { Callout, PageBody, Tabs } from "@/components/adminkit/shell";
import { DataTable, EntityCell, type Column } from "@/components/adminkit/table";
import { banUser, revokeSession, setAdmin, setQuota, signOutEverywhere, SUSPENSIONS, suspendUser, unbanUser, unsuspendUser, userTarget } from "../actions";
import { useEntityLabel, isBanned, isStaffAdmin, lastSeen, suspendedUntil, useQuota, useRecentAudit, useUser, useUserSessions } from "../feeds";
import { composeTo } from "../intent";
import { UseMeter } from "../charts";
import { RawJson } from "../ui";
import { auditColumns, auditKey } from "./opsColumns";
import { EntityMissing } from "./GuildPage";
import { PersonStatus } from "./People";

type Tab = "overview" | "sessions" | "activity" | "moderation";

const sessionId = (s: Rec, i = 0) => pickAdminString(s, ["id", "session_id", "jti"], String(i));
const deviceOf = (s: Rec) => pickAdminString(s, ["platform", "client", "ua", "user_agent"], "Session");

export function UserPage({ id }: { id: string }) {
  const now = useNow(60_000);
  const user = useUser(id);
  const sessions = useUserSessions(id);
  const audit = useRecentAudit();
  const quota = useQuota(id);
  const back = useAdmin((s) => s.back);
  const [tab, setTab] = useState<Tab>("overview");
  const u = user.data;
  const name = u ? userDisplayName(u) : id;
  useEntityLabel("user", id, u ? name : null);

  if (!u) return <EntityMissing what="Person" loading={user.loading} error={user.error} onRetry={() => void user.reload()} onBack={back} />;

  const handle = userHandle(u);
  const banned = isBanned(u);
  const until = banned ? null : suspendedUntil(u);
  const admin = isStaffAdmin(u);
  const seen = lastSeen(u);
  const ss = sessions.data ?? [];
  const created = toTime(u.created_at ?? u.joined_at);
  const related = (audit.data?.rows ?? []).filter((r) => pickAdminString(r, ["target_id"], "") === id || pickAdminString(r, ["actor_id"], "") === id);
  const q = quota.data;
  const qLimit = pickAdminNumber(q, ["quota", "limit", "daily_quota"]);
  const qUsed = pickAdminNumber(q, ["used_today", "used", "count"]);
  const typeHint = `Type ${handle ? `@${handle}` : "their id"} to confirm.`;

  const sessionCols: Column<Rec>[] = [
    {
      id: "device",
      header: "Device",
      sort: deviceOf,
      cell: (s) => {
        const d = deviceOf(s);
        const Icon = /ios|android|phone/i.test(d) ? Smartphone : Monitor;
        return <EntityCell lead={<Icon className="size-4 shrink-0 text-fg-3" />} title={d} sub={s.country ? String(s.country) : undefined} />;
      },
    },
    { id: "ip", header: "IP", width: 160, sort: (s) => pickAdminString(s, ["ip", "ip_address"], ""), cell: (s) => <Mono>{pickAdminString(s, ["ip", "ip_address"])}</Mono> },
    { id: "signed", header: "Signed in", width: 120, sort: (s) => -(toTime(s.created_at) ?? 0), cell: (s) => <RelTime at={toTime(s.created_at)} /> },
    { id: "used", header: "Last used", width: 120, sort: (s) => -(toTime(s.last_used_at ?? s.created_at) ?? 0), cell: (s) => <RelTime at={toTime(s.last_used_at ?? s.created_at)} /> },
    { id: "sid", header: "Session id", width: 160, cell: (s) => <Mono className="block truncate text-fg-3">{sessionId(s)}</Mono> },
  ];

  const relation: Column<Rec> = { id: "rel", header: "Their part", width: 110, sort: (r) => (pickAdminString(r, ["target_id"], "") === id ? 0 : 1), cell: (r) => (pickAdminString(r, ["target_id"], "") === id ? <StatusPill tone="neutral">Target</StatusPill> : <StatusPill tone="accent">Actor</StatusPill>) };

  return (
    <div>
      <div className="border-b border-line px-6 pt-5">
        <EntityHeader
          size="lg"
          lead={<Avatar name={name} hue={hueFor(name)} size={44} />}
          title={name}
          id={id}
          sub={
            <>
              {handle && <span className="text-fg-2">@{handle}</span>}
              <span className="selectable">{pickAdminString(u, ["email"], "")}</span>
            </>
          }
          status={
            <>
              <PersonStatus u={u} />
              {admin && <StatusPill tone="accent">Platform admin</StatusPill>}
              {stringList(u.roles)
                .filter((r) => !/platform_admin/.test(r))
                .map((r) => (
                  <StatusPill key={r} tone="neutral" dot={false}>
                    {r}
                  </StatusPill>
                ))}
            </>
          }
          actions={
            <>
              <Button size="sm" variant="secondary" icon={<Megaphone className="size-3.5" />} onClick={() => composeTo([{ id, label: userTarget(u) }])}>
                Notify
              </Button>
              <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy(id, "Id copied")}>
                Copy id
              </Button>
              {banned ? (
                <Button size="sm" variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => unbanUser(id, u)}>
                  Unban…
                </Button>
              ) : (
                <Button size="sm" variant="danger" icon={<Ban className="size-3.5" />} onClick={() => banUser(id, u)}>
                  Ban…
                </Button>
              )}
            </>
          }
        />
        <Tabs
          className="mt-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "sessions", label: "Sessions", count: sessions.data ? ss.length : null },
            { id: "activity", label: "Activity", count: related.length },
            { id: "moderation", label: "Moderation" },
          ]}
        />
      </div>

      <PageBody>
        {banned && (
          <Callout tone="bad" icon={<Ban />} title="Banned" action={<Button size="xs" variant="secondary" onClick={() => unbanUser(id, u)}>Unban…</Button>}>
            {pickAdminString(u, ["ban_reason", "reason"], "No reason recorded")}
          </Callout>
        )}

        {until && (
          <Callout tone="warn" icon={<Clock />} title={`Suspended until ${new Date(until).toLocaleString()}`} action={<Button size="xs" variant="secondary" onClick={() => unsuspendUser(id, u)}>Lift suspension…</Button>}>
            {pickAdminString(u, ["suspend_reason"], "No reason recorded")}
          </Callout>
        )}

        {tab === "overview" && (
          <div className="grid gap-x-10 gap-y-6 min-[1200px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <SubHeading>Profile</SubHeading>
              <PropertyList
                items={[
                  ["User id", <Mono key="i">{id}</Mono>],
                  ["Username", pickAdminString(u, ["username"], "")],
                  ["Email", <span key="e" className="selectable">{pickAdminString(u, ["email"], "")}</span>],
                  ["Account type", <span key="t" className="capitalize">{pickAdminString(u, ["account_type", "type"], "").replace(/_/g, " ")}</span>],
                  ["Joined", <RelTime key="j" at={created} />],
                  ["Last seen", seen !== null && now - seen < 15 * 60_000 ? <span className="text-ok">Online now</span> : <RelTime key="s" at={seen} empty="Never" />],
                  ["Active sessions", sessions.loading && !sessions.data ? "…" : String(ss.length)],
                  ["Guilds", pickAdminString(u, ["guild_count", "guilds"], "")],
                  ["Playtime", pickAdminNumber(u, ["playtime_hours"]) !== null ? `${pickAdminNumber(u, ["playtime_hours"])} h` : ""],
                  ["Country", pickAdminString(u, ["country", "country_code"], "")],
                ]}
              />
            </div>
            <div className="min-w-0">
              <SubHeading right={q?.resets_at ?? q?.reset_at ? <span className="text-[11.5px] text-fg-3">resets <RelTime at={toTime(q?.resets_at ?? q?.reset_at)} /></span> : undefined}>Chloe quota</SubHeading>
              <QuotaForm id={id} label={userTarget(u)} limit={qLimit} used={qUsed} loading={quota.loading} error={quota.error} retry={() => void quota.reload()} />
              <div className="mt-5">
                <RawJson value={{ user: u, sessions: ss }} />
              </div>
            </div>
          </div>
        )}

        {tab === "sessions" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-fg-3">Every signed-in device. Revoking one signs them out of that device only.</span>
              <Button size="sm" variant="danger" icon={<LogOut className="size-3.5" />} disabled={!ss.length} onClick={() => signOutEverywhere(id, u)}>
                Sign out everywhere…
              </Button>
            </div>
            <DataTable
              label="Sessions"
              rows={ss}
              columns={sessionCols}
              rowKey={sessionId}
              loading={sessions.loading}
              error={sessions.error}
              onRetry={() => void sessions.reload()}
              empty={{ title: "No active sessions", body: banned ? "Banning ended them." : "They're signed out everywhere." }}
              defaultSort={{ id: "used", dir: "asc" }}
              rowMenu={(s) => [
                { label: "Copy session id", icon: <Copy />, onSelect: () => copy(sessionId(s), "Id copied") },
                "sep",
                { label: "Revoke session…", icon: <LogOut />, danger: true, onSelect: () => revokeSession(sessionId(s), u, deviceOf(s)) },
              ]}
            />
          </div>
        )}

        {tab === "activity" && (
          <DataTable
            label="Staff actions"
            rows={related}
            columns={[...auditColumns(true), relation]}
            rowKey={auditKey}
            loading={audit.loading}
            error={audit.error}
            onRetry={() => void audit.reload()}
            empty={{ title: "No staff actions involving them", body: "Only the latest audit pages are searched; older ones are on the Activity page." }}
          />
        )}

        {tab === "moderation" && (
          <div className="max-w-[1000px]">
            <SettingsSection title="Account access" desc="Every change goes through a confirm dialog naming the person, and needs a live step-up.">
              <DangerZone>
                {!banned &&
                  (until ? (
                    <DangerRow title="Lift suspension" desc="They can sign in again right away." action={<Button size="sm" variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => unsuspendUser(id, u)}>Lift…</Button>} />
                  ) : (
                    <DangerRow
                      title="Suspend account"
                      desc="Locks them out for a while and ends every session. They see the reason; it ends by itself."
                      action={
                        <div className="flex gap-2">
                          {SUSPENSIONS.map((s) => (
                            <Button key={s.hours} size="sm" variant="secondary" onClick={() => suspendUser(id, u, s)}>
                              {s.label}…
                            </Button>
                          ))}
                        </div>
                      }
                    />
                  ))}
                {banned ? (
                  <DangerRow title="Unban" desc="They can sign in again right away. Old sessions stay ended." action={<Button size="sm" variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => unbanUser(id, u)}>Unban…</Button>} />
                ) : (
                  <DangerRow title="Ban account" desc="Locks them out and ends every session. Hold to confirm; the reason goes to the audit log." action={<Button size="sm" variant="danger" icon={<Ban className="size-3.5" />} onClick={() => banUser(id, u)}>Ban…</Button>} />
                )}
                <DangerRow title="Sign out everywhere" desc="Ends every session on every device; the account stays." action={<Button size="sm" variant="danger" icon={<LogOut className="size-3.5" />} disabled={!ss.length} onClick={() => signOutEverywhere(id, u)}>Sign out…</Button>} />
              </DangerZone>
            </SettingsSection>
            <SettingsSection title="Staff access" desc="Platform admin opens this console and every action in it.">
              <DangerZone title="Critical">
                {admin ? (
                  <DangerRow title="Revoke platform admin" desc={`Removes every staff permission at once. ${typeHint}`} action={<Button size="sm" variant="danger" icon={<ShieldOff className="size-3.5" />} onClick={() => setAdmin(id, u, false)}>Revoke…</Button>} />
                ) : (
                  <DangerRow title="Grant platform admin" desc={`Full staff access. ${typeHint}`} action={<Button size="sm" variant="danger" icon={<ShieldCheck className="size-3.5" />} onClick={() => setAdmin(id, u, true)}>Grant…</Button>} />
                )}
              </DangerZone>
            </SettingsSection>
          </div>
        )}
      </PageBody>
    </div>
  );
}

function QuotaForm({ id, label, limit, used, loading, error, retry }: { id: string; label: string; limit: number | null; used: number | null; loading: boolean; error: string | null; retry: () => void }) {
  const [next, setNext] = useState("");
  const n = Number(next);
  const invalid = !!next && (!Number.isFinite(n) || n < 0);
  if (error && limit === null && used === null) {
    return (
      <Callout tone="bad" title="Couldn't load the quota" action={<Button size="xs" variant="secondary" onClick={retry}>Retry</Button>}>
        {error}
      </Callout>
    );
  }
  return (
    <div className="space-y-4">
      <PropertyList
        items={[
          ["Used today", loading && used === null ? "…" : <span key="u" className="tabular">{used ?? 0}{limit !== null ? ` of ${limit}` : ""}</span>],
          ["Daily limit", limit === null ? "Default" : String(limit)],
        ]}
      />
      {limit !== null && <UseMeter value={used ?? 0} max={limit} />}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!next || invalid) return;
          setQuota(id, label, limit, n, { after: () => setNext("") });
        }}
      >
        <Field label="New daily quota" error={invalid ? "Use a whole number, 0 or more" : null} className="flex-1">
          <TextInput value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={limit !== null ? String(limit) : "e.g. 50"} invalid={invalid} />
        </Field>
        <Button type="submit" size="sm" variant="secondary" disabled={!next || invalid}>
          Set…
        </Button>
      </form>
    </div>
  );
}
