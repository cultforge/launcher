import { useState } from "react";
import { EyeOff, Search, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Glyph, Input, Switch } from "@/components/ui/kit";
import { Drawer } from "@/components/ui/Overlay";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { asRecord, extractAdminRows, pickAdminBool, pickAdminNumber, pickAdminString, relTime, rowId, unwrapAdminData, type Rec } from "@/lib/adminParse";
import { AdminPage, CopyId, DataTable, ErrorNote, KeyVals, Mono, RawJson, ReloadButton, StatusChip, Toolbar, useAdminConfirm, type Column, type ConfirmSpec } from "../ui";
import { useAdminLoad } from "../hooks";

function SearchBox({ value, onSubmit, placeholder }: { value: string; onSubmit: (q: string) => void; placeholder: string }) {
  const [draft, setDraft] = useState(value);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(draft.trim());
      }}
    >
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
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
                onSubmit("");
              }}
            >
              <X className="size-3.5" />
            </button>
          ) : undefined
        }
      />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}

const guildName = (g: Rec) => pickAdminString(g, ["name", "slug", "id"]);
const listed = (g: Rec) => pickAdminBool(g, ["is_listed", "listed"]) !== false;
const FLAG_LABEL: Record<string, string> = { is_listed: "Listed in discovery", is_featured: "Featured", is_verified: "Verified" };
const flagLabel = (k: string) => {
  const l = FLAG_LABEL[k] ?? k.replace(/^is_/, "").replace(/_/g, " ");
  return l.charAt(0).toUpperCase() + l.slice(1);
};

export function GuildsSection() {
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { ask, dialog } = useAdminConfirm();
  const list = useAdminLoad(async () => extractAdminRows(await adminApi.listGuilds({ q, limit: 100 })).filter((g) => rowId(g, "guild_id")), q);
  const rows = list.data ?? [];

  const columns: Column<Rec>[] = [
    {
      key: "guild",
      header: "Guild",
      render: (g) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Glyph name={guildName(g)} hue={hueFor(guildName(g))} size={28} />
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{guildName(g)}</div>
            <Mono className="text-[10.5px] text-fg-3">{rowId(g, "guild_id")}</Mono>
          </div>
        </div>
      ),
    },
    { key: "tag", header: "Tag", render: (g) => pickAdminString(g, ["tag", "slug"]) },
    { key: "members", header: "Members", className: "tabular", render: (g) => pickAdminString(g, ["member_count", "members", "memberCount"]) },
    { key: "owner", header: "Owner", render: (g) => pickAdminString(g, ["owner_name", "owner_handle", "owner_id", "owner"]) },
    {
      key: "flags",
      header: "Status",
      render: (g) => (
        <div className="flex flex-wrap gap-1">
          {listed(g) ? <StatusChip tone="ok">Listed</StatusChip> : <StatusChip tone="warn">Unlisted</StatusChip>}
          {pickAdminBool(g, ["is_verified"]) && <StatusChip tone="info">Verified</StatusChip>}
          {pickAdminBool(g, ["is_featured"]) && <StatusChip tone="accent">Featured</StatusChip>}
          {(pickAdminNumber(g, ["reports_open", "open_reports"]) ?? 0) > 0 && <StatusChip tone="bad">{pickAdminNumber(g, ["reports_open", "open_reports"])} reports</StatusChip>}
        </div>
      ),
    },
    { key: "created", header: "Created", render: (g) => relTime(g.created_at) },
  ];

  return (
    <AdminPage title="Guilds" hint="Search guilds, inspect them, unlist from discovery or change listing flags." actions={<ReloadButton onClick={() => void list.reload()} loading={list.loading} />}>
      <Toolbar>
        <SearchBox value={q} onSubmit={setQ} placeholder="Guild name, tag, id or owner" />
      </Toolbar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(g) => rowId(g, "guild_id")}
        loading={list.loading}
        error={list.error}
        onRetry={() => void list.reload()}
        empty={q ? `No guilds match "${q}"` : "No guilds"}
        onRowClick={(g) => {
          setSelected(rowId(g, "guild_id"));
          setOpen(true);
        }}
        selected={open ? selected : null}
      />
      <Drawer open={open} onClose={() => setOpen(false)} label="Guild detail" width={460}>
        {selected && <GuildDetail key={selected} id={selected} ask={ask} onClose={() => setOpen(false)} onChanged={() => void list.reload()} />}
      </Drawer>
      {dialog}
    </AdminPage>
  );
}

function GuildDetail({ id, ask, onClose, onChanged }: { id: string; ask: (s: ConfirmSpec) => void; onClose: () => void; onChanged: () => void }) {
  const detail = useAdminLoad(async () => {
    const raw = await adminApi.getGuild(id);
    return { guild: asRecord(unwrapAdminData(raw)) ?? { id }, raw };
  }, id);
  const g = detail.data?.guild ?? null;
  const refresh = () => {
    void detail.reload();
    onChanged();
  };
  const name = g ? guildName(g) : id;
  const flags = g ? Array.from(new Set(["is_listed", ...Object.keys(g).filter((k) => /^is_/.test(k) && typeof g[k] === "boolean")])) : [];

  return (
    <>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <Glyph name={name} hue={hueFor(name)} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-fg">{name}</div>
          <div className="mt-0.5">
            <CopyId id={id} />
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {detail.error && <ErrorNote message={detail.error} onRetry={() => void detail.reload()} />}
        {g && (
          <>
            {pickAdminString(g, ["description", "about"], "") && <p className="text-[12.5px] leading-relaxed text-fg-2">{pickAdminString(g, ["description", "about"])}</p>}
            <KeyVals
              items={[
                ["Tag", pickAdminString(g, ["tag", "slug"])],
                ["Members", pickAdminString(g, ["member_count", "members", "memberCount"])],
                ["Owner", pickAdminString(g, ["owner_name", "owner_handle", "owner_id", "owner"])],
                ["Created", relTime(g.created_at)],
                ["Open reports", pickAdminString(g, ["reports_open", "open_reports"], "0")],
              ]}
            />
            <div>
              <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-fg-3">Flags</div>
              <div className="divide-y divide-line rounded-xl border border-line bg-ink-2">
                {flags.map((k) => {
                  const on = k === "is_listed" ? listed(g) : g[k] === true;
                  return (
                    <div key={k} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[12.5px] text-fg">{flagLabel(k)}</div>
                        <Mono className="text-[10.5px] text-fg-3">{k}</Mono>
                      </div>
                      <Switch
                        checked={on}
                        label={flagLabel(k)}
                        onChange={(v) =>
                          ask({
                            title: `${v ? "Turn on" : "Turn off"} ${flagLabel(k).toLowerCase()}`,
                            target: name,
                            body: (
                              <>
                                Sets <Mono>{k}</Mono> to <Mono>{String(v)}</Mono> for this guild.
                              </>
                            ),
                            confirmLabel: "Save flag",
                            run: () => adminApi.setGuildFlags(id, { [k]: v }),
                            success: "Guild flag saved",
                            after: refresh,
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <Button
              size="sm"
              variant="danger"
              icon={<EyeOff className="size-3.5" />}
              disabled={!listed(g)}
              onClick={() =>
                ask({
                  title: "Unlist guild",
                  target: name,
                  body: "Force-removes it from discovery. Members and invites keep working.",
                  confirmLabel: `Unlist ${name}`,
                  danger: true,
                  run: () => adminApi.unlistGuild(id),
                  success: "Guild unlisted",
                  after: refresh,
                })
              }
            >
              {listed(g) ? "Unlist from discovery" : "Already unlisted"}
            </Button>
          </>
        )}
        {!g && detail.loading && <div className="h-24 animate-pulse rounded-xl bg-white/[0.04]" />}
        <RawJson value={detail.data?.raw} />
      </div>
    </>
  );
}

export function InvitesSection() {
  const [q, setQ] = useState("");
  const { ask, dialog } = useAdminConfirm();
  const list = useAdminLoad(async () => extractAdminRows(await adminApi.listInvites({ q, limit: 100 })), q);
  const rows = (list.data ?? []).filter((r) => pickAdminString(r, ["code", "invite_code", "id"], ""));
  const code = (r: Rec) => pickAdminString(r, ["code", "invite_code", "id"], "");

  const columns: Column<Rec>[] = [
    { key: "code", header: "Code", render: (r) => <Mono className="text-[12px] text-fg">{code(r)}</Mono> },
    {
      key: "guild",
      header: "Guild",
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate text-fg">{pickAdminString(r, ["guild_name", "guild"])}</div>
          <Mono className="text-[10.5px] text-fg-3">{pickAdminString(r, ["guild_id"], "")}</Mono>
        </div>
      ),
    },
    {
      key: "uses",
      header: "Uses",
      className: "tabular",
      render: (r) => {
        const used = pickAdminNumber(r, ["uses", "use_count", "used"]) ?? 0;
        const max = pickAdminNumber(r, ["max_uses", "maxUses"]);
        return max !== null ? `${used} / ${max}` : `${used}`;
      },
    },
    {
      key: "expires",
      header: "Expires",
      render: (r) => {
        const v = r.expires_at ?? r.expires;
        if (!v) return <span className="text-fg-3">Never</span>;
        const past = Date.parse(String(v)) < Date.now();
        return past ? <StatusChip tone="neutral">Expired</StatusChip> : relTime(v);
      },
    },
    { key: "by", header: "Created by", render: (r) => pickAdminString(r, ["created_by", "creator_name", "creator_id", "owner_id"]) },
    {
      key: "act",
      header: "",
      className: "w-24 text-right",
      render: (r) => (
        <Button
          size="xs"
          variant="ghost"
          className="text-bad hover:text-bad"
          onClick={(e) => {
            e.stopPropagation();
            ask({
              title: "Revoke invite",
              target: `${code(r)} · ${pickAdminString(r, ["guild_name", "guild_id"])}`,
              body: "The code stops working immediately. This can't be undone.",
              confirmLabel: "Revoke invite",
              danger: true,
              run: () => adminApi.revokeInvite(code(r)),
              success: "Invite revoked",
              after: () => void list.reload(),
            });
          }}
        >
          Revoke
        </Button>
      ),
    },
  ];

  return (
    <AdminPage title="Invites" hint="Every guild invite code. Revoking needs a step-up." actions={<ReloadButton onClick={() => void list.reload()} loading={list.loading} />}>
      <Toolbar>
        <SearchBox value={q} onSubmit={setQ} placeholder="Code, guild or creator" />
      </Toolbar>
      <DataTable columns={columns} rows={rows} rowKey={code} loading={list.loading} error={list.error} onRetry={() => void list.reload()} empty="No invites" />
      {dialog}
    </AdminPage>
  );
}
