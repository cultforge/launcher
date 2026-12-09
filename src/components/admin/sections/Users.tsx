import { useState } from "react";
import { Ban, LogOut, Search, ShieldCheck, ShieldOff, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Input, Segmented } from "@/components/ui/kit";
import { Drawer } from "@/components/ui/Overlay";
import { adminApi } from "@/lib/adminApi";
import { asRecord, extractAdminRows, pickAdminBool, pickAdminString, relTime, rowId, stringList, unwrapAdminData, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { hueFor } from "@/backend/sidecar";
import { AdminPage, CopyId, DataTable, ErrorNote, KeyVals, Mono, RawJson, ReloadButton, StatusChip, Toolbar, useAdminConfirm, type Column, type ConfirmSpec } from "../ui";
import { useAdminLoad } from "../hooks";

type Filter = "all" | "banned" | "admin";

const isBanned = (u: Rec) => pickAdminBool(u, ["is_banned", "banned"]) === true;
const isAdmin = (u: Rec) => pickAdminBool(u, ["admin", "is_admin"]) === true || stringList(u.roles).some((r) => /admin/i.test(r));
const target = (u: Rec) => {
  const h = userHandle(u);
  return h ? `@${h}` : userDisplayName(u);
};

function StatusOf({ u }: { u: Rec }) {
  if (isBanned(u)) return <StatusChip tone="bad">Banned</StatusChip>;
  if (pickAdminBool(u, ["is_active", "active"]) === false) return <StatusChip tone="warn">Inactive</StatusChip>;
  return <StatusChip tone="ok">Active</StatusChip>;
}

export function UsersSection() {
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The confirm dialog lives outside the drawer (a transformed parent would trap its fixed overlay).
  const { ask, dialog } = useAdminConfirm();

  const list = useAdminLoad(async () => {
    const raw = await adminApi.listUsers({ limit: 100, q, banned: filter === "banned" ? true : undefined, admin: filter === "admin" ? true : undefined });
    return extractAdminRows(raw).filter((r) => rowId(r, "user_id"));
  }, `${q}|${filter}`);
  const rows = list.data ?? [];

  const columns: Column<Rec>[] = [
    {
      key: "user",
      header: "User",
      render: (u) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={userDisplayName(u)} hue={hueFor(userDisplayName(u))} size={26} />
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{userDisplayName(u)}</div>
            <div className="truncate text-[11.5px] text-fg-3">{userHandle(u) ? `@${userHandle(u)}` : rowId(u, "user_id")}</div>
          </div>
        </div>
      ),
    },
    { key: "email", header: "Email", render: (u) => <span className="selectable">{pickAdminString(u, ["email"])}</span> },
    { key: "type", header: "Account", render: (u) => <span className="capitalize">{pickAdminString(u, ["account_type", "type"]).replace(/_/g, " ")}</span> },
    { key: "joined", header: "Joined", render: (u) => relTime(u.created_at ?? u.joined_at) },
    { key: "seen", header: "Last seen", render: (u) => relTime(u.last_seen_at ?? u.last_login_at) },
    { key: "status", header: "Status", render: (u) => <StatusOf u={u} /> },
    {
      key: "role",
      header: "Role",
      render: (u) =>
        isAdmin(u) ? (
          <StatusChip tone="accent">Admin</StatusChip>
        ) : (
          <span className="text-fg-3">{stringList(u.roles).join(", ") || pickAdminString(u, ["ext_rank", "role"])}</span>
        ),
    },
  ];

  const openUser = (id: string) => {
    setSelected(id);
    setDrawerOpen(true);
  };

  return (
    <AdminPage title="Users" hint="Search accounts, moderate, manage roles and sessions. Open a row for details." actions={<ReloadButton onClick={() => void list.reload()} loading={list.loading} />}>
      <Toolbar>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(draft.trim());
          }}
        >
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Name, handle, email or id"
            icon={<Search className="size-4" />}
            wrapClassName="w-72"
            right={
              draft ? (
                <button
                  type="button"
                  aria-label="Clear"
                  className="text-fg-3 hover:text-fg"
                  onClick={() => {
                    setDraft("");
                    setQ("");
                  }}
                >
                  <X className="size-3.5" />
                </button>
              ) : undefined
            }
          />
          <Button type="submit" size="md" variant="secondary">
            Search
          </Button>
        </form>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "banned", label: "Banned" },
            { value: "admin", label: "Admins" },
          ]}
        />
        <span className="ml-auto text-[12px] text-fg-3 tabular">{list.loading ? "" : `${rows.length} shown`}</span>
      </Toolbar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(u) => rowId(u, "user_id")}
        loading={list.loading}
        error={list.error}
        onRetry={() => void list.reload()}
        empty={q ? `No users match "${q}"` : "No users"}
        onRowClick={(u) => openUser(rowId(u, "user_id"))}
        selected={drawerOpen ? selected : null}
      />
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} label="User detail" width={480}>
        {selected && <UserDetail key={selected} id={selected} ask={ask} onClose={() => setDrawerOpen(false)} onChanged={() => void list.reload()} />}
      </Drawer>
      {dialog}
    </AdminPage>
  );
}

function UserDetail({ id, ask, onClose, onChanged }: { id: string; ask: (s: ConfirmSpec) => void; onClose: () => void; onChanged: () => void }) {
  const detail = useAdminLoad(async () => {
    const [u, s] = await Promise.all([adminApi.getUser(id), adminApi.listUserSessions(id).catch(() => null)]);
    return { user: asRecord(unwrapAdminData(u)) ?? { id }, sessions: extractAdminRows(s), raw: { user: u, sessions: s } };
  }, id);
  const u = detail.data?.user ?? null;
  const sessions = detail.data?.sessions ?? [];
  const refresh = () => {
    void detail.reload();
    onChanged();
  };
  const act = (spec: Omit<ConfirmSpec, "after">) => ask({ ...spec, after: refresh });

  const name = u ? userDisplayName(u) : id;
  const handle = u ? userHandle(u) : "";
  const tgt = u ? target(u) : id;
  const banned = u ? isBanned(u) : false;
  const admin = u ? isAdmin(u) : false;

  return (
    <>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <Avatar name={name} hue={hueFor(name)} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-fg">{name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-3">
            {handle && <span>@{handle}</span>}
            <CopyId id={id} />
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {detail.error && <ErrorNote message={detail.error} onRetry={() => void detail.reload()} />}
        {!u && detail.loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-4 animate-pulse rounded bg-white/[0.05]" />
            ))}
          </div>
        ) : u ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              <StatusOf u={u} />
              {admin && <StatusChip tone="accent">Platform admin</StatusChip>}
              {stringList(u.roles)
                .filter((r) => !/platform_admin/.test(r))
                .map((r) => (
                  <StatusChip key={r} tone="neutral">
                    {r}
                  </StatusChip>
                ))}
            </div>
            <KeyVals
              items={[
                ["Email", <span key="e" className="selectable">{pickAdminString(u, ["email"])}</span>],
                ["Account", <span key="a" className="capitalize">{pickAdminString(u, ["account_type", "type"]).replace(/_/g, " ")}</span>],
                ["Joined", relTime(u.created_at ?? u.joined_at)],
                ["Last seen", relTime(u.last_seen_at ?? u.last_login_at)],
                ["Country", pickAdminString(u, ["country", "country_code"])],
                ["Guilds", pickAdminString(u, ["guild_count", "guilds"])],
                ...(banned ? ([["Ban reason", pickAdminString(u, ["ban_reason", "reason"])]] as [string, string][]) : []),
              ]}
            />

            <div>
              <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-fg-3">Moderation</div>
              <div className="flex flex-wrap gap-2">
                {banned ? (
                  <Button
                    size="sm"
                    icon={<UserCheck className="size-3.5" />}
                    onClick={() => act({ title: "Unban user", target: tgt, body: "They can sign in again right away.", confirmLabel: `Unban ${tgt}`, run: () => adminApi.unbanUser(id), success: "User unbanned" })}
                  >
                    Unban
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<Ban className="size-3.5" />}
                    onClick={() =>
                      act({
                        title: "Ban user",
                        target: tgt,
                        body: "They lose access to CultForge until unbanned. Their sessions end.",
                        reason: { label: "Reason (shown in the audit log)", placeholder: "e.g. spam in guild chat" },
                        confirmLabel: `Ban ${tgt}`,
                        danger: true,
                        run: (reason) => adminApi.banUser(id, reason ? { reason } : undefined),
                        success: "User banned",
                      })
                    }
                  >
                    Ban
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  icon={<LogOut className="size-3.5" />}
                  onClick={() => act({ title: "Revoke all sessions", target: tgt, body: "Signs them out on every device.", confirmLabel: "Revoke all", danger: true, run: () => adminApi.revokeAllUserSessions(id), success: "Sessions revoked" })}
                >
                  Revoke all sessions
                </Button>
                {admin ? (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<ShieldOff className="size-3.5" />}
                    onClick={() =>
                      act({
                        title: "Revoke platform admin",
                        target: tgt,
                        body: "Removes every staff permission. The last platform admin can't be removed.",
                        typeToConfirm: handle || id,
                        confirmLabel: "Revoke admin",
                        danger: true,
                        run: () => adminApi.setUserRoles(id, { revoke_admin: true }),
                        success: "Admin revoked",
                      })
                    }
                  >
                    Revoke admin
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    icon={<ShieldCheck className="size-3.5" />}
                    onClick={() =>
                      act({
                        title: "Grant platform admin",
                        target: tgt,
                        body: "Grants full staff access, including this console and every action in it.",
                        typeToConfirm: handle || id,
                        confirmLabel: "Grant admin",
                        danger: true,
                        run: () => adminApi.setUserRoles(id, { grant_admin: true }),
                        success: "Admin granted",
                      })
                    }
                  >
                    Grant admin
                  </Button>
                )}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.08em] text-fg-3">
                <span>Sessions</span>
                <span className="tabular">{sessions.length}</span>
              </div>
              {sessions.length ? (
                <ul className="space-y-1.5">
                  {sessions.map((s, i) => {
                    const sid = pickAdminString(s, ["id", "session_id", "jti"], String(i));
                    return (
                      <li key={sid} className="flex items-center gap-3 rounded-xl border border-line bg-ink-2 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px] text-fg">
                            {pickAdminString(s, ["platform", "client", "ua", "user_agent"], "Session")}
                          </div>
                          <div className="truncate text-[11px] text-fg-3">
                            <Mono className="text-[10.5px]">{pickAdminString(s, ["ip", "ip_address"])}</Mono>
                            {s.country ? ` · ${String(s.country)}` : ""} · used {relTime(s.last_used_at ?? s.created_at)}
                          </div>
                        </div>
                        <Button
                          size="xs"
                          variant="ghost"
                          className="text-bad hover:text-bad"
                          onClick={() => act({ title: "Revoke session", target: `${tgt} · ${pickAdminString(s, ["platform", "client"], sid)}`, body: "Signs them out of this one device.", confirmLabel: "Revoke session", danger: true, run: () => adminApi.revokeSession(sid), success: "Session revoked" })}
                        >
                          Revoke
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12px] text-fg-3">No active sessions</div>
              )}
            </div>
            <RawJson value={detail.data?.raw} title="Raw JSON" />
          </>
        ) : null}
      </div>
    </>
  );
}
