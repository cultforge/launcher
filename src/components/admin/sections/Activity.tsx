/** Activity: the staff audit log as a table, filterable, with the full event in a drawer. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, ExternalLink, Filter, RefreshCw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { copy } from "@/lib/actions";
import { adminApi } from "@/lib/adminApi";
import { extractAdminCursor, extractAdminRows, pickAdminString, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { CopyId, exactTime, Mono, StatusPill, type KitTone } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader, PropertyList, SubHeading } from "@/components/adminkit/detail";
import { PageBody, PageHeader } from "@/components/adminkit/shell";
import { DataTable, FilterChip, SearchField, Toolbar, ToolbarDivider } from "@/components/adminkit/table";
import { auditEntity, auditFamily, auditSummary, auditWhen, FAMILY_LABEL, weightTone, type AuditFamily } from "../feeds";
import { useDebounced } from "../hooks";
import { RawJson } from "../ui";
import { actorName, auditColumns, auditKey } from "./opsColumns";

const FAMILIES = Object.keys(FAMILY_LABEL) as AuditFamily[];

/** The event drawer, shared with the command center. */
export function AuditDrawer({ r, onClose, onFilterAction, onFilterActor }: { r: Rec | null; onClose: () => void; onFilterAction?: (a: string) => void; onFilterActor?: (a: string) => void }) {
  const openEntity = useAdmin((s) => s.openEntity);
  const act = r ? pickAdminString(r, ["action"], "") : "";
  const ent = r ? auditEntity(r) : null;
  const actorId = r ? pickAdminString(r, ["actor_id"], "") : "";
  const t = r ? auditWhen(r) : null;
  return (
    <DetailDrawer
      open={!!r}
      onClose={onClose}
      label="Audit event"
      header={
        r && (
          <EntityHeader
            title={<span className="font-mono text-[14px]">{act || "event"}</span>}
            status={<StatusPill tone={weightTone(act) as KitTone}>{FAMILY_LABEL[auditFamily(act)]}</StatusPill>}
            id={pickAdminString(r, ["id"], "")}
            sub={auditSummary(r)}
          />
        )
      }
      footer={
        r && (
          <>
            {ent && (
              <Button size="sm" variant="secondary" icon={<ExternalLink className="size-3.5" />} onClick={() => openEntity(ent)}>
                Open {ent.kind === "guild" ? "guild" : "person"}
              </Button>
            )}
            {onFilterAction && act && (
              <Button size="sm" variant="ghost" icon={<Filter className="size-3.5" />} onClick={() => onFilterAction(act)}>
                Only {act}
              </Button>
            )}
            <div className="flex-1" />
            <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy(JSON.stringify(r, null, 2), "Event copied")}>
              Copy JSON
            </Button>
          </>
        )
      }
    >
      {r && (
        <>
          <PropertyList
            items={[
              ["When", t ? exactTime(t) : "—"],
              [
                "Actor",
                actorId ? (
                  <span className="flex items-center gap-2">
                    <button type="button" className="truncate hover:text-accent" onClick={() => openEntity({ kind: "user", id: actorId, label: actorName(r) })}>
                      {actorName(r)}
                    </button>
                    {onFilterActor && (
                      <button type="button" className="text-[11.5px] text-fg-3 hover:text-fg" onClick={() => onFilterActor(actorId)}>
                        filter
                      </button>
                    )}
                  </span>
                ) : (
                  actorName(r)
                ),
              ],
              ["Actor id", <CopyId key="a" id={actorId} />],
              ["Target", <CopyId key="t" id={pickAdminString(r, ["target_name", "target_id", "target"], "")} />],
              ["IP", <Mono key="i">{pickAdminString(r, ["ip", "ip_address"])}</Mono>],
              ["Family", FAMILY_LABEL[auditFamily(act)]],
            ]}
          />
          <SubHeading className="mt-5">Raw event</SubHeading>
          <RawJson value={r} title="Event JSON" defaultOpen />
        </>
      )}
    </DetailDrawer>
  );
}

export function ActivitySection() {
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

  const keys = useMemo(() => new Map(rows.map((r, i) => [r, auditKey(r, i)])), [rows]);
  const keyOf = (r: Rec) => keys.get(r) ?? auditKey(r);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) {
      const f = auditFamily(pickAdminString(r, ["action"], ""));
      c[f] = (c[f] ?? 0) + 1;
    }
    return c;
  }, [rows]);

  const shown = family === "all" ? rows : rows.filter((r) => auditFamily(pickAdminString(r, ["action"], "")) === family);
  const openRec = rows.find((r) => keyOf(r) === open) ?? null;
  const filtered = !!(fAction || fActor || family !== "all");
  
  return (
    <div>
      <PageHeader
        title="Activity"
        meta={<span className="font-mono text-[12px] text-fg-3 tabular">{rows.length}</span>}
        desc="Every staff action, newest first. Open a row for the full record."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={() => void load(null)}>
            Refresh
          </Button>
        }
      />
      <PageBody className="space-y-3">
        <Toolbar>
          <SearchField value={action} onChange={setAction} placeholder="Action, e.g. user.ban" width={220} />
          <label className="flex h-8 w-[220px] items-center gap-2 rounded-md border border-line bg-ink-1 px-2.5 focus-within:border-accent/60">
            <UserRound className="size-3.5 shrink-0 text-fg-3" />
            <input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Actor id or handle" spellCheck={false} className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-fg outline-none placeholder:font-sans placeholder:text-fg-4" />
          </label>
          <ToolbarDivider />
          <FilterChip on={family === "all"} onClick={() => setFamily("all")} count={rows.length}>
            All
          </FilterChip>
          {FAMILIES.map((f) => (
            <FilterChip key={f} on={family === f} onClick={() => setFamily(f)} count={counts[f] ?? 0}>
              {FAMILY_LABEL[f]}
            </FilterChip>
          ))}
        </Toolbar>

        <DataTable
          label="Audit log"
          rows={shown}
          columns={auditColumns()}
          rowKey={keyOf}
          loading={loading}
          error={error}
          onRetry={() => void load(null)}
          activeKey={open}
          onRowClick={(r) => setOpen(keyOf(r))}
          rowTone={(r) => (weightTone(pickAdminString(r, ["action"], "")) === "bad" ? "bad" : undefined)}
          pageSize={0}
          skeleton={10}
          empty={{ title: filtered ? "No events match these filters" : "No staff actions recorded", body: filtered ? "Clear a filter, or load older events." : "Changes made from this console are logged here." }}
          footer={
            cursor && (
              <Button size="xs" variant="secondary" loading={loading} onClick={() => void load(cursor)}>
                Load older events
              </Button>
            )
          }
          rowMenu={(r) => {
            const ent = auditEntity(r);
            const a = pickAdminString(r, ["action"], "");
            const actorId = pickAdminString(r, ["actor_id"], "");
            return [
              { label: "View event", icon: <ExternalLink />, onSelect: () => setOpen(keyOf(r)) },
              ...(ent ? [{ label: ent.kind === "guild" ? "Open guild" : "Open person", icon: <ExternalLink />, onSelect: () => useAdmin.getState().openEntity(ent) }] : []),
              ...(a ? [{ label: `Only ${a}`, icon: <Filter />, onSelect: () => setAction(a) }] : []),
              ...(actorId ? [{ label: "Only this actor", icon: <UserRound />, onSelect: () => setActor(actorId) }] : []),
            ];
          }}
        />
      </PageBody>
      <AuditDrawer
        r={openRec}
        onClose={() => setOpen(null)}
        onFilterAction={(a) => {
          setAction(a);
          setOpen(null);
        }}
        onFilterActor={(a) => {
          setActor(a);
          setOpen(null);
        }}
      />
    </div>
  );
}
