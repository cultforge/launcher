/** Guild directory and the invite ledger (bulk-revoke dead codes), both as tables. */
import { useState } from "react";
import { BadgeCheck, Copy, ExternalLink, EyeOff, RefreshCw, Star, Ticket } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Glyph } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { adminApi } from "@/lib/adminApi";
import { pickAdminBool, pickAdminNumber, pickAdminString, rowId, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { CopyId, RelTime, StatusPill } from "@/components/adminkit/bits";
import { PageBody, PageHeader } from "@/components/adminkit/shell";
import { BulkBar, DataTable, EntityCell, FilterChip, SearchField, Toolbar, ToolbarDivider, type Column } from "@/components/adminkit/table";
import { each, listNames, unlistGuild } from "../actions";
import { askConfirm } from "../confirmStore";
import { guildName, inviteCode, inviteState, isListed, openReports, useGuilds, useInvites, type InviteState } from "../feeds";
import { useDebounced } from "../hooks";
import { INVITE_STATE, inviteColumns, inviteMenu } from "./ledger";

/* ------------------------------------------------------------------ guilds */

type GuildView = "all" | "listed" | "unlisted" | "verified" | "featured" | "reported";

const GUILD_TEST: Record<GuildView, (g: Rec) => boolean> = {
  all: () => true,
  listed: isListed,
  unlisted: (g) => !isListed(g),
  verified: (g) => pickAdminBool(g, ["is_verified"]) === true,
  featured: (g) => pickAdminBool(g, ["is_featured"]) === true,
  reported: (g) => openReports(g) > 0,
};

const members = (g: Rec) => pickAdminNumber(g, ["member_count", "members", "memberCount"]) ?? 0;

export function GuildsSection() {
  const openEntity = useAdmin((s) => s.openEntity);
  const [draft, setDraft] = useState("");
  const q = useDebounced(draft.trim(), 300);
  const [view, setView] = useState<GuildView>("all");
  const list = useGuilds(q);
  const all = list.data ?? [];
  const rows = all.filter(GUILD_TEST[view]);
  const open = (g: Rec) => openEntity({ kind: "guild", id: rowId(g, "guild_id"), label: guildName(g) });

  const columns: Column<Rec>[] = [
    {
      id: "name",
      header: "Guild",
      width: "26%",
      sort: (g) => guildName(g).toLowerCase(),
      cell: (g) => {
        const name = guildName(g);
        return (
          <EntityCell
            lead={<Glyph name={name} hue={hueFor(name)} size={24} />}
            title={
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{name}</span>
                {pickAdminBool(g, ["is_verified"]) && <BadgeCheck className="size-3.5 shrink-0 text-info" />}
                {pickAdminBool(g, ["is_featured"]) && <Star className="size-3.5 shrink-0 text-fg-3" />}
              </span>
            }
            sub={pickAdminString(g, ["tag", "slug"], "") || undefined}
          />
        );
      },
    },
    { id: "id", header: "Guild id", width: 150, cell: (g) => <CopyId id={rowId(g, "guild_id")} short={12} /> },
    { id: "owner", header: "Owner", sort: (g) => pickAdminString(g, ["owner_name", "owner_handle", "owner_id"], ""), cell: (g) => <span className="block truncate">{pickAdminString(g, ["owner_name", "owner_handle", "owner_id"])}</span> },
    { id: "members", header: "Members", width: 100, align: "right", sort: (g) => members(g), cell: (g) => <span className="tabular">{members(g).toLocaleString()}</span> },
    {
      id: "reports",
      header: "Open reports",
      width: 116,
      align: "right",
      sort: (g) => openReports(g),
      cell: (g) => (openReports(g) ? <span className="font-medium text-bad tabular">{openReports(g)}</span> : <span className="text-fg-4">0</span>),
    },
    { id: "listed", header: "Discovery", width: 108, sort: (g) => (isListed(g) ? 1 : 0), cell: (g) => (isListed(g) ? <StatusPill tone="ok">Listed</StatusPill> : <StatusPill tone="warn">Unlisted</StatusPill>) },
    { id: "created", header: "Created", width: 104, sort: (g) => -(toTime(g.created_at) ?? 0), cell: (g) => <RelTime at={toTime(g.created_at)} className="text-fg-3" /> },
  ];

  return (
    <div>
      <PageHeader
        title="Guilds"
        meta={<span className="font-mono text-[12px] text-fg-3 tabular">{all.length.toLocaleString()}</span>}
        desc="Every guild, with discovery status and open reports. Open a row for flags, invites and history."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", list.loading && "animate-spin")} />} onClick={() => void list.reload()}>
            Refresh
          </Button>
        }
      />
      <PageBody className="space-y-3">
        <Toolbar>
          <SearchField value={draft} onChange={setDraft} placeholder="Name, tag, id or owner" width={300} />
          <ToolbarDivider />
          {(Object.keys(GUILD_TEST) as GuildView[]).map((v) => (
            <FilterChip key={v} on={view === v} onClick={() => setView(v)} count={all.filter(GUILD_TEST[v]).length} tone={v === "reported" && all.some(GUILD_TEST.reported) ? "bad" : undefined}>
              {v === "all" ? "All" : v.charAt(0).toUpperCase() + v.slice(1)}
            </FilterChip>
          ))}
        </Toolbar>
        <DataTable
          label="Guilds"
          rows={rows}
          columns={columns}
          rowKey={(g) => rowId(g, "guild_id")}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.reload()}
          empty={{ title: q ? `No guilds match "${q}"` : "No guilds in this view" }}
          defaultSort={{ id: "reports", dir: "desc" }}
          onRowClick={open}
          rowTone={(g) => (openReports(g) ? "bad" : undefined)}
          rowMenu={(g) => {
            const id = rowId(g, "guild_id");
            return [
              { label: "Open guild", icon: <ExternalLink />, onSelect: () => open(g) },
              { label: "Copy guild id", icon: <Copy />, onSelect: () => copy(id, "Id copied") },
              "sep",
              { label: "Force-unlist…", icon: <EyeOff />, danger: true, disabled: !isListed(g), onSelect: () => unlistGuild(id, g) },
            ];
          }}
        />
      </PageBody>
    </div>
  );
}

/* ----------------------------------------------------------------- invites */

type InviteView = "all" | InviteState;

export function InvitesSection() {
  const now = useNow(60_000);
  const [draft, setDraft] = useState("");
  const q = useDebounced(draft.trim(), 300);
  const [view, setView] = useState<InviteView>("all");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const list = useInvites(q);
  const all = list.data ?? [];
  const rows = view === "all" ? all : all.filter((r) => inviteState(r, now) === view);
  const picked = all.filter((r) => sel.has(inviteCode(r)));
  const dead = all.filter((r) => ["expired", "full"].includes(inviteState(r, now)));
  const bulk = (items: Rec[]) =>
    askConfirm({
      title: `Revoke ${items.length} invite${items.length === 1 ? "" : "s"}`,
      target: listNames(items.map(inviteCode)),
      risk: "medium",
      effects: ["Each code stops working immediately.", "People who already joined stay in their guild."],
      confirmLabel: `Revoke ${items.length}`,
      run: () => each(items, inviteCode, (r) => adminApi.revokeInvite(inviteCode(r))),
      success: "Invites revoked",
      invalidates: ["invites"],
      after: () => setSel(new Set()),
    });

  return (
    <div>
      <PageHeader
        title="Invites"
        meta={<span className="font-mono text-[12px] text-fg-3 tabular">{all.length.toLocaleString()}</span>}
        desc="Every guild invite code and how much it's been used. Dead codes (expired or used up) are safe to clear in bulk."
        actions={
          <>
            {dead.length > 0 && (
              <Button size="sm" variant="secondary" icon={<Ticket className="size-3.5" />} onClick={() => bulk(dead)}>
                Clear {dead.length} dead…
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", list.loading && "animate-spin")} />} onClick={() => void list.reload()}>
              Refresh
            </Button>
          </>
        }
      />
      <PageBody className="space-y-3">
        {picked.length > 0 ? (
          <BulkBar count={picked.length} onClear={() => setSel(new Set())}>
            <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(picked.map(inviteCode).join("\n"), "Codes copied")}>
              Copy codes
            </Button>
            <Button size="xs" variant="danger" icon={<EyeOff className="size-3" />} onClick={() => bulk(picked)}>
              Revoke {picked.length}…
            </Button>
          </BulkBar>
        ) : (
          <Toolbar>
            <SearchField value={draft} onChange={setDraft} placeholder="Code, guild or creator" width={300} />
            <ToolbarDivider />
            <FilterChip on={view === "all"} onClick={() => setView("all")} count={all.length}>
              All
            </FilterChip>
            {(Object.keys(INVITE_STATE) as InviteState[]).map((s) => (
              <FilterChip key={s} on={view === s} onClick={() => setView(s)} count={all.filter((r) => inviteState(r, now) === s).length} tone={s === "expiring" ? "warn" : undefined}>
                {INVITE_STATE[s].label}
              </FilterChip>
            ))}
          </Toolbar>
        )}
        <DataTable
          label="Invites"
          rows={rows}
          columns={inviteColumns(now, true)}
          rowKey={inviteCode}
          loading={list.loading}
          error={list.error}
          onRetry={() => void list.reload()}
          empty={{ title: q ? `No invites match "${q}"` : "No invites in this view" }}
          selected={sel}
          onSelectedChange={setSel}
          rowMenu={inviteMenu}
        />
      </PageBody>
    </div>
  );
}
