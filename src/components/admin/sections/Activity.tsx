/** Activity: every staff action as a day-grouped timeline, filterable, with the full event inline. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, RefreshCw, Search, Users, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Avatar, Input } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { adminApi } from "@/lib/adminApi";
import { extractAdminCursor, extractAdminRows, fullTime, pickAdminString, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { useAdmin } from "@/stores/admin";
import { auditEntity, auditFamily, auditSummary, auditWhen, FAMILY_LABEL, type AuditFamily } from "../feeds";
import { useDebounced } from "../hooks";
import { Facet, Gate, KeyVals, Mono, PageHead, RawJson, Widget } from "../ui";
import { AuditGlyph } from "../widgets";

const FAMILIES = Object.keys(FAMILY_LABEL) as AuditFamily[];

const dayLabel = (t: number, now: number) => {
  const d = new Date(t);
  const today = new Date(now);
  const y = new Date(now - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
};

export function ActivitySection() {
  const now = useNow(30_000);
  const openEntity = useAdmin((s) => s.openEntity);
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [family, setFamily] = useState<AuditFamily | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<Rec[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const fAction = useDebounced(action.trim(), 350);
  const fActor = useDebounced(actor.trim(), 350);

  const load = useCallback(
    async (more: string | null) => {
      const n = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const raw = await adminApi.listAudit({ limit: 50, action: fAction || undefined, actor_id: fActor || undefined, cursor: more ?? undefined });
        if (n !== seq.current) return;
        const list = extractAdminRows(raw);
        setRows((prev) => (more ? [...prev, ...list] : list));
        setCursor(extractAdminCursor(raw));
      } catch (e) {
        if (n === seq.current) setError(e instanceof Error ? e.message : "Couldn't load the audit log");
      } finally {
        if (n === seq.current) setLoading(false);
      }
    },
    [fAction, fActor],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const key = (r: Rec, i: number) => pickAdminString(r, ["id"], `${pickAdminString(r, ["action"], "")}-${pickAdminString(r, ["created_at", "ts"], "")}-${i}`);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) {
      const f = auditFamily(pickAdminString(r, ["action"], ""));
      c[f] = (c[f] ?? 0) + 1;
    }
    return c;
  }, [rows]);

  const actors = useMemo(() => {
    const m = new Map<string, { id: string; name: string; n: number }>();
    for (const r of rows) {
      const id = pickAdminString(r, ["actor_id"], "");
      const name = pickAdminString(r, ["actor_name", "actor_handle", "actor_id"]);
      const cur = m.get(id || name) ?? { id, name, n: 0 };
      cur.n++;
      m.set(id || name, cur);
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  }, [rows]);

  const shown = family === "all" ? rows : rows.filter((r) => auditFamily(pickAdminString(r, ["action"], "")) === family);

  // Group by day.
  const groups: { day: string; items: { r: Rec; k: string }[] }[] = [];
  shown.forEach((r, i) => {
    const t = auditWhen(r);
    const day = t ? dayLabel(t, now) : "Undated";
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push({ r, k: key(r, i) });
    else groups.push({ day, items: [{ r, k: key(r, i) }] });
  });

  const clear = (v: string, set: (s: string) => void) =>
    v ? (
      <button type="button" aria-label="Clear" className="text-fg-3 hover:text-fg" onClick={() => set("")}>
        <X className="size-3.5" />
      </button>
    ) : undefined;

  return (
    <div>
      <PageHead
        title="Activity"
        desc="Every staff action, newest first. Open an event for the full record; names and targets link to their pages."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={() => void load(null)}>
            Refresh
          </Button>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="Action, e.g. user.ban" icon={<Search className="size-4" />} wrapClassName="w-56" right={clear(action, setAction)} />
            <Input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Actor id or handle" wrapClassName="w-52" className="font-mono text-[12px]" right={clear(actor, setActor)} />
            <div className="mx-1 h-5 w-px bg-line" />
            <Facet on={family === "all"} onClick={() => setFamily("all")} count={rows.length}>
              All
            </Facet>
            {FAMILIES.map((f) => (
              <Facet key={f} on={family === f} onClick={() => setFamily(f)} count={counts[f] ?? 0}>
                {FAMILY_LABEL[f]}
              </Facet>
            ))}
          </div>

          <Gate
            loading={loading}
            error={error}
            empty={!shown.length}
            onRetry={() => void load(null)}
            emptyTitle={fAction || fActor || family !== "all" ? "No events match these filters" : "No staff actions recorded"}
            emptyBody={fAction || fActor || family !== "all" ? "Clear a filter, or load older events below." : "Changes made from this console are logged here."}
            skeleton={8}
          >
            <div className="space-y-5">
              {groups.map((g) => (
                <div key={g.day}>
                  <div className="sticky top-0 z-[1] -mx-1 mb-1 flex items-center gap-3 bg-void px-1 py-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">{g.day}</span>
                    <span className="h-px flex-1 bg-line" />
                    <span className="text-[11px] text-fg-4 tabular">{g.items.length}</span>
                  </div>
                  <ol className="relative">
                    <span className="absolute bottom-3 left-[78px] top-3 w-px bg-line" aria-hidden />
                    {g.items.map(({ r, k }) => {
                      const t = auditWhen(r);
                      const act = pickAdminString(r, ["action"], "");
                      const isOpen = open === k;
                      const ent = auditEntity(r);
                      const actorId = pickAdminString(r, ["actor_id"], "");
                      const actorName = pickAdminString(r, ["actor_name", "actor_handle", "actor_id"]);
                      return (
                        <li key={k} className="relative">
                          <button
                            type="button"
                            onClick={() => setOpen(isOpen ? null : k)}
                            aria-expanded={isOpen}
                            className={cn("flex w-full items-start gap-3 rounded-xl px-1 py-2 text-left transition-colors", isOpen ? "bg-white/[0.04]" : "hover:bg-white/[0.025]")}
                          >
                            <span className="w-[60px] shrink-0 whitespace-nowrap pt-1.5 text-right text-[10.5px] text-fg-3 tabular">{t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
                            <span className="relative z-[1] rounded-[10px] bg-void">
                              <AuditGlyph action={act} />
                            </span>
                            <span className="min-w-0 flex-1 pt-0.5">
                              <span className="block text-[13px] text-fg">{auditSummary(r)}</span>
                              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-fg-3">
                                <span className="font-mono text-[10.5px] text-fg-4">{act}</span>
                                <span>by {actorName}</span>
                                <span className="text-fg-4">{FAMILY_LABEL[auditFamily(act)]}</span>
                              </span>
                            </span>
                            <ChevronDown className={cn("mt-2 size-3.5 shrink-0 text-fg-4 transition-transform", isOpen && "rotate-180")} />
                          </button>
                          {isOpen && (
                            <div className="mb-2 ml-[116px] mr-2 mt-1 space-y-3 rounded-xl border border-line bg-ink-1 p-3.5">
                              <KeyVals
                                cols={3}
                                items={[
                                  ["When", fullTime(r.created_at ?? r.ts)],
                                  [
                                    "Actor",
                                    actorId ? (
                                      <button key="a" type="button" className="hover:text-accent" onClick={() => openEntity({ kind: "user", id: actorId, label: actorName })}>
                                        {actorName}
                                      </button>
                                    ) : (
                                      actorName
                                    ),
                                  ],
                                  ["IP", <Mono key="i">{pickAdminString(r, ["ip", "ip_address"])}</Mono>],
                                  ["Target", <Mono key="t">{pickAdminString(r, ["target_name", "target_id", "target"])}</Mono>],
                                  ["Event id", <Mono key="e">{pickAdminString(r, ["id"])}</Mono>],
                                  ["Family", FAMILY_LABEL[auditFamily(act)]],
                                ]}
                              />
                              <div className="flex flex-wrap gap-2">
                                {ent && (
                                  <Button size="xs" variant="secondary" onClick={() => openEntity(ent)}>
                                    Open {ent.kind === "guild" ? "guild" : "person"}
                                  </Button>
                                )}
                                <Button size="xs" variant="ghost" onClick={() => setAction(act)}>
                                  Only {act}
                                </Button>
                              </div>
                              <RawJson value={r} title="Event JSON" />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
            {cursor && (
              <div className="mt-4 flex justify-center">
                <Button size="sm" variant="secondary" loading={loading} onClick={() => void load(cursor)}>
                  Load older events
                </Button>
              </div>
            )}
          </Gate>
        </div>

        <div className="space-y-3">
          <Widget title="In view" meta={`${rows.length} events loaded`}>
            <div className="space-y-2.5">
              {FAMILIES.map((f) => {
                const n = counts[f] ?? 0;
                const max = Math.max(1, ...Object.values(counts));
                return (
                  <button key={f} type="button" onClick={() => setFamily(family === f ? "all" : f)} className="block w-full text-left">
                    <div className="mb-1 flex justify-between text-[11.5px]">
                      <span className={family === f ? "text-fg" : "text-fg-2"}>{FAMILY_LABEL[f]}</span>
                      <span className="text-fg-3 tabular">{n}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                      <div className={cn("h-full rounded-full", family === f ? "bg-accent" : "bg-fg-3")} style={{ width: `${(n / max) * 100}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </Widget>
          <Widget title="Most active staff" icon={<Users />} bodyClassName="p-2">
            {actors.length ? (
              actors.map((a) => (
                <button
                  key={a.id || a.name}
                  type="button"
                  onClick={() => setActor(a.id || a.name)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.03]"
                  title="Filter by this person"
                >
                  <Avatar name={a.name} hue={hueFor(a.name)} size={22} />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{a.name}</span>
                  <span className="text-[11px] text-fg-3 tabular">{a.n}</span>
                </button>
              ))
            ) : (
              <div className="px-2 py-3 text-[12px] text-fg-3">No actors in view.</div>
            )}
          </Widget>
        </div>
      </div>
    </div>
  );
}
