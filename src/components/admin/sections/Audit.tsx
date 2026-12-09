import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/kit";
import { Drawer } from "@/components/ui/Overlay";
import { adminApi } from "@/lib/adminApi";
import { extractAdminCursor, extractAdminRows, fullTime, pickAdminString, relTime, type Rec } from "@/lib/adminParse";
import { AdminPage, DataTable, KeyVals, Mono, RawJson, ReloadButton, StatusChip, Toolbar, type Column } from "../ui";
import { toneOf } from "../hooks";

const summary = (r: Rec) => pickAdminString(r, ["summary", "message", "details", "description", "resource", "reason"]);
const actionTone = (a: string) => (/(unban|grant|create|publish|send|run)/.test(a) ? "info" : /(ban|revoke|delete|unlist|expire)/.test(a) ? "bad" : toneOf(a));

export function AuditSection() {
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [applied, setApplied] = useState({ action: "", actor: "" });
  const [rows, setRows] = useState<Rec[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Rec | null>(null);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  // Filters apply after a short pause in typing.
  useEffect(() => {
    const t = window.setTimeout(() => setApplied({ action: action.trim(), actor: actor.trim() }), 350);
    return () => window.clearTimeout(t);
  }, [action, actor]);

  const load = useCallback(
    async (more: string | null) => {
      const n = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const raw = await adminApi.listAudit({ limit: 50, action: applied.action || undefined, actor_id: applied.actor || undefined, cursor: more ?? undefined });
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
    [applied],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const key = (r: Rec, i: number) => pickAdminString(r, ["id"], `${pickAdminString(r, ["action"], "")}-${pickAdminString(r, ["created_at", "ts"], "")}-${i}`);

  const columns: Column<Rec>[] = [
    { key: "when", header: "When", className: "whitespace-nowrap", render: (r) => <span title={fullTime(r.created_at ?? r.ts)}>{relTime(r.created_at ?? r.ts)}</span> },
    { key: "action", header: "Action", render: (r) => <StatusChip tone={actionTone(pickAdminString(r, ["action"], ""))}>{pickAdminString(r, ["action"])}</StatusChip> },
    { key: "summary", header: "What happened", render: (r) => <span className="line-clamp-2 text-fg">{summary(r)}</span> },
    { key: "actor", header: "Actor", render: (r) => pickAdminString(r, ["actor_name", "actor_handle", "actor_id", "actor"]) },
    { key: "target", header: "Target", render: (r) => <Mono className="text-[11px]">{pickAdminString(r, ["target_name", "target_id", "target"])}</Mono> },
  ];

  const clearable = (v: string, set: (s: string) => void) =>
    v ? (
      <button type="button" aria-label="Clear" className="text-fg-3 hover:text-fg" onClick={() => set("")}>
        <X className="size-3.5" />
      </button>
    ) : undefined;

  return (
    <AdminPage title="Audit" hint="Every staff action, newest first. Open a row for the full event." actions={<ReloadButton onClick={() => void load(null)} loading={loading} />}>
      <Toolbar>
        <Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="Action, e.g. user.ban" icon={<Search className="size-4" />} wrapClassName="w-60" right={clearable(action, setAction)} />
        <Input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Actor id or handle" wrapClassName="w-56" className="font-mono text-[12px]" right={clearable(actor, setActor)} />
        <span className="ml-auto text-[12px] text-fg-3 tabular">{rows.length} loaded</span>
      </Toolbar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={key}
        loading={loading}
        error={error}
        onRetry={() => void load(null)}
        empty={applied.action || applied.actor ? "No events match these filters" : "No audit events"}
        onRowClick={(r) => {
          setDetail(r);
          setOpen(true);
        }}
      />
      {cursor && (
        <div className="mt-3 flex justify-center">
          <Button size="sm" variant="ghost" loading={loading} onClick={() => void load(cursor)}>
            Load older events
          </Button>
        </div>
      )}
      <Drawer open={open} onClose={() => setOpen(false)} label="Audit event" width={460}>
        {detail && (
          <>
            <div className="flex items-start gap-3 border-b border-line px-5 py-4">
              <div className="min-w-0 flex-1">
                <StatusChip tone={actionTone(pickAdminString(detail, ["action"], ""))}>{pickAdminString(detail, ["action"])}</StatusChip>
                <div className="mt-2 text-[14px] font-medium leading-snug text-fg">{summary(detail)}</div>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-mr-1 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg">
                <X className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <KeyVals
                items={[
                  ["When", fullTime(detail.created_at ?? detail.ts)],
                  ["Actor", pickAdminString(detail, ["actor_name", "actor_handle", "actor_id", "actor"])],
                  ["Actor id", <Mono key="a">{pickAdminString(detail, ["actor_id"])}</Mono>],
                  ["Target", <Mono key="t">{pickAdminString(detail, ["target_id", "target"])}</Mono>],
                  ["IP", <Mono key="i">{pickAdminString(detail, ["ip", "ip_address"])}</Mono>],
                  ["Event id", <Mono key="e">{pickAdminString(detail, ["id"])}</Mono>],
                ]}
              />
              <RawJson value={detail} title="Raw JSON" defaultOpen />
            </div>
          </>
        )}
      </Drawer>
    </AdminPage>
  );
}
