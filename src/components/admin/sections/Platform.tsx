import { useState } from "react";
import { LogOut, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Bars } from "@/components/ui/Charts";
import { Input } from "@/components/ui/kit";
import { adminApi } from "@/lib/adminApi";
import { asRecord, extractAdminRows, fullTime, pickAdminNumber, pickAdminSeries, pickAdminString, relTime, unwrapAdminData, unwrapAdminRecord, type Rec } from "@/lib/adminParse";
import { AdminPage, DataTable, ErrorNote, Field, KeyVals, Mono, Panel, RawJson, ReloadButton, StatTile, StatusChip, TextArea, useAdminConfirm, type Column } from "../ui";
import { toneOf, useAdminLoad } from "../hooks";

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString());

/* --------------------------------------------------------------------- auth */

function providersOf(o: Rec | null): { name: string; detail: string; status: string }[] {
  const p = o?.providers;
  if (Array.isArray(p)) {
    return p.map((item) => {
      if (typeof item === "string") return { name: item, detail: "", status: "" };
      const r = asRecord(item);
      const logins = pickAdminNumber(r, ["logins_24h", "logins", "count"]);
      return { name: pickAdminString(r, ["name", "id", "provider"]), detail: logins !== null ? `${logins.toLocaleString()} sign-ins (24h)` : "", status: pickAdminString(r, ["status", "state"], "") };
    });
  }
  const rec = asRecord(p);
  if (rec) return Object.entries(rec).map(([name, v]) => ({ name, detail: typeof v === "number" ? `${v.toLocaleString()} sign-ins` : "", status: typeof v === "string" ? v : "" }));
  return [];
}

export function AuthSection() {
  const { ask, dialog } = useAdminConfirm();
  const d = useAdminLoad(async () => {
    const raw = await adminApi.authOverview();
    return { o: unwrapAdminRecord(raw) ?? asRecord(raw), raw };
  }, "auth");
  const o = d.data?.o ?? null;
  const [userId, setUserId] = useState("");
  const providers = providersOf(o);
  const logins = pickAdminSeries(o, ["logins_series", "series", "logins_by_hour"]);

  return (
    <AdminPage title="Auth" hint="Sign-in health, providers, and the emergency sign-out for one account." actions={<ReloadButton onClick={() => void d.reload()} loading={d.loading} />}>
      {d.error && <ErrorNote message={d.error} onRetry={() => void d.reload()} />}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Active sessions" value={num(pickAdminNumber(o, ["active_sessions", "sessions", "session_count"]))} />
        <StatTile label="Accounts" value={num(pickAdminNumber(o, ["users", "user_count", "accounts"]))} />
        <StatTile label="Sign-ins (24h)" value={num(pickAdminNumber(o, ["logins_24h", "logins", "successful_logins_24h"]))} spark={logins} tone="ok" />
        <StatTile label="Failures (24h)" value={num(pickAdminNumber(o, ["failures_24h", "failures", "failed_logins_24h"]))} tone="bad" sub={`Freshness: ${pickAdminString(o, ["freshness", "status", "state"])}`} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Providers">
          {providers.length ? (
            <ul className="divide-y divide-line">
              {providers.map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="text-[13px] capitalize text-fg">{p.name}</div>
                    {p.detail && <div className="text-[11.5px] text-fg-3">{p.detail}</div>}
                  </div>
                  {p.status && <StatusChip tone={toneOf(p.status)}>{p.status}</StatusChip>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="py-4 text-[12.5px] text-fg-3">{d.loading ? "Loading…" : "No provider data"}</div>
          )}
          {logins.length > 3 && (
            <div className="mt-4 border-t border-line pt-4">
              <div className="mb-6 text-[11px] font-medium uppercase tracking-[0.08em] text-fg-3">Sign-ins, last {logins.length} hours</div>
              <Bars values={logins} labels={logins.map((_, i) => (i % 6 === 0 ? `-${logins.length - i}h` : "\u00a0"))} highlight={logins.length - 1} height={88} />
            </div>
          )}
        </Panel>
        <Panel title="Sign someone out everywhere" hint="Revokes every session of one account. Use it when an account is compromised.">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const id = userId.trim();
              if (!id) return;
              ask({
                title: "Revoke all sessions",
                target: id,
                body: "They're signed out on every device and have to sign in again.",
                confirmLabel: "Revoke all",
                danger: true,
                run: () => adminApi.revokeUserAuthSessions(id),
                success: "Sessions revoked",
                after: () => {
                  setUserId("");
                  void d.reload();
                },
              });
            }}
          >
            <Field label="User id" className="flex-1">
              <Input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="usr_…" className="font-mono text-[12px]" />
            </Field>
            <Button type="submit" variant="danger" icon={<LogOut className="size-3.5" />} disabled={!userId.trim()}>
              Revoke…
            </Button>
          </form>
        </Panel>
      </div>
      <div className="mt-6">
        <RawJson value={d.data?.raw} title="Auth overview" />
      </div>
      {dialog}
    </AdminPage>
  );
}

/* -------------------------------------------------------------------- chloe */

export function ChloeSection() {
  const { ask, dialog } = useAdminConfirm();
  const d = useAdminLoad(async () => {
    const raw = await adminApi.chloeOverview();
    return { o: unwrapAdminRecord(raw) ?? asRecord(raw), raw };
  }, "chloe");
  const o = d.data?.o ?? null;
  const [userId, setUserId] = useState("");
  const [quota, setQuota] = useState<{ user: string; data: Rec | null; raw: unknown; error: string | null; loading: boolean } | null>(null);
  const [newQuota, setNewQuota] = useState("");
  const [actionId, setActionId] = useState("");

  const lookup = async (id: string) => {
    setQuota({ user: id, data: null, raw: null, error: null, loading: true });
    try {
      const raw = await adminApi.getChloeQuota(id);
      setQuota({ user: id, data: asRecord(unwrapAdminData(raw)) ?? asRecord(raw), raw, error: null, loading: false });
    } catch (e) {
      setQuota({ user: id, data: null, raw: null, error: e instanceof Error ? e.message : "Lookup failed", loading: false });
    }
  };

  const q = quota?.data ?? null;
  return (
    <AdminPage title="Chloe" hint="Assistant usage, per-user quotas, and expiring stuck actions." actions={<ReloadButton onClick={() => void d.reload()} loading={d.loading} />}>
      {d.error && <ErrorNote message={d.error} onRetry={() => void d.reload()} />}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Pending actions" value={num(pickAdminNumber(o, ["pending", "pending_actions", "queue"]))} tone="warn" />
        <StatTile label="Active actions" value={num(pickAdminNumber(o, ["active", "active_actions"]))} />
        <StatTile label="Users" value={num(pickAdminNumber(o, ["users", "user_count", "active_users"]))} />
        <StatTile label="Actions today" value={num(pickAdminNumber(o, ["actions_today", "actions"]))} sub={`Quota hits: ${num(pickAdminNumber(o, ["quota_hits", "quota_exceeded"]))}`} spark={pickAdminSeries(o, ["actions_series", "series"])} tone="info" />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="User quota" hint="Daily Chloe actions allowed for one account.">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (userId.trim()) void lookup(userId.trim());
            }}
          >
            <Field label="User id" className="flex-1">
              <Input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="usr_…" className="font-mono text-[12px]" icon={<Search className="size-4" />} />
            </Field>
            <Button type="submit" loading={quota?.loading} disabled={!userId.trim()}>
              Look up
            </Button>
          </form>
          {quota?.error && (
            <div className="mt-3">
              <ErrorNote message={quota.error} />
            </div>
          )}
          {q && quota && (
            <div className="mt-4 space-y-4">
              <KeyVals
                items={[
                  ["Quota", num(pickAdminNumber(q, ["quota", "limit", "daily_quota"]))],
                  ["Used today", num(pickAdminNumber(q, ["used_today", "used", "count"]))],
                  ["Resets", relTime(q.resets_at ?? q.reset_at)],
                  ["User", <Mono key="u">{quota.user}</Mono>],
                ]}
              />
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = Number(newQuota);
                  if (!newQuota || !Number.isFinite(n) || n < 0) return;
                  const id = quota.user;
                  ask({
                    title: "Set Chloe quota",
                    target: id,
                    body: `Daily quota goes from ${num(pickAdminNumber(q, ["quota", "limit", "daily_quota"]))} to ${n.toLocaleString()}.`,
                    confirmLabel: "Set quota",
                    run: () => adminApi.setChloeQuota(id, { quota: n }),
                    success: "Quota updated",
                    after: () => {
                      setNewQuota("");
                      void lookup(id);
                      void d.reload();
                    },
                  });
                }}
              >
                <Field label="New daily quota" className="w-40">
                  <Input value={newQuota} onChange={(e) => setNewQuota(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="100" />
                </Field>
                <Button type="submit" variant="primary" disabled={!newQuota}>
                  Set quota…
                </Button>
              </form>
              <RawJson value={quota.raw} />
            </div>
          )}
        </Panel>
        <Panel title="Expire an action" hint="Stops a stuck or unwanted pending Chloe action.">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const id = actionId.trim();
              if (!id) return;
              ask({
                title: "Expire Chloe action",
                target: id,
                body: "The action is cancelled and won't run.",
                confirmLabel: "Expire action",
                danger: true,
                run: () => adminApi.expireChloeAction(id),
                success: "Action expired",
                after: () => {
                  setActionId("");
                  void d.reload();
                },
              });
            }}
          >
            <Field label="Action id" className="flex-1">
              <Input value={actionId} onChange={(e) => setActionId(e.target.value)} placeholder="act_…" className="font-mono text-[12px]" />
            </Field>
            <Button type="submit" variant="danger" disabled={!actionId.trim()}>
              Expire…
            </Button>
          </form>
        </Panel>
      </div>
      <div className="mt-6">
        <RawJson value={d.data?.raw} title="Chloe overview" />
      </div>
      {dialog}
    </AdminPage>
  );
}

/* ----------------------------------------------------------------- hotfixes */

export function HotfixesSection() {
  const { ask, dialog } = useAdminConfirm();
  const list = useAdminLoad(async () => extractAdminRows(await adminApi.listUpdates()), "updates");
  const [title, setTitle] = useState("");
  const [version, setVersion] = useState("");
  const [body, setBody] = useState("");

  const columns: Column<Rec>[] = [
    {
      key: "title",
      header: "Update",
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate text-fg">{pickAdminString(r, ["title", "name"])}</div>
          {pickAdminString(r, ["body", "notes"], "") && <div className="truncate text-[11.5px] text-fg-3">{pickAdminString(r, ["body", "notes"])}</div>}
        </div>
      ),
    },
    { key: "version", header: "Version", render: (r) => <Mono>{pickAdminString(r, ["version"])}</Mono> },
    { key: "when", header: "Published", className: "whitespace-nowrap", render: (r) => <span title={fullTime(r.created_at)}>{relTime(r.created_at)}</span> },
  ];

  return (
    <AdminPage title="Hotfixes" hint="Platform update and hotfix notices players see in the launcher." actions={<ReloadButton onClick={() => void list.reload()} loading={list.loading} />}>
      <Panel title="Publish a notice" className="mb-4">
        <form
          className="grid gap-3 md:grid-cols-[1fr_200px]"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            ask({
              title: "Publish hotfix notice",
              target: `${title.trim()}${version.trim() ? ` · ${version.trim()}` : ""}`,
              body: "Every launcher shows it on next check. It can't be unpublished from here.",
              confirmLabel: "Publish",
              run: () => adminApi.createUpdate({ title: title.trim(), body: body.trim(), ...(version.trim() ? { version: version.trim() } : {}) }),
              success: "Hotfix notice published",
              after: () => {
                setTitle("");
                setVersion("");
                setBody("");
                void list.reload();
              },
            });
          }}
        >
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Guild sync fix" />
          </Field>
          <Field label="Version (optional)">
            <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="0.9.5" className="font-mono text-[12px]" />
          </Field>
          <Field label="Notes" className="md:col-span-2">
            <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="What changed and who it affects" />
          </Field>
          <div>
            <Button type="submit" variant="primary" size="sm" disabled={!title.trim()}>
              Publish…
            </Button>
          </div>
        </form>
      </Panel>
      <DataTable columns={columns} rows={list.data ?? []} rowKey={(r, i) => pickAdminString(r, ["id", "version"], String(i))} loading={list.loading} error={list.error} onRetry={() => void list.reload()} empty="Nothing published yet" />
      {dialog}
    </AdminPage>
  );
}
