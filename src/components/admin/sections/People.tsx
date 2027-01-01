/**
 * People: the account directory as a table. Search, filter chips with
 * counts, sortable columns, keyboard (j/k, Enter, x), row menus and bulk
 * actions where they're safe: copy ids, notify, sign out everywhere. Bans
 * stay one at a time, from the profile, so each gets its own reason.
 */
import { useMemo, useState } from "react";
import { Ban, Clock, Copy, ExternalLink, LogOut, Megaphone, RefreshCw, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { adminApi } from "@/lib/adminApi";
import { pickAdminString, rowId, stringList, toTime, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { CopyId, RelTime, StatusPill } from "@/components/adminkit/bits";
import { PageBody, PageHeader } from "@/components/adminkit/shell";
import { BulkBar, DataTable, EntityCell, FilterChip, SearchField, Toolbar, ToolbarDivider, type Column } from "@/components/adminkit/table";
import { banUser, each, listNames, signOutEverywhere, SUSPENSIONS, suspendUser, unbanUser, unsuspendUser, userTarget } from "../actions";
import { askConfirm } from "../confirmStore";
import { isBanned, isInactive, isStaffAdmin, lastSeen, suspendedUntil, useUsers, type UserFilter } from "../feeds";
import { useDebounced } from "../hooks";
import { composeTo } from "../intent";

type View = "all" | "recent" | "banned" | "admin" | "inactive";

const DAY = 86_400_000;

export function PersonStatus({ u }: { u: Rec }) {
  if (isBanned(u)) return <StatusPill tone="bad">Banned</StatusPill>;
  if (suspendedUntil(u)) return <StatusPill tone="warn">Suspended</StatusPill>;
  if (isInactive(u)) return <StatusPill tone="warn">Inactive</StatusPill>;
  return <StatusPill tone="ok">Active</StatusPill>;
}

export function PeopleSection() {
  const now = useNow(60_000);
  const openEntity = useAdmin((s) => s.openEntity);
  const [draft, setDraft] = useState("");
  const q = useDebounced(draft.trim(), 300);
  const [facet, setFacet] = useState<View>("all");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const server: UserFilter = facet === "banned" ? "banned" : facet === "admin" ? "admin" : "all";
  const list = useUsers(q, server);
  const all = useUsers(q, "all");

  const counts = useMemo(() => {
    const base = all.data?.rows ?? [];
    return {
      all: all.data?.total ?? base.length,
      recent: base.filter((u) => (lastSeen(u) ?? 0) > now - DAY).length,
      banned: base.filter(isBanned).length,
      admin: base.filter(isStaffAdmin).length,
      inactive: base.filter(isInactive).length,
    };
  }, [all.data, now]);
  const base = all.data?.rows ?? [];
  const source = server === "all" ? base : (list.data?.rows ?? []);
  const rows = facet === "recent" ? source.filter((u) => (lastSeen(u) ?? 0) > now - DAY) : facet === "inactive" ? source.filter(isInactive) : source;
  const loading = server === "all" ? all.loading : list.loading;
  const error = server === "all" ? all.error : list.error;
  const reload = () => {
    void all.reload();
    if (server !== "all") void list.reload();
  };

  const open = (u: Rec) => openEntity({ kind: "user", id: rowId(u, "user_id"), label: userDisplayName(u) });
  const picked = base.filter((u) => sel.has(rowId(u, "user_id")));

  const signOutPicked = () =>
    askConfirm({
      title: `Sign ${picked.length} people out everywhere`,
      target: listNames(picked.map(userTarget)),
      risk: "high",
      effects: ["Ends every session of each person, on every device.", "Accounts are untouched; they can sign in again."],
      confirmLabel: `Sign out ${picked.length}`,
      run: () => each(picked, userTarget, (u) => adminApi.revokeAllUserSessions(rowId(u, "user_id"))),
      success: "Sessions revoked",
      invalidates: ["users", "auth"],
      after: () => setSel(new Set()),
    });

  const columns: Column<Rec>[] = [
    {
      id: "name",
      header: "Person",
      width: "26%",
      sort: (u) => userDisplayName(u).toLowerCase(),
      cell: (u) => {
        const name = userDisplayName(u);
        const seen = lastSeen(u);
        const online = seen !== null && now - seen < 15 * 60_000;
        return (
          <EntityCell
            lead={
              <span className="relative">
                <Avatar name={name} hue={hueFor(name)} size={24} />
                {online && <span className="absolute -bottom-px -right-px size-2 rounded-full bg-ok ring-2 ring-void" />}
              </span>
            }
            title={name}
            sub={userHandle(u) ? `@${userHandle(u)}` : undefined}
          />
        );
      },
    },
    { id: "id", header: "User id", width: 150, cell: (u) => <CopyId id={rowId(u, "user_id")} short={12} /> },
    { id: "email", header: "Email", sort: (u) => pickAdminString(u, ["email"], ""), cell: (u) => <span className="selectable block truncate">{pickAdminString(u, ["email"], "")}</span> },
    {
      id: "status",
      header: "Status",
      width: 104,
      sort: (u) => (isBanned(u) ? 0 : isInactive(u) ? 1 : 2),
      cell: (u) =>
        isBanned(u) ? (
          <Tooltip label={pickAdminString(u, ["ban_reason", "reason"], "No reason recorded")}>
            <StatusPill tone="bad">Banned</StatusPill>
          </Tooltip>
        ) : (
          <PersonStatus u={u} />
        ),
    },
    {
      id: "role",
      header: "Role",
      width: 130,
      sort: (u) => (isStaffAdmin(u) ? "0" : stringList(u.roles).join(",") || pickAdminString(u, ["account_type"], "")),
      cell: (u) => (isStaffAdmin(u) ? <StatusPill tone="accent">Admin</StatusPill> : <span className="block truncate capitalize text-fg-3">{stringList(u.roles).join(", ") || pickAdminString(u, ["account_type"], "").replace(/_/g, " ")}</span>),
    },
    {
      id: "seen",
      header: "Last seen",
      width: 112,
      sort: (u) => -(lastSeen(u) ?? 0),
      cell: (u) => {
        const seen = lastSeen(u);
        return seen !== null && now - seen < 15 * 60_000 ? <span className="text-ok">Online now</span> : <RelTime at={seen} empty="Never" />;
      },
    },
    { id: "joined", header: "Joined", width: 104, sort: (u) => -(toTime(u.created_at ?? u.joined_at) ?? 0), cell: (u) => <RelTime at={toTime(u.created_at ?? u.joined_at)} className="text-fg-3" /> },
  ];

  return (
    <div>
      <PageHeader
        title="People"
        meta={<span className="font-mono text-[12px] text-fg-3 tabular">{counts.all.toLocaleString()}</span>}
        desc="Every CultForge account. Open a row for the profile, sessions, timeline and moderation."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={reload}>
            Refresh
          </Button>
        }
      />
      <PageBody className="space-y-3">
        {picked.length > 0 ? (
          <BulkBar count={picked.length} onClear={() => setSel(new Set())}>
            <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(picked.map((u) => rowId(u, "user_id")).join("\n"), "Ids copied")}>
              Copy ids
            </Button>
            <Button size="xs" variant="ghost" icon={<Megaphone className="size-3" />} onClick={() => composeTo(picked.map((u) => ({ id: rowId(u, "user_id"), label: userTarget(u) })))}>
              Notify…
            </Button>
            <Button size="xs" variant="danger" icon={<LogOut className="size-3" />} onClick={signOutPicked}>
              Sign out everywhere…
            </Button>
            <Tooltip label="Bans are one at a time, from the profile, so each gets its own reason">
              <span className="px-1 text-[11.5px] text-fg-4">No bulk ban</span>
            </Tooltip>
          </BulkBar>
        ) : (
          <Toolbar>
            <SearchField value={draft} onChange={setDraft} placeholder="Search name, handle, email or id" width={300} />
            <ToolbarDivider />
            <FilterChip on={facet === "all"} onClick={() => setFacet("all")} count={counts.all}>
              Everyone
            </FilterChip>
            <FilterChip on={facet === "recent"} onClick={() => setFacet("recent")} count={counts.recent}>
              Seen today
            </FilterChip>
            <FilterChip on={facet === "banned"} onClick={() => setFacet("banned")} count={counts.banned} tone={counts.banned ? "bad" : undefined}>
              Banned
            </FilterChip>
            <FilterChip on={facet === "admin"} onClick={() => setFacet("admin")} count={counts.admin}>
              Staff
            </FilterChip>
            <FilterChip on={facet === "inactive"} onClick={() => setFacet("inactive")} count={counts.inactive}>
              Inactive
            </FilterChip>
            <span className="ml-auto hidden text-[11px] text-fg-4 xl:block">
              <span className="font-mono">j k</span> move · <span className="font-mono">x</span> select · <span className="font-mono">enter</span> open
            </span>
          </Toolbar>
        )}

        <DataTable
          label="People"
          rows={rows}
          columns={columns}
          rowKey={(u) => rowId(u, "user_id")}
          loading={loading}
          error={error}
          onRetry={reload}
          empty={{ title: q ? `No one matches "${q}"` : "No accounts in this view", body: q ? "Search covers display name, handle, email and id." : undefined }}
          selected={sel}
          onSelectedChange={setSel}
          onRowClick={open}
          rowTone={(u) => (isBanned(u) ? "bad" : undefined)}
          total={all.data?.total ?? null}
          skeleton={10}
          rowMenu={(u) => {
            const id = rowId(u, "user_id");
            return [
              { label: "Open profile", icon: <ExternalLink />, onSelect: () => open(u) },
              { label: "Copy user id", icon: <Copy />, onSelect: () => copy(id, "Id copied") },
              { label: "Notify…", icon: <Megaphone />, onSelect: () => composeTo([{ id, label: userTarget(u) }]) },
              "sep",
              { label: "Sign out everywhere…", icon: <LogOut />, danger: true, onSelect: () => signOutEverywhere(id, u) },
              ...(isBanned(u)
                ? []
                : suspendedUntil(u)
                  ? [{ label: "Lift suspension…", icon: <UserCheck />, onSelect: () => unsuspendUser(id, u) }]
                  : SUSPENSIONS.map((s) => ({ label: `Suspend for ${s.label}…`, icon: <Clock />, danger: true, onSelect: () => suspendUser(id, u, s) }))),
              isBanned(u) ? { label: "Unban…", icon: <UserCheck />, onSelect: () => unbanUser(id, u) } : { label: "Ban…", icon: <Ban />, danger: true, onSelect: () => banUser(id, u) },
            ];
          }}
        />
      </PageBody>
    </div>
  );
}
