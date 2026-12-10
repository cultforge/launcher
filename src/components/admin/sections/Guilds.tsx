/** Guild directory (cards with health at a glance) and the invite ledger (bulk-revoke dead codes). */
import { useMemo, useState } from "react";
import { BadgeCheck, EyeOff, Flag, RefreshCw, Search, Star, Ticket, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Glyph, Input } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { fullTime, pickAdminBool, pickAdminNumber, pickAdminString, relTime, rowId, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { each, listNames, revokeInvite } from "../actions";
import { UseMeter } from "../charts";
import { askConfirm } from "../confirmStore";
import { guildName, inviteCode, inviteState, isListed, openReports, useGuilds, useInvites, type InviteState } from "../feeds";
import { useDebounced } from "../hooks";
import { Check, Facet, Gate, GuildLink, Mono, PageHead, StatusChip } from "../ui";

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      icon={<Search className="size-4" />}
      wrapClassName="w-80"
      right={
        value ? (
          <button type="button" aria-label="Clear" className="text-fg-3 hover:text-fg" onClick={() => onChange("")}>
            <X className="size-3.5" />
          </button>
        ) : undefined
      }
    />
  );
}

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

export function GuildsSection() {
  const openEntity = useAdmin((s) => s.openEntity);
  const [draft, setDraft] = useState("");
  const q = useDebounced(draft.trim(), 300);
  const [view, setView] = useState<GuildView>("all");
  const [sort, setSort] = useState<"members" | "reports" | "new">("reports");
  const list = useGuilds(q);
  const all = list.data ?? [];
  const members = (g: Rec) => pickAdminNumber(g, ["member_count", "members", "memberCount"]) ?? 0;
  const max = Math.max(1, ...all.map(members));
  const rows = useMemo(() => {
    const r = (list.data ?? []).filter(GUILD_TEST[view]);
    return [...r].sort((a, b) =>
      sort === "members" ? members(b) - members(a) : sort === "reports" ? openReports(b) - openReports(a) || members(b) - members(a) : (toTime(b.created_at) ?? 0) - (toTime(a.created_at) ?? 0),
    );
  }, [list.data, view, sort]);

  return (
    <div>
      <PageHead
        title="Guilds"
        desc="Every guild, with discovery status and open reports up front. Open one for its page: flags, invites and history."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", list.loading && "animate-spin")} />} onClick={() => void list.reload()}>
            Refresh
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={draft} onChange={setDraft} placeholder="Name, tag, id or owner" />
        <div className="mx-1 h-5 w-px bg-line" />
        {(Object.keys(GUILD_TEST) as GuildView[]).map((v) => (
          <Facet key={v} on={view === v} onClick={() => setView(v)} count={all.filter(GUILD_TEST[v]).length} tone={v === "reported" && all.some(GUILD_TEST.reported) ? "bad" : undefined}>
            {v === "all" ? "All" : v.charAt(0).toUpperCase() + v.slice(1)}
          </Facet>
        ))}
        <div className="ml-auto flex items-center gap-1.5 text-[11.5px] text-fg-3">
          Sort
          {(["reports", "members", "new"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSort(s)} className={cn("rounded-md px-2 py-1", sort === s ? "bg-white/[0.07] text-fg" : "hover:text-fg-2")}>
              {s === "reports" ? "Reports" : s === "members" ? "Members" : "Newest"}
            </button>
          ))}
        </div>
      </div>

      <Gate loading={list.loading} error={list.error} empty={!rows.length} onRetry={() => void list.reload()} emptyTitle={q ? `No guilds match "${q}"` : "No guilds in this view"} skeleton={6}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
          {rows.map((g) => {
            const id = rowId(g, "guild_id");
            const name = guildName(g);
            const reports = openReports(g);
            const m = members(g);
            return (
              <button
                key={id}
                type="button"
                onClick={() => openEntity({ kind: "guild", id, label: name })}
                className={cn("group relative flex flex-col rounded-2xl border bg-ink-1 p-4 text-left transition-colors hover:bg-ink-2", reports ? "border-bad/25" : "border-line hover:border-line-2")}
              >
                <div className="flex items-start gap-3">
                  <Glyph name={name} hue={hueFor(name)} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[14px] font-semibold text-fg">{name}</span>
                      {pickAdminBool(g, ["is_verified"]) && <BadgeCheck className="size-3.5 shrink-0 text-info" />}
                      {pickAdminBool(g, ["is_featured"]) && <Star className="size-3.5 shrink-0 text-accent" />}
                    </div>
                    <div className="truncate text-[11.5px] text-fg-3">
                      <span className="font-mono text-fg-2">{pickAdminString(g, ["tag", "slug"], "")}</span> · owner {pickAdminString(g, ["owner_name", "owner_handle", "owner_id"])}
                    </div>
                  </div>
                  {reports > 0 && (
                    <span className="flex shrink-0 items-center gap-1 rounded-md bg-bad/15 px-1.5 py-0.5 text-[11px] font-semibold text-bad">
                      <Flag className="size-3" />
                      {reports}
                    </span>
                  )}
                </div>
                <p className="mt-3 line-clamp-2 h-[38px] text-[12px] leading-[19px] text-fg-3">{pickAdminString(g, ["description", "about"], "No description.")}</p>
                <div className="mt-3 flex items-center gap-3">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <span className="block h-full rounded-full bg-fg-3" style={{ width: `${(m / max) * 100}%` }} />
                  </span>
                  <span className="text-[11.5px] text-fg-2 tabular">{m.toLocaleString()} members</span>
                </div>
                <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-3">
                  {isListed(g) ? <StatusChip tone="ok">Listed</StatusChip> : <StatusChip tone="warn">Unlisted</StatusChip>}
                  <span className="ml-auto text-[11px] text-fg-4">created {relTime(g.created_at)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </Gate>
    </div>
  );
}

/* ----------------------------------------------------------------- invites */

const STATE_META: Record<InviteState, { label: string; tone: "ok" | "warn" | "bad" | "neutral" | "info" }> = {
  active: { label: "Active", tone: "ok" },
  open: { label: "No expiry", tone: "info" },
  expiring: { label: "Expires < 24h", tone: "warn" },
  expired: { label: "Expired", tone: "neutral" },
  full: { label: "Used up", tone: "neutral" },
};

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
  const toggle = (c: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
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
  const allOn = rows.length > 0 && rows.every((r) => sel.has(inviteCode(r)));

  return (
    <div>
      <PageHead
        title="Invites"
        desc="Every guild invite code with how much it's been used. Dead codes (expired or used up) are safe to clear in bulk."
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
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={draft} onChange={setDraft} placeholder="Code, guild or creator" />
        <div className="mx-1 h-5 w-px bg-line" />
        <Facet on={view === "all"} onClick={() => setView("all")} count={all.length}>
          All
        </Facet>
        {(Object.keys(STATE_META) as InviteState[]).map((s) => (
          <Facet key={s} on={view === s} onClick={() => setView(s)} count={all.filter((r) => inviteState(r, now) === s).length} tone={s === "expiring" ? "warn" : undefined}>
            {STATE_META[s].label}
          </Facet>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-ink-1">
        <div className="grid grid-cols-[36px_150px_minmax(180px,1.4fr)_minmax(140px,1fr)_120px_130px_minmax(100px,0.8fr)_90px] items-center gap-3 border-b border-line bg-ink-2/50 px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.08em] text-fg-3">
          <Check checked={allOn} label="Select all shown" onChange={(v) => setSel(v ? new Set(rows.map(inviteCode)) : new Set())} />
          <span>Code</span>
          <span>Guild</span>
          <span>Uses</span>
          <span>State</span>
          <span>Expires</span>
          <span>Created by</span>
          <span />
        </div>
        <div className="p-1">
          <Gate loading={list.loading} error={list.error} empty={!rows.length} onRetry={() => void list.reload()} emptyTitle={q ? `No invites match "${q}"` : "No invites in this view"} skeleton={6}>
            {rows.map((r) => {
              const code = inviteCode(r);
              const st = inviteState(r, now);
              const used = pickAdminNumber(r, ["uses", "use_count", "used"]) ?? 0;
              const maxUses = pickAdminNumber(r, ["max_uses", "maxUses"]);
              const exp = toTime(r.expires_at ?? r.expires);
              return (
                <div key={code} className={cn("group grid grid-cols-[36px_150px_minmax(180px,1.4fr)_minmax(140px,1fr)_120px_130px_minmax(100px,0.8fr)_90px] items-center gap-3 rounded-xl px-2 py-2 text-[12.5px]", sel.has(code) ? "bg-accent/[0.06]" : "hover:bg-white/[0.025]")}>
                  <span className="pl-1">
                    <Check checked={sel.has(code)} label={`Select ${code}`} onChange={() => toggle(code)} />
                  </span>
                  <Mono className={cn("text-[12px]", st === "expired" || st === "full" ? "text-fg-3 line-through decoration-fg-4" : "text-fg")}>{code}</Mono>
                  <GuildLink id={pickAdminString(r, ["guild_id"], "")} name={pickAdminString(r, ["guild_name", "guild_id"])} className="text-[12.5px]" />
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-fg-2 tabular">
                      {used}
                      {maxUses !== null ? ` / ${maxUses}` : " uses"}
                    </div>
                    <UseMeter className="mt-1" value={used} max={maxUses} plain />
                  </div>
                  <span>
                    <StatusChip tone={STATE_META[st].tone}>{STATE_META[st].label}</StatusChip>
                  </span>
                  <span className="text-fg-2 tabular" title={exp ? fullTime(exp) : undefined}>
                    {exp ? relTime(exp) : <span className="text-fg-4">Never</span>}
                  </span>
                  <span className="truncate text-fg-3">{pickAdminString(r, ["created_by", "creator_name", "creator_id"])}</span>
                  <span className="text-right">
                    <Button size="xs" variant="ghost" className="text-bad opacity-50 hover:text-bad group-hover:opacity-100" onClick={() => revokeInvite(r)}>
                      Revoke…
                    </Button>
                  </span>
                </div>
              );
            })}
          </Gate>
        </div>
      </div>

      <AnimatePresence>
        {picked.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            className="sticky bottom-5 z-10 mx-auto mt-4 flex w-fit items-center gap-2 rounded-2xl border border-line-2 bg-ink-3 py-2 pl-4 pr-2 shadow-[0_20px_60px_-10px_rgb(0_0_0/0.9)]"
          >
            <span className="text-[12.5px] font-semibold text-fg tabular">{picked.length} selected</span>
            <span className="mx-1 h-5 w-px bg-line-2" />
            <Button size="sm" variant="danger" icon={<EyeOff className="size-3.5" />} onClick={() => bulk(picked)}>
              Revoke {picked.length}…
            </Button>
            <button type="button" aria-label="Clear selection" onClick={() => setSel(new Set())} className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
