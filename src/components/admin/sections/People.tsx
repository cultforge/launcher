/**
 * People: the account directory. Instant search, facets with counts,
 * keyboard (j/k, Enter, x), and bulk actions where they're safe: copy ids,
 * notify, sign out everywhere. Bans stay one at a time, from the profile.
 */
import { useMemo, useRef, useState } from "react";
import { ArrowRight, Copy, LogOut, Megaphone, RefreshCw, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Avatar, Input } from "@/components/ui/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import { hueFor } from "@/backend/sidecar";
import { copy } from "@/lib/actions";
import { adminApi } from "@/lib/adminApi";
import { pickAdminString, relTime, rowId, stringList, toTime, userDisplayName, userHandle, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { each, listNames, userTarget } from "../actions";
import { askConfirm } from "../confirmStore";
import { isBanned, isInactive, isStaffAdmin, lastSeen, useUsers, type UserFilter } from "../feeds";
import { useDebounced, useListKeys } from "../hooks";
import { composeTo } from "../intent";
import { Columns, ShareBar } from "../charts";
import { Check, Facet, Gate, PageHead, StatusChip, Widget } from "../ui";

type View = "all" | "recent" | "banned" | "admin" | "inactive";

const DAY = 86_400_000;

export function PersonStatus({ u }: { u: Rec }) {
  if (isBanned(u)) return <StatusChip tone="bad">Banned</StatusChip>;
  if (isInactive(u)) return <StatusChip tone="warn">Inactive</StatusChip>;
  return <StatusChip tone="ok">Active</StatusChip>;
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
  const tableRef = useRef<HTMLDivElement>(null);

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
  const insights = useMemo(() => {
    const rows = all.data?.rows ?? [];
    const weeks = Array.from({ length: 12 }, () => 0);
    const types = new Map<string, number>();
    const seen = { today: 0, week: 0, older: 0, never: 0 };
    for (const u of rows) {
      const c = toTime(u.created_at ?? u.joined_at);
      if (c !== null) {
        const w = Math.floor((now - c) / (7 * DAY));
        if (w >= 0 && w < 12) weeks[11 - w]++;
      }
      const t = pickAdminString(u, ["account_type", "type"], "other").replace(/_/g, " ");
      types.set(t, (types.get(t) ?? 0) + 1);
      const s = lastSeen(u);
      if (s === null) seen.never++;
      else if (now - s < DAY) seen.today++;
      else if (now - s < 7 * DAY) seen.week++;
      else seen.older++;
    }
    return { weeks, types: [...types.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })), seen };
  }, [all.data, now]);

  const source = server === "all" ? base : (list.data?.rows ?? []);
  const rows = facet === "recent" ? source.filter((u) => (lastSeen(u) ?? 0) > now - DAY) : facet === "inactive" ? source.filter(isInactive) : source;
  const loading = server === "all" ? all.loading : list.loading;
  const error = server === "all" ? all.error : list.error;

  const open = (u: Rec) => openEntity({ kind: "user", id: rowId(u, "user_id"), label: userDisplayName(u) });
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const keys = useListKeys(tableRef, rows.length, { onOpen: (i) => open(rows[i]), onToggle: (i) => toggle(rowId(rows[i], "user_id")) });

  const picked = base.filter((u) => sel.has(rowId(u, "user_id")));
  const allOn = rows.length > 0 && rows.every((u) => sel.has(rowId(u, "user_id")));
  const someOn = rows.some((u) => sel.has(rowId(u, "user_id")));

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

  return (
    <div>
      <PageHead
        title="People"
        desc="Every CultForge account. Open someone for their profile, sessions, timeline and moderation."
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />}
            onClick={() => {
              void all.reload();
              if (server !== "all") void list.reload();
            }}
          >
            Refresh
          </Button>
        }
      />

      {base.length > 0 && (
        <div className="mb-4 grid gap-3 min-[1100px]:grid-cols-3">
          <Widget title="Joined per week" meta="last 12 weeks, loaded accounts" bodyClassName="pb-2 pt-3">
            <Columns data={insights.weeks} height={56} labelAt={(i) => (i === 11 ? "this wk" : `-${11 - i}w`)} />
          </Widget>
          <Widget title="Last seen" meta={`${base.length} accounts`}>
            <ShareBar
              parts={[
                { label: "today", value: insights.seen.today },
                { label: "this week", value: insights.seen.week },
                { label: "older", value: insights.seen.older },
                ...(insights.seen.never ? [{ label: "never", value: insights.seen.never }] : []),
              ]}
            />
          </Widget>
          <Widget title="Account types">
            <ShareBar parts={insights.types.slice(0, 4)} />
          </Widget>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search name, handle, email or id"
          icon={<Search className="size-4" />}
          wrapClassName="w-80"
          right={
            draft ? (
              <button type="button" aria-label="Clear" className="text-fg-3 hover:text-fg" onClick={() => setDraft("")}>
                <X className="size-3.5" />
              </button>
            ) : undefined
          }
        />
        <div className="mx-1 h-5 w-px bg-line" />
        <Facet on={facet === "all"} onClick={() => setFacet("all")} count={counts.all}>
          Everyone
        </Facet>
        <Facet on={facet === "recent"} onClick={() => setFacet("recent")} count={counts.recent}>
          Seen today
        </Facet>
        <Facet on={facet === "banned"} onClick={() => setFacet("banned")} count={counts.banned} tone={counts.banned ? "bad" : undefined}>
          Banned
        </Facet>
        <Facet on={facet === "admin"} onClick={() => setFacet("admin")} count={counts.admin}>
          Staff
        </Facet>
        <Facet on={facet === "inactive"} onClick={() => setFacet("inactive")} count={counts.inactive}>
          Inactive
        </Facet>
        <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-fg-4 xl:flex">
          <span className="font-mono">j k</span> move · <span className="font-mono">x</span> select · <span className="font-mono">enter</span> open
        </span>
      </div>

      <div ref={tableRef} tabIndex={0} className="overflow-hidden rounded-2xl border border-line bg-ink-1 outline-none focus-visible:border-line-2" aria-label="People">
        <div className="grid grid-cols-[36px_minmax(220px,1.6fr)_minmax(180px,1.3fr)_110px_100px_120px_110px_40px] items-center gap-3 border-b border-line bg-ink-2/50 px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.08em] text-fg-3">
          <Check checked={allOn} indeterminate={!allOn && someOn} label="Select all shown" onChange={(v) => setSel(v ? new Set([...sel, ...rows.map((u) => rowId(u, "user_id"))]) : new Set([...sel].filter((id) => !rows.some((u) => rowId(u, "user_id") === id))))} />
          <span>Person</span>
          <span>Email</span>
          <span>Status</span>
          <span>Role</span>
          <span>Last seen</span>
          <span>Joined</span>
          <span />
        </div>
        <div className="p-1">
          <Gate loading={loading} error={error} empty={!rows.length} onRetry={() => void (server === "all" ? all.reload() : list.reload())} emptyTitle={q ? `No one matches "${q}"` : "No accounts in this view"} emptyBody={q ? "Search covers display name, handle, email and id." : undefined} skeleton={8}>
            {rows.map((u, i) => {
              const id = rowId(u, "user_id");
              const name = userDisplayName(u);
              const seen = lastSeen(u);
              const on = sel.has(id);
              const recent = seen !== null && now - seen < 15 * 60_000;
              return (
                <div
                  key={id}
                  role="row"
                  onClick={() => open(u)}
                  onMouseMove={() => keys.active !== i && keys.setActive(i)}
                  className={cn(
                    "group grid cursor-pointer grid-cols-[36px_minmax(220px,1.6fr)_minmax(180px,1.3fr)_110px_100px_120px_110px_40px] items-center gap-3 rounded-xl px-2 py-1.5 text-[12.5px]",
                    on ? "bg-accent/[0.06]" : keys.active === i ? "bg-white/[0.04]" : "",
                  )}
                >
                  <span className="pl-1">
                    <Check checked={on} label={`Select ${name}`} onChange={() => toggle(id)} />
                  </span>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="relative">
                      <Avatar name={name} hue={hueFor(name)} size={28} />
                      {recent && <span className="absolute -bottom-px -right-px size-2.5 rounded-full bg-ok ring-2 ring-ink-1" />}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-medium text-fg">{name}</div>
                      <div className="truncate text-[11px] text-fg-3">{userHandle(u) ? `@${userHandle(u)}` : id}</div>
                    </div>
                  </div>
                  <span className="selectable truncate text-fg-2">{pickAdminString(u, ["email"])}</span>
                  <span>
                    {isBanned(u) ? (
                      <Tooltip label={pickAdminString(u, ["ban_reason", "reason"], "No reason recorded")}>
                        <StatusChip tone="bad">Banned</StatusChip>
                      </Tooltip>
                    ) : (
                      <PersonStatus u={u} />
                    )}
                  </span>
                  <span className="truncate">{isStaffAdmin(u) ? <StatusChip tone="accent">Admin</StatusChip> : <span className="text-fg-3">{stringList(u.roles).join(", ") || pickAdminString(u, ["account_type"]).replace(/_/g, " ")}</span>}</span>
                  <span className={cn("tabular", recent ? "text-ok" : "text-fg-2")}>{seen ? (recent ? "Online now" : relTime(seen)) : "Never"}</span>
                  <span className="text-fg-3 tabular">{relTime(toTime(u.created_at ?? u.joined_at))}</span>
                  <ArrowRight className="size-3.5 text-fg-4 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              );
            })}
          </Gate>
        </div>
      </div>
      <div className="mt-2 text-[11.5px] text-fg-3 tabular">
        {rows.length} shown{all.data?.total && all.data.total > base.length ? ` of ${all.data.total.toLocaleString()} (search to narrow)` : ""}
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
            <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy(picked.map((u) => rowId(u, "user_id")).join("\n"), "Ids copied")}>
              Copy ids
            </Button>
            <Button size="sm" variant="ghost" icon={<Megaphone className="size-3.5" />} onClick={() => composeTo(picked.map((u) => ({ id: rowId(u, "user_id"), label: userTarget(u) })))}>
              Notify…
            </Button>
            <Button size="sm" variant="danger" icon={<LogOut className="size-3.5" />} onClick={signOutPicked}>
              Sign out everywhere…
            </Button>
            <Tooltip label="Bans are one at a time, from the profile, so each gets its own reason">
              <span className="px-1 text-[11px] text-fg-4">No bulk ban</span>
            </Tooltip>
            <button type="button" aria-label="Clear selection" onClick={() => setSel(new Set())} className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
