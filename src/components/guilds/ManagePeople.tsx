/**
 * Guild admin: Members, Roles (permission matrix) and Invites. Every control
 * follows the viewer's rights from the guild manifest (`rightsOf`); the
 * server checks again on every call.
 */
import { useEffect, useState } from "react";
import { Copy, Crown, ExternalLink, Link as LinkIcon, Lock, Plus, ShieldCheck, SquarePen, Trash, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/kit";
import type { Guild, GuildMember } from "@/data/types";
import { copy } from "@/lib/actions";
import { useNow } from "@/lib/hooks";
import { useGuilds } from "@/stores/guilds";
import { kickMember, loadCatalog, loadRoles, loadStats, permsOf, revokeInvite, saveRole, useManage, type GuildRole, type Rights } from "@/stores/guildsManage";
import { hours } from "@/lib/format";
import { CopyId, Mono, Reason, RelTime, RoleChip, StatusPill } from "@/components/adminkit/bits";
import { confirmAction } from "@/components/adminkit/confirm";
import { DetailDrawer, EntityHeader, SubHeading } from "@/components/adminkit/detail";
import { Field, SaveBar, SettingsSection, TextInput } from "@/components/adminkit/forms";
import { MatrixLegend, PermissionMatrix, type MatrixRole } from "@/components/adminkit/PermissionMatrix";
import { Callout, PageBody, PageHeader, Panel } from "@/components/adminkit/shell";
import { BulkBar, DataTable, EntityCell, FilterChip, SearchField, Toolbar, ToolbarDivider, type Column } from "@/components/adminkit/table";
import { askKick, memberKey, MemberSheet, myRank, PRESENCE, roleColor } from "./MemberSheet";

const DAY = 86_400_000;

/* ------------------------------------------------------------------ members */

type MemberView = "all" | "online" | "staff" | "quiet";

export function MembersAdmin({ guild, rights, openId }: { guild: Guild; rights: Rights; openId?: string }) {
  const now = useNow(60_000);
  const everyone = useGuilds((s) => s.members);
  const stats = useManage((s) => s.stats[guild.id]);
  const roles = useManage((s) => s.roles[guild.id]);
  const [q, setQ] = useState("");
  const [view, setView] = useState<MemberView>("all");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState<string | null>(openId ?? null);
  useEffect(() => {
    void loadStats(guild.id);
    void loadRoles(guild.id);
  }, [guild.id]);

  const members = everyone.filter((m) => m.guildId === guild.id);
  const statOf = (m: GuildMember) => stats?.find((s) => s.userId === memberKey(m) || s.userId === m.id);
  const lastActive = (m: GuildMember) => (m.presence !== "offline" ? now : (statOf(m)?.lastActive ?? null));
  const quiet = (m: GuildMember) => {
    const t = lastActive(m);
    return t === null || now - t > 30 * DAY;
  };
  const counts = { all: members.length, online: members.filter((m) => m.presence !== "offline").length, staff: members.filter((m) => m.role !== "Member").length, quiet: stats ? members.filter(quiet).length : null };
  const needle = q.trim().toLowerCase();
  const rows = members
    .filter((m) => (view === "online" ? m.presence !== "offline" : view === "staff" ? m.role !== "Member" : view === "quiet" ? quiet(m) : true))
    .filter((m) => !needle || m.name.toLowerCase().includes(needle) || memberKey(m).toLowerCase().includes(needle));
  const removable = (m: GuildMember) => rights.members && !m.me && m.role !== "Leader";
  const picked = members.filter((m) => sel.has(m.id));
  const opened = members.find((m) => m.id === open) ?? null;

  const removePicked = () =>
    confirmAction({
      title: `Remove ${picked.length} ${picked.length === 1 ? "member" : "members"}`,
      target: picked.map((m) => m.name).slice(0, 6).join(", ") + (picked.length > 6 ? ` and ${picked.length - 6} more` : ""),
      effects: [`They leave ${guild.name} and lose its channels, builds and servers.`, "Each can come back with a new invite."],
      confirmLabel: `Remove ${picked.length}`,
      danger: true,
      run: async () => {
        for (const m of picked) await kickMember(guild.id, memberKey(m), m.name);
        setSel(new Set());
      },
    });

  const columns: Column<GuildMember>[] = [
    {
      id: "name",
      header: "Member",
      sort: (m) => m.name.toLowerCase(),
      cell: (m) => (
        <EntityCell
          lead={<Avatar name={m.name} hue={m.hue} src={m.avatar} size={24} presence={m.presence} />}
          title={
            <span className="flex items-center gap-1.5">
              <span className="truncate">{m.name}</span>
              {m.role === "Leader" && <Crown className="size-3 shrink-0 text-accent" />}
              {m.me && <span className="font-normal text-fg-3">(you)</span>}
            </span>
          }
        />
      ),
    },
    { id: "id", header: "User id", width: 150, cell: (m) => <CopyId id={memberKey(m)} short={12} /> },
    { id: "role", header: "Role", width: 130, sort: (m) => ["Leader", "Officer", "Member"].indexOf(m.role), cell: (m) => <RoleChip name={m.role} color={roleColor(roles, m.role)} /> },
    { id: "status", header: "Status", width: 110, sort: (m) => ["playing", "online", "away", "offline"].indexOf(m.presence), cell: (m) => <StatusPill tone={PRESENCE[m.presence].tone}>{PRESENCE[m.presence].label}</StatusPill> },
    { id: "joined", header: "Joined", width: 110, sort: (m) => -m.joinedAt, cell: (m) => <RelTime at={m.joinedAt} /> },
    { id: "seen", header: "Last active", width: 120, sort: (m) => -(lastActive(m) ?? 0), cell: (m) => (m.presence !== "offline" ? <span className="text-ok">Now</span> : <RelTime at={statOf(m)?.lastActive} empty={stats ? "No record" : "…"} />) },
    { id: "play", header: "Playtime", width: 100, align: "right", sort: (m) => statOf(m)?.playtimeMin ?? -1, cell: (m) => <span className="tabular">{statOf(m) ? hours(statOf(m)!.playtimeMin) : "—"}</span> },
  ];

  return (
    <div>
      <PageHeader
        title="Members"
        meta={<span className="font-mono text-[12px] text-fg-3">{guild.members}</span>}
        desc={rights.assign || rights.members ? "Open a member to see their stats, hand out roles or remove them. Leaders can't be removed." : "Everyone in the guild."}
      />
      <PageBody className="space-y-3">
        {picked.length > 0 ? (
          <BulkBar count={picked.length} onClear={() => setSel(new Set())}>
            <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(picked.map((m) => m.name).join("\n"), "Names copied")}>
              Copy names
            </Button>
            <Button size="xs" variant="danger" icon={<UserMinus className="size-3" />} onClick={removePicked}>
              Remove from guild…
            </Button>
          </BulkBar>
        ) : (
          <Toolbar>
            <SearchField value={q} onChange={setQ} placeholder="Search name or id" />
            <ToolbarDivider />
            <FilterChip on={view === "all"} onClick={() => setView("all")} count={counts.all}>
              Everyone
            </FilterChip>
            <FilterChip on={view === "online"} onClick={() => setView("online")} count={counts.online} tone={counts.online ? "ok" : undefined}>
              Online
            </FilterChip>
            <FilterChip on={view === "staff"} onClick={() => setView("staff")} count={counts.staff}>
              Staff
            </FilterChip>
            <FilterChip on={view === "quiet"} onClick={() => setView("quiet")} count={counts.quiet}>
              Inactive 30d
            </FilterChip>
            {members.length < guild.members && <span className="ml-auto text-[11.5px] text-fg-4">{members.length} of {guild.members} loaded</span>}
          </Toolbar>
        )}
        <DataTable
          label="Members"
          rows={rows}
          columns={columns}
          rowKey={(m) => m.id}
          defaultSort={{ id: "role", dir: "asc" }}
          selected={rights.members ? sel : undefined}
          onSelectedChange={rights.members ? setSel : undefined}
          canSelect={removable}
          onRowClick={(m) => setOpen(m.id)}
          activeKey={open}
          empty={{ title: needle ? `No one matches "${q.trim()}"` : "Nobody in this view" }}
          rowMenu={(m) => [
            { label: "View details", icon: <ExternalLink />, onSelect: () => setOpen(m.id) },
            { label: "Copy user id", icon: <Copy />, onSelect: () => copy(memberKey(m), "Id copied") },
            ...(removable(m) ? ["sep" as const, { label: `Remove ${m.name}…`, icon: <UserMinus />, danger: true, onSelect: () => askKick(guild, m) }] : []),
          ]}
        />
      </PageBody>
      <MemberSheet guild={guild} member={opened} onClose={() => setOpen(null)} />
    </div>
  );
}

/* -------------------------------------------------------------------- roles */

/** Members per role, where the guild tells us (it only reports Leader / Officer / Member). */
function roleMembers(r: GuildRole, members: GuildMember[]): number | null {
  const n = r.name.toLowerCase();
  if (n === "@everyone") return members.length;
  if (n === "guildmaster") return members.filter((m) => m.role === "Leader").length;
  if (n === "officer") return members.filter((m) => m.role === "Officer").length;
  return null;
}

function RoleDrawer({ guild, role, maxRank, onClose }: { guild: Guild; role: GuildRole | "new" | null; maxRank: number; onClose: () => void }) {
  const [d, setD] = useState<Omit<GuildRole, "id"> & { id?: string }>({ name: "", color: "#7A2CFF", rank: 10, permissions: [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (role) setD(role === "new" ? { name: "", color: "#7A2CFF", rank: Math.max(1, Math.min(10, maxRank - 1)), permissions: ["messages.send"] } : role);
  }, [role, maxRank]);
  const everyone = role !== "new" && role?.name === "@everyone";
  const cap = Math.min(99, maxRank - 1);
  const nameErr = d.name.trim().length < 2 ? "At least 2 characters" : role === "new" && ["guildmaster", "@everyone"].includes(d.name.trim().toLowerCase()) ? "GuildMaster and @everyone are reserved names" : null;
  const rankErr = everyone ? null : d.rank < 1 || d.rank >= maxRank ? `Pick a rank from 1 to ${cap}` : null;
  return (
    <DetailDrawer
      open={!!role}
      onClose={onClose}
      label="Role"
      header={
        <EntityHeader
          lead={<span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: d.color }} />}
          title={role === "new" ? "New role" : (role?.name ?? "")}
          id={role && role !== "new" ? role.id : undefined}
          sub={role === "new" ? "Pick a name and rank; set permissions in the matrix after." : `rank ${d.rank}`}
        />
      }
      footer={
        <>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!!nameErr || !!rankErr}
            onClick={async () => {
              setBusy(true);
              const ok = await saveRole(guild.id, { ...d, name: d.name.trim() });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {role === "new" ? "Create role" : "Save role"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" error={d.name ? nameErr : null} hint={everyone ? "The base role every member has. Its name and rank are fixed." : undefined}>
          <TextInput value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={50} disabled={everyone} invalid={!!d.name && !!nameErr} />
        </Field>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <Field label="Rank" hint={everyone ? undefined : `Higher wins. You can use 1–${cap}.`} error={rankErr}>
            <TextInput type="number" min={1} max={cap} value={d.rank} disabled={everyone} invalid={!!rankErr} onChange={(e) => setD({ ...d, rank: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })} />
          </Field>
          <Field label="Colour">
            <input type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} className="h-8 w-full cursor-pointer rounded-md border border-line bg-ink-2 p-0.5" />
          </Field>
        </div>
        {role !== "new" && (
          <>
            <SubHeading>Permissions</SubHeading>
            <div className="flex flex-wrap gap-1">
              {d.permissions.length ? d.permissions.map((p) => <Mono key={p} className="rounded border border-line px-1.5 py-0.5 text-[11px]">{p}</Mono>) : <span className="text-[12px] text-fg-3">None</span>}
            </div>
            <p className="text-[11.5px] text-fg-4">Change permissions in the matrix on the Roles page.</p>
          </>
        )}
      </div>
    </DetailDrawer>
  );
}

export function RolesAdmin({ guild, rights, openId }: { guild: Guild; rights: Rights; openId?: string }) {
  const saved = useManage((s) => s.roles[guild.id]);
  const perms = useManage((s) => permsOf(s, guild.id));
  const catalog = useManage((s) => s.catalog);
  const groupLabels = useManage((s) => s.groups);
  const everyone = useGuilds((s) => s.members);
  const [edit, setEdit] = useState<GuildRole | "new" | null>(null);
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(openId ?? null);
  useEffect(() => {
    void loadRoles(guild.id);
    void loadCatalog();
  }, [guild.id]);

  const members = everyone.filter((m) => m.guildId === guild.id);
  const list = [...(saved ?? [])].sort((a, b) => b.rank - a.rank);
  if (pendingOpen && list.length) {
    setPendingOpen(null);
    const hit = list.find((r) => r.id === pendingOpen);
    if (hit) setEdit(hit);
  }
  const top = myRank(list, perms.owner, perms.roles);
  const isGm = (r: GuildRole) => r.name.toLowerCase() === "guildmaster";
  const lockOf = (r: GuildRole): string | null =>
    !rights.roles ? "You need roles.manage to change roles" : isGm(r) ? "GuildMaster always has every permission" : !perms.owner && r.rank >= top ? "Ranked at or above your highest role" : null;
  const grants: Record<string, string[]> = Object.fromEntries(list.map((r) => [r.id, draft[r.id] ?? r.permissions]));
  const changed = new Set<string>();
  for (const r of list) {
    const d = draft[r.id];
    if (!d) continue;
    for (const p of new Set([...d, ...r.permissions])) if (d.includes(p) !== r.permissions.includes(p)) changed.add(`${r.id}:${p}`);
  }
  const base = list.find((r) => r.name === "@everyone");
  const matrixRoles: MatrixRole[] = list.map((r) => ({ id: r.id, name: r.name, color: r.color, rank: r.rank, members: roleMembers(r, members), all: isGm(r), locked: lockOf(r) }));
  // Every permission any role holds shows up, even if the catalog hasn't listed it.
  const known = new Set(catalog.map((p) => p.id));
  const extra = [...new Set(list.flatMap((r) => r.permissions))].filter((p) => !known.has(p)).map((id) => ({ id, group: "other", description: "Not in the permission catalog" }));

  const toggle = (roleId: string, permId: string, on: boolean) =>
    setDraft((d) => {
      const cur = d[roleId] ?? list.find((r) => r.id === roleId)?.permissions ?? [];
      return { ...d, [roleId]: on ? [...cur, permId] : cur.filter((x) => x !== permId) };
    });
  const save = async () => {
    setSaving(true);
    for (const r of list) {
      const d = draft[r.id];
      if (d && (d.length !== r.permissions.length || d.some((p) => !r.permissions.includes(p)))) await saveRole(guild.id, { ...r, permissions: d });
    }
    setSaving(false);
    setDraft({});
  };
  const newBlocked = !rights.roles ? "You need roles.manage" : top <= 1 ? "Your role is ranked too low to create roles below it" : null;

  return (
    <div>
      <PageHeader
        title="Roles"
        meta={saved ? <span className="font-mono text-[12px] text-fg-3">{list.length}</span> : undefined}
        desc="Higher rank wins. You can create and change roles ranked below your own, and grant only permissions you have yourself. Hand roles to people from Members."
        actions={
          rights.roles ? (
            <Reason why={newBlocked}>
              <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")} disabled={!!newBlocked}>
                New role
              </Button>
            </Reason>
          ) : undefined
        }
      />
      <PageBody>
        <Panel title="Roles by rank" meta="highest first" flush>
          <DataTable
            bare
            quietFooter
            pageSize={0}
            label="Roles"
            rows={list}
            rowKey={(r) => r.id}
            loading={!saved}
            onRowClick={(r) => setEdit(r)}
            activeKey={edit && edit !== "new" ? edit.id : null}
            skeleton={4}
            empty={{ title: "No roles yet" }}
            columns={[
              { id: "rank", header: "Rank", width: 70, cell: (r) => <span className="font-mono tabular text-fg-3">{r.rank}</span> },
              {
                id: "name",
                header: "Role",
                cell: (r) => (
                  <span className="flex min-w-0 items-center gap-2">
                    <RoleChip name={r.name} color={r.color} />
                    {lockOf(r) && rights.roles && (
                      <Reason why={lockOf(r)}>
                        <Lock className="size-3 text-fg-4" />
                      </Reason>
                    )}
                  </span>
                ),
              },
              { id: "members", header: "Members", width: 110, align: "right", cell: (r) => <span className="tabular">{roleMembers(r, members) ?? <span className="text-fg-4" title="The guild doesn't list members per custom role">—</span>}</span> },
              { id: "perms", header: "Permissions", width: 130, align: "right", cell: (r) => <span className="tabular">{isGm(r) ? "All" : (grants[r.id] ?? r.permissions).length}</span> },
              { id: "flags", header: "", width: 150, cell: (r) => ((grants[r.id] ?? r.permissions).includes("guild.builds.publish") || isGm(r) ? <StatusPill tone="info" dot={false}>Publishes builds</StatusPill> : null) },
              { id: "id", header: "Role id", width: 130, cell: (r) => <CopyId id={r.id} short={10} /> },
            ]}
            rowMenu={(r) => [
              { label: lockOf(r) ? "View role" : "Edit name, colour, rank", icon: <SquarePen />, onSelect: () => setEdit(r) },
              { label: "Copy role id", icon: <Copy />, onSelect: () => copy(r.id, "Id copied") },
            ]}
          />
        </Panel>

        <div>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[13.5px] font-semibold text-fg">Permissions</h2>
              <p className="mt-0.5 text-[12px] text-fg-3">Tick what each role grants. Every member also gets the permissions of {base ? <RoleChip name="@everyone" color={base.color} className="ml-0.5 align-middle" /> : "@everyone"}</p>
            </div>
            <MatrixLegend />
          </div>
          {!rights.roles && <Callout className="mb-3" tone="neutral" icon={<ShieldCheck />} title="Read only">You can see roles but not change them. That needs the roles.manage permission.</Callout>}
          {catalog.length || extra.length ? (
            <PermissionMatrix
              roles={matrixRoles}
              perms={[...catalog, ...extra]}
              groupLabels={groupLabels}
              cantGrant={(id) => (perms.owner || perms.list.includes(id) ? null : "You can only grant permissions you have yourself")}
              grants={grants}
              inherited={base ? grants[base.id] : []}
              changed={changed}
              onToggle={toggle}
              onRoleClick={(id) => {
                const r = list.find((x) => x.id === id);
                if (r) setEdit(r);
              }}
            />
          ) : (
            <div className="rounded-lg border border-line px-4 py-8 text-center text-[12.5px] text-fg-3">Loading the permission list…</div>
          )}
        </div>
        <SaveBar
          dirty={changed.size > 0}
          saving={saving}
          onDiscard={() => setDraft({})}
          onSave={() => void save()}
          label={`${changed.size} permission ${changed.size === 1 ? "change" : "changes"} across ${new Set([...changed].map((c) => c.split(":")[0])).size} ${new Set([...changed].map((c) => c.split(":")[0])).size === 1 ? "role" : "roles"}`}
        />
      </PageBody>
      <RoleDrawer guild={guild} role={edit} maxRank={Math.min(100, top)} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ invites */

type Made = { code: string; url: string; at: number };
const NO_INVITES: Made[] = [];

function askRevoke(guild: Guild, code: string, after?: () => void) {
  confirmAction({
    title: "Revoke invite",
    target: code,
    targetSub: guild.name,
    effects: ["The link stops working right away.", "People who already joined stay in the guild."],
    confirmLabel: "Revoke invite",
    danger: true,
    run: async () => {
      const ok = await revokeInvite(guild.id, code);
      if (ok) after?.();
      return ok;
    },
  });
}

export function InvitesAdmin({ guild }: { guild: Guild }) {
  const made = useManage((s) => s.invites[guild.id] ?? NO_INVITES);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const link = await useGuilds.getState().invite(guild.id);
    setBusy(false);
    if (link) copy(link, "Invite link copied");
  };
  return (
    <div>
      <PageHeader
        title="Invites"
        desc="Anyone with a link can join until it runs out or you revoke it."
        actions={
          <Button size="sm" variant="primary" icon={<LinkIcon className="size-3.5" />} loading={busy} onClick={() => void create()}>
            Create invite link
          </Button>
        }
      />
      <PageBody>
        <Panel title="Made this session" meta={made.length ? `${made.length}` : undefined} flush>
          <DataTable
            bare
            quietFooter
            label="Invites"
            rows={made}
            rowKey={(m) => m.code}
            pageSize={0}
            empty={{ title: "No invites made yet", body: "The server doesn't list a guild's invites, so links you create here show up in this table until the launcher closes. Revoke older ones by code below." }}
            columns={[
              { id: "code", header: "Code", width: 170, sort: (m) => m.code, cell: (m) => <CopyId id={m.code} label="Copy code" /> },
              { id: "url", header: "Link", cell: (m) => <Mono className="block truncate text-fg-3">{m.url}</Mono> },
              { id: "at", header: "Created", width: 130, sort: (m) => -m.at, cell: (m) => <RelTime at={m.at} /> },
            ]}
            rowMenu={(m) => [
              { label: "Copy link", icon: <Copy />, onSelect: () => copy(m.url, "Invite link copied") },
              "sep",
              { label: "Revoke…", icon: <Trash />, danger: true, onSelect: () => askRevoke(guild, m.code) },
            ]}
          />
        </Panel>
        <SettingsSection title="Revoke an older invite" desc="Paste the code or link. You can revoke invites you made; the owner can revoke any.">
          <Field label="Code or link">
            <div className="flex gap-2">
              <TextInput placeholder="ASH-7K2Q or https://invite.cultforge.com/…" value={code} onChange={(e) => setCode(e.target.value)} className="font-mono" />
              <Button size="sm" variant="danger" disabled={!code.trim()} onClick={() => askRevoke(guild, code.trim().replace(/^https?:\/\/[^/]+\//i, "").replace(/[/?#].*$/, ""), () => setCode(""))}>
                Revoke…
              </Button>
            </div>
          </Field>
        </SettingsSection>
      </PageBody>
    </div>
  );
}

