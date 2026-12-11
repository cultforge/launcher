/** Platform pages: sign-in, Chloe, hotfix notices and reports, as admin pages (stat strip, tables, settings-style forms, drawers). */
import { useState, type ReactNode } from "react";
import { LogOut, Play, Plus, RefreshCw, Wrench } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { asRecord, formatCell, pickAdminNumber, pickAdminString, rowId, toTime, unwrapAdminData, userDisplayName, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { CopyId, Mono, RelTime, StatusPill, type KitTone } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { DangerZone, Field, SettingsSection, TextArea, TextInput } from "@/components/adminkit/forms";
import { Callout, PageBody, PageHeader, Panel, StatStrip } from "@/components/adminkit/shell";
import { DataTable, type Column } from "@/components/adminkit/table";
import { setQuota, userTarget } from "../actions";
import { Columns, UseMeter } from "../charts";
import { askConfirm } from "../confirmStore";
import { fmt, lastSeen, useAuthOverview, useChloe, useQuota, useReports, useUpdates, useUsers, type Provider } from "../feeds";
import { toneOf, useAdminLoad } from "../hooks";
import type { Recipient } from "../intent";
import { RawJson } from "../ui";
import { UserPicker } from "../UserPicker";

const hoursAgo = (i: number, n: number) => (i === n - 1 ? "now" : `-${n - 1 - i}h`);
const daysAgo = (i: number, n: number) => (i === n - 1 ? "today" : `-${n - 1 - i}d`);
const tone = (s: string) => toneOf(s) as KitTone;

function Refresh({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={onClick}>
      Refresh
    </Button>
  );
}

/** Picked person, or the picker. */
function PersonSlot({ who, onPick, onClear, placeholder }: { who: Recipient | null; onPick: (r: Recipient) => void; onClear: () => void; placeholder: string }) {
  return who ? (
    <div className="flex h-8 items-center gap-2 rounded-md border border-line-2 bg-ink-2 px-2.5 text-[12.5px] text-fg">
      <span className="min-w-0 flex-1 truncate">{who.label}</span>
      <Mono className="text-[11px] text-fg-3">{who.id}</Mono>
      <button type="button" onClick={onClear} className="text-[11.5px] text-fg-3 hover:text-fg">
        Change
      </button>
    </div>
  ) : (
    <UserPicker onPick={onPick} placeholder={placeholder} />
  );
}

function ChartPanel({ title, meta, empty, children }: { title: string; meta?: string; empty: boolean; children: ReactNode }) {
  return (
    <Panel title={title} meta={meta}>
      {empty ? <div className="py-8 text-center text-[12px] text-fg-3">No series in the response.</div> : children}
    </Panel>
  );
}

/* --------------------------------------------------------------------- auth */

export function AuthSection() {
  const d = useAuthOverview();
  const a = d.data;
  const [who, setWho] = useState<Recipient | null>(null);
  const failRate = a?.logins && a.failures !== null ? a.failures / (a.logins + a.failures) : null;
  const providers = a?.providers ?? [];
  const total = providers.reduce((n, p) => n + (p.logins ?? 0), 0);

  const provCols: Column<Provider>[] = [
    { id: "name", header: "Provider", sort: (p) => p.name, cell: (p) => <span className="font-medium capitalize text-fg">{p.name}</span> },
    { id: "status", header: "Status", width: 120, sort: (p) => p.status ?? "", cell: (p) => (p.status ? <StatusPill tone={tone(p.status)}>{p.status}</StatusPill> : <span className="text-fg-4">—</span>) },
    { id: "logins", header: "Sign-ins (24h)", width: 130, align: "right", sort: (p) => p.logins ?? -1, cell: (p) => <span className="tabular">{fmt(p.logins)}</span> },
    { id: "share", header: "Share", width: 90, align: "right", sort: (p) => p.logins ?? -1, cell: (p) => <span className="text-fg-3 tabular">{total && p.logins !== null ? `${Math.round((p.logins / total) * 100)}%` : "—"}</span> },
  ];

  return (
    <div>
      <PageHeader title="Sign-in" desc="Who's signing in, through which provider, how often it fails, and the emergency sign-out for one account." actions={<Refresh loading={d.loading} onClick={() => void d.reload()} />} />
      <PageBody>
        {d.error && !a && <Callout tone="bad" title="Couldn't load the auth overview" action={<Button size="xs" variant="secondary" onClick={() => void d.reload()}>Retry</Button>}>{d.error}</Callout>}
        <StatStrip
          items={[
            { label: "Active sessions", value: fmt(a?.sessions), sub: a?.accounts !== null && a?.accounts !== undefined ? `across ${a.accounts.toLocaleString()} accounts` : undefined },
            { label: "Sign-ins (24h)", value: fmt(a?.logins), sub: "Successful" },
            { label: "Failure rate (24h)", value: failRate === null ? "—" : `${(failRate * 100).toFixed(1)}%`, sub: `${fmt(a?.failures)} failed attempts`, tone: failRate !== null && failRate > 0.1 ? "bad" : failRate !== null && failRate > 0.05 ? "warn" : undefined },
            { label: "Token freshness", value: <span className="capitalize">{a?.freshness ?? "—"}</span>, sub: "Signing keys and refresh", tone: a && toneOf(a.freshness) !== "ok" && a.freshness !== "—" ? "warn" : undefined },
          ]}
        />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(380px,1fr)]">
          <ChartPanel title="Sign-ins per hour" meta={a?.series.length ? `last ${a.series.length} hours` : undefined} empty={!d.loading && !a?.series.length}>
            <Columns data={a?.series ?? []} height={160} labelAt={(i) => hoursAgo(i, a?.series.length ?? 0)} />
          </ChartPanel>
          <div className="min-w-0">
            <SubHeading>Providers</SubHeading>
            <DataTable label="Providers" rows={providers} columns={provCols} rowKey={(p) => p.name} loading={d.loading} error={d.error} onRetry={() => void d.reload()} empty={{ title: "No provider data" }} quietFooter defaultSort={{ id: "logins", dir: "desc" }} />
          </div>
        </div>
        <div className="max-w-[1000px]">
          <SettingsSection title="Compromised account" desc="Revokes every session of one account through the auth service, including refresh tokens. Their account and data are untouched; to lock them out too, ban them from their profile.">
            <DangerZone title="Emergency sign-out">
              <div className="flex items-start gap-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <PersonSlot who={who} onPick={setWho} onClear={() => setWho(null)} placeholder="Find the account" />
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  icon={<LogOut className="size-3.5" />}
                  disabled={!who}
                  onClick={() =>
                    who &&
                    askConfirm({
                      title: "Sign out everywhere",
                      target: who.label,
                      targetSub: who.id,
                      risk: "high",
                      effects: ["Every session and refresh token of this account is revoked.", "They have to sign in again on each device."],
                      confirmLabel: "Revoke all sessions",
                      run: () => adminApi.revokeUserAuthSessions(who.id),
                      success: "Sessions revoked",
                      invalidates: ["auth", "users"],
                      after: () => setWho(null),
                    })
                  }
                >
                  Revoke…
                </Button>
              </div>
            </DangerZone>
          </SettingsSection>
        </div>
        <RawJson value={a?.rec} title="auth/overview response" />
      </PageBody>
    </div>
  );
}

/* -------------------------------------------------------------------- chloe */

export function ChloeSection() {
  const d = useChloe();
  const c = d.data;
  const openEntity = useAdmin((s) => s.openEntity);
  const [who, setWho] = useState<Recipient | null>(null);
  const quota = useQuota(who?.id ?? null);
  const [next, setNext] = useState("");
  const [actionId, setActionId] = useState("");
  const q = quota.data;
  const limit = pickAdminNumber(q, ["quota", "limit", "daily_quota"]);
  const used = pickAdminNumber(q, ["used_today", "used", "count"]);
  const people = useUsers();
  const recentPeople = [...(people.data?.rows ?? [])].sort((a, b) => (lastSeen(b) ?? 0) - (lastSeen(a) ?? 0)).slice(0, 5);
  const n = Number(next);
  const invalid = !!next && (!Number.isFinite(n) || n < 0);

  return (
    <div>
      <PageHeader title="Chloe" desc="Assistant usage across the platform, per-person daily quotas, and expiring stuck actions." actions={<Refresh loading={d.loading} onClick={() => void d.reload()} />} />
      <PageBody>
        {d.error && !c && <Callout tone="bad" title="Couldn't load the Chloe overview" action={<Button size="xs" variant="secondary" onClick={() => void d.reload()}>Retry</Button>}>{d.error}</Callout>}
        <StatStrip
          items={[
            { label: "Actions today", value: fmt(c?.today), sub: c?.quotaTotal ? `${Math.round(((c.today ?? 0) / c.quotaTotal) * 100)}% of combined quota` : undefined },
            { label: "Pending", value: fmt(c?.pending), sub: "Waiting to run", tone: c?.pending && c.pending > 20 ? "warn" : undefined },
            { label: "Running", value: fmt(c?.active), sub: "In progress now" },
            { label: "People using Chloe", value: fmt(c?.users), sub: "With a quota record" },
            { label: "Quota hits", value: fmt(c?.quotaHits), sub: "Ran out today" },
          ]}
        />
        <ChartPanel title="Actions per day" meta={c?.series.length ? `last ${c.series.length} days` : undefined} empty={!d.loading && !c?.series.length}>
          <Columns data={c?.series ?? []} height={140} labelAt={(i) => daysAgo(i, c?.series.length ?? 0)} />
        </ChartPanel>
        <div className="max-w-[1000px]">
          <SettingsSection title="Quota for one person" desc="See how much of their daily Chloe quota someone has used, and raise or lower it. Each change asks first.">
            <Field label="Person" aside={who ? <button type="button" className="hover:text-fg" onClick={() => openEntity({ kind: "user", id: who.id, label: who.label })}>Open profile</button> : undefined}>
              <PersonSlot who={who} onPick={setWho} onClear={() => setWho(null)} placeholder="Find a person" />
            </Field>
            {!who && recentPeople.length > 0 && (
              <div>
                <div className="mb-1 text-[11.5px] text-fg-3">Recently active</div>
                <div className="divide-y divide-line rounded-md border border-line">
                  {recentPeople.map((u) => (
                    <button key={rowId(u, "user_id")} type="button" onClick={() => setWho({ id: rowId(u, "user_id"), label: userTarget(u) })} className="flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left hover:bg-white/[0.03]">
                      <Avatar name={userDisplayName(u)} hue={hueFor(userDisplayName(u))} size={20} />
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{userDisplayName(u)}</span>
                      <RelTime at={lastSeen(u)} className="text-[11.5px] text-fg-3" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {who &&
              (quota.error && !q ? (
                <Callout tone="bad" title="Couldn't load the quota" action={<Button size="xs" variant="secondary" onClick={() => void quota.reload()}>Retry</Button>}>
                  {quota.error}
                </Callout>
              ) : (
                <>
                  <PropertyList
                    items={[
                      ["Used today", quota.loading && !q ? "…" : <span key="u" className="tabular">{used ?? 0}{limit !== null ? ` of ${limit}` : ""}</span>],
                      ["Daily limit", limit === null ? "Default" : String(limit)],
                      ["Resets", <RelTime key="r" at={toTime(q?.resets_at ?? q?.reset_at)} />],
                    ]}
                  />
                  {limit !== null && <UseMeter value={used ?? 0} max={limit} />}
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!next || invalid) return;
                      setQuota(who.id, who.label, limit, n, { after: () => setNext("") });
                    }}
                  >
                    <Field label="New daily quota" error={invalid ? "Use a whole number, 0 or more" : null} className="flex-1">
                      <TextInput value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="e.g. 100" invalid={invalid} />
                    </Field>
                    {[50, 100, 200].map((v) => (
                      <button key={v} type="button" onClick={() => setNext(String(v))} className="h-8 rounded-md border border-line px-2.5 text-[12px] text-fg-2 hover:border-line-2 hover:text-fg">
                        {v}
                      </button>
                    ))}
                    <Button type="submit" size="sm" variant="secondary" disabled={!next || invalid}>
                      Set…
                    </Button>
                  </form>
                </>
              ))}
          </SettingsSection>
          <SettingsSection title="Stuck actions" desc="The staff API has no list of pending actions, only the count above. Expire by id when someone reports one stuck.">
            <DangerZone title="Expire an action">
              <form
                className="flex items-end gap-2 px-4 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const id = actionId.trim();
                  if (!id) return;
                  askConfirm({
                    title: "Expire Chloe action",
                    target: id,
                    risk: "high",
                    effects: ["The action is cancelled and won't run.", "The person who asked for it sees it as expired."],
                    confirmLabel: "Expire action",
                    run: () => adminApi.expireChloeAction(id),
                    success: "Action expired",
                    invalidates: ["chloe"],
                    after: () => setActionId(""),
                  });
                }}
              >
                <Field label="Action id" className="flex-1">
                  <TextInput value={actionId} onChange={(e) => setActionId(e.target.value)} placeholder="act_…" className="font-mono text-[12px]" />
                </Field>
                <Button type="submit" size="sm" variant="danger" disabled={!actionId.trim()}>
                  Expire…
                </Button>
              </form>
            </DangerZone>
          </SettingsSection>
        </div>
        <RawJson value={c?.rec} title="chloe/overview response" />
      </PageBody>
    </div>
  );
}

/* ----------------------------------------------------------------- hotfixes */

export function HotfixesSection() {
  const list = useUpdates();
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [version, setVersion] = useState("");
  const [body, setBody] = useState("");
  const rows = list.data ?? [];
  const latest = rows[0];

  const cols: Column<Rec>[] = [
    {
      id: "title",
      header: "Notice",
      sort: (r) => pickAdminString(r, ["title", "name"], ""),
      cell: (r) => (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-fg">{pickAdminString(r, ["title", "name"])}</span>
            {r === latest && <StatusPill tone="info">Latest</StatusPill>}
          </div>
          {pickAdminString(r, ["body", "notes"], "") && <div className="truncate text-[11px] text-fg-3">{pickAdminString(r, ["body", "notes"])}</div>}
        </div>
      ),
    },
    { id: "version", header: "Version", width: 120, sort: (r) => pickAdminString(r, ["version"], ""), cell: (r) => <Mono>{pickAdminString(r, ["version"], "") || "—"}</Mono> },
    { id: "published", header: "Published", width: 120, sort: (r) => -(toTime(r.created_at) ?? 0), cell: (r) => <RelTime at={toTime(r.created_at)} /> },
  ];

  const publish = () => {
    if (!title.trim()) return;
    askConfirm({
      title: "Publish hotfix notice",
      target: `${title.trim()}${version.trim() ? ` · ${version.trim()}` : ""}`,
      risk: "high",
      effects: ["Every launcher shows it on its next check.", "It can't be unpublished from the console."],
      confirmLabel: "Publish",
      run: () => adminApi.createUpdate({ title: title.trim(), body: body.trim(), ...(version.trim() ? { version: version.trim() } : {}) }),
      success: "Hotfix notice published",
      invalidates: ["updates"],
      after: () => {
        setTitle("");
        setVersion("");
        setBody("");
        setComposing(false);
      },
    });
  };

  return (
    <div>
      <PageHeader
        title="Hotfix notices"
        meta={<span className="font-mono text-[12px] text-fg-3 tabular">{rows.length}</span>}
        desc="Notices every launcher shows on its next check. They can't be unpublished from here, so read the preview."
        actions={
          <>
            <Refresh loading={list.loading} onClick={() => void list.reload()} />
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setComposing(true)}>
              New notice
            </Button>
          </>
        }
      />
      <PageBody>
        <DataTable label="Hotfix notices" rows={rows} columns={cols} rowKey={(r) => pickAdminString(r, ["id", "version"], pickAdminString(r, ["title"], ""))} loading={list.loading} error={list.error} onRetry={() => void list.reload()} empty={{ title: "Nothing published yet", action: <Button size="xs" variant="secondary" onClick={() => setComposing(true)}>New notice</Button> }} />
      </PageBody>
      <DetailDrawer
        open={composing}
        onClose={() => setComposing(false)}
        label="New hotfix notice"
        header={<EntityHeader title="New hotfix notice" sub="Shown by every launcher on its next check" />}
        footer={
          <>
            <span className="mr-auto text-[11.5px] text-fg-3">{title.trim() ? "Publishing asks once more." : "A title is required."}</span>
            <Button size="sm" variant="ghost" onClick={() => setComposing(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={!title.trim()} onClick={publish}>
              Publish…
            </Button>
          </>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            publish();
          }}
        >
          <Field label="Title">
            <TextInput autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Guild sync fix" />
          </Field>
          <Field label="Version" hint="Optional.">
            <TextInput value={version} onChange={(e) => setVersion(e.target.value)} placeholder={pickAdminString(latest, ["version"], "0.9.5")} className="font-mono text-[12px]" />
          </Field>
          <Field label="Notes">
            <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="What changed and who it affects" />
          </Field>
          <div>
            <SubHeading>Launcher preview</SubHeading>
            <div className="flex items-start gap-3 rounded-md border border-line bg-ink-2 px-3 py-2.5">
              <Wrench className="mt-0.5 size-4 shrink-0 text-info" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-fg">
                  {title.trim() || <span className="text-fg-4">Title</span>}
                  {version.trim() && <span className="ml-2 font-mono text-[11px] font-normal text-info">{version.trim()}</span>}
                </div>
                <div className="mt-0.5 whitespace-pre-wrap text-[12px] text-fg-2">{body.trim() || <span className="text-fg-4">Notes</span>}</div>
              </div>
            </div>
          </div>
        </form>
      </DetailDrawer>
    </div>
  );
}

/* ------------------------------------------------------------------ reports */

const KINDS = [
  { value: "users_summary", label: "Users summary", desc: "Totals, new this week, banned, active in 24h." },
  { value: "guilds_summary", label: "Guilds summary", desc: "Totals, unlisted, verified." },
  { value: "chloe_usage", label: "Chloe usage", desc: "Actions, people, quota hits." },
  { value: "security_sessions", label: "Security sessions", desc: "Session spread across devices and IPs." },
];
type Kind = (typeof KINDS)[number];

const kindLabel = (k: unknown) => KINDS.find((x) => x.value === k)?.label ?? String(k ?? "Report").replace(/_/g, " ");

const runReport = (k: Kind) =>
  askConfirm({
    title: "Run report",
    target: k.label,
    risk: "low",
    effects: ["Runs on the server; it only reads data.", "The result is saved to the history."],
    confirmLabel: "Run report",
    run: () => adminApi.runReport({ kind: k.value, persist: true }),
    success: "Report started",
    invalidates: ["reports"],
  });

export function ReportsSection() {
  const list = useReports();
  const [open, setOpen] = useState<string | null>(null);
  const rows = list.data ?? [];
  const lastOf = (kind: string) => rows.find((r) => r.kind === kind);
  const openRow = rows.find((r) => rowId(r, "report_id") === open);

  const kindCols: Column<Kind>[] = [
    { id: "label", header: "Report", width: "22%", cell: (k) => <span className="font-medium text-fg">{k.label}</span> },
    { id: "desc", header: "What it covers", cell: (k) => <span className="block truncate text-fg-3">{k.desc}</span> },
    { id: "last", header: "Last run", width: 120, cell: (k) => <RelTime at={toTime(lastOf(k.value)?.created_at)} empty="Never" /> },
    {
      id: "status",
      header: "Status",
      width: 120,
      cell: (k) => {
        const st = pickAdminString(lastOf(k.value), ["status"], "");
        return st ? <StatusPill tone={tone(st)}>{st}</StatusPill> : <span className="text-fg-4">—</span>;
      },
    },
    {
      id: "run",
      header: "",
      width: 90,
      align: "right",
      cell: (k) => (
        <Button size="xs" variant="secondary" icon={<Play className="size-3" />} onClick={() => runReport(k)}>
          Run
        </Button>
      ),
    },
  ];

  const histCols: Column<Rec>[] = [
    { id: "kind", header: "Report", sort: (r) => kindLabel(r.kind), cell: (r) => <span className="font-medium text-fg">{kindLabel(r.kind)}</span> },
    {
      id: "status",
      header: "Status",
      width: 120,
      sort: (r) => pickAdminString(r, ["status"], ""),
      cell: (r) => {
        const st = pickAdminString(r, ["status"], "");
        return <StatusPill tone={tone(st)}>{st || "—"}</StatusPill>;
      },
    },
    { id: "started", header: "Started", width: 120, sort: (r) => -(toTime(r.created_at) ?? 0), cell: (r) => <RelTime at={toTime(r.created_at)} /> },
    { id: "took", header: "Took", width: 80, align: "right", cell: (r) => <span className="text-fg-3 tabular">{duration(r)}</span> },
    { id: "id", header: "Report id", width: 170, cell: (r) => <CopyId id={rowId(r, "report_id")} short={14} /> },
  ];

  return (
    <div>
      <PageHeader title="Reports" desc="Server-side reports, saved to the history. Running one is safe; it only reads." actions={<Refresh loading={list.loading} onClick={() => void list.reload()} />} />
      <PageBody>
        <div>
          <SubHeading>Available reports</SubHeading>
          <DataTable label="Available reports" rows={KINDS} columns={kindCols} rowKey={(k) => k.value} quietFooter pageSize={0} />
        </div>
        <div>
          <SubHeading right={<span className="text-[11.5px] text-fg-3 tabular">{rows.length}</span>}>History</SubHeading>
          <DataTable
            label="Report history"
            rows={rows}
            columns={histCols}
            rowKey={(r) => rowId(r, "report_id")}
            loading={list.loading}
            error={list.error}
            onRetry={() => void list.reload()}
            empty={{ title: "No reports yet", body: "Run one above; results are kept here." }}
            onRowClick={(r) => setOpen(rowId(r, "report_id"))}
            activeKey={open}
          />
        </div>
      </PageBody>
      <DetailDrawer
        open={!!open}
        onClose={() => setOpen(null)}
        label="Report"
        width={520}
        header={
          <EntityHeader
            title={openRow ? kindLabel(openRow.kind) : "Report"}
            id={open ?? undefined}
            status={openRow && pickAdminString(openRow, ["status"], "") ? <StatusPill tone={tone(pickAdminString(openRow, ["status"], ""))}>{pickAdminString(openRow, ["status"], "")}</StatusPill> : undefined}
          />
        }
      >
        {open && <ReportDetail key={open} id={open} />}
      </DetailDrawer>
    </div>
  );
}

function duration(r: Rec | null) {
  const start = toTime(r?.created_at);
  const end = toTime(r?.completed_at);
  return start && end ? `${Math.max(1, Math.round((end - start) / 1000))} s` : "—";
}

function ReportDetail({ id }: { id: string }) {
  const d = useAdminLoad(async () => {
    const raw = await adminApi.getReport(id);
    return { report: asRecord(unwrapAdminData(raw)) ?? ({ id } as Rec), raw };
  }, id);
  const r = d.data?.report ?? null;
  const result = asRecord(r?.result) ?? asRecord(r?.data) ?? null;
  if (d.error && !r) {
    return (
      <Callout tone="bad" title="Couldn't load the report" action={<Button size="xs" variant="secondary" onClick={() => void d.reload()}>Retry</Button>}>
        {d.error}
      </Callout>
    );
  }
  if (!r) return <div className="py-6 text-center text-[12px] text-fg-3">Loading…</div>;
  return (
    <div>
      <SubHeading>Run</SubHeading>
      <PropertyList
        items={[
          ["Started", <RelTime key="s" at={toTime(r.created_at)} />],
          ["Finished", <RelTime key="f" at={toTime(r.completed_at)} />],
          ["Took", duration(r)],
          ["Error", pickAdminString(r, ["error", "message"], "")],
        ]}
      />
      {result && (
        <>
          <SubHeading>Result</SubHeading>
          <PropertyList
            labelWidth={180}
            items={Object.entries(result)
              .filter(([, v]) => v === null || typeof v !== "object")
              .map(([k, v]): [string, ReactNode] => [k.replace(/_/g, " "), <span key={k} className="tabular">{formatCell(v)}</span>])}
          />
        </>
      )}
      <div className="mt-5">
        <RawJson value={d.data?.raw} defaultOpen={!result} />
      </div>
    </div>
  );
}
