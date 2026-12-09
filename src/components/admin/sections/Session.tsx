import { useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/kit";
import { relTime } from "@/lib/adminParse";
import { useAdmin } from "@/stores/admin";
import { AdminPage, CapabilityBadge, CopyId, DataTable, ErrorNote, KeyVals, Mono, Panel, RawJson, StatusChip, StepUpButton, type Column } from "../ui";
import { useCapability } from "../hooks";

type Route = { method: string; path: string; mutate: boolean };

export function SessionSection() {
  const handle = useAdmin((s) => s.handle);
  const userId = useAdmin((s) => s.userId);
  const roles = useAdmin((s) => s.roles);
  const checkedAt = useAdmin((s) => s.checkedAt);
  const checking = useAdmin((s) => s.checking);
  const whoami = useAdmin((s) => s.whoami);
  const hints = useAdmin((s) => s.hints);
  const stepUpError = useAdmin((s) => s.stepUpError);
  const catalog = useAdmin((s) => s.catalog);
  const catalogAuth = useAdmin((s) => s.catalogAuth);
  const catalogError = useAdmin((s) => s.catalogError);
  const refresh = useAdmin((s) => s.refresh);
  const loadCatalog = useAdmin((s) => s.loadCatalog);
  const preview = useAdmin((s) => s.preview);
  const { state, expiresAt } = useCapability();
  const [filter, setFilter] = useState("");

  const routes: Route[] = (catalog ?? []).filter((r) => !filter || `${r.method} ${r.path}`.toLowerCase().includes(filter.toLowerCase()));
  const columns: Column<Route>[] = [
    { key: "method", header: "Method", className: "w-24", render: (r) => <StatusChip tone={r.method === "GET" ? "neutral" : r.method === "DELETE" ? "bad" : "info"}>{r.method}</StatusChip> },
    { key: "path", header: "Path", render: (r) => <Mono className="text-fg">{r.path}</Mono> },
    { key: "mutate", header: "Kind", className: "w-32", render: (r) => (r.mutate ? <StatusChip tone="warn">Needs step-up</StatusChip> : <span className="text-fg-3">Read</span>) },
  ];

  return (
    <AdminPage
      title="Session"
      hint="Who the helper thinks you are, your step-up capability, and the staff routes the helper lets through."
      actions={
        <Button size="sm" variant="ghost" icon={<RefreshCw className={checking ? "size-3.5 animate-spin" : "size-3.5"} />} onClick={() => void refresh()} disabled={checking}>
          Check again
        </Button>
      }
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Signed in as">
          <div className="text-[18px] font-semibold tracking-tight text-fg">{handle ? `@${handle}` : "Staff"}</div>
          <div className="mt-1">{userId && <CopyId id={userId} />}</div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {roles.length ? (
              roles.map((r) => (
                <StatusChip key={r} tone={/admin/.test(r) ? "accent" : "neutral"}>
                  {r}
                </StatusChip>
              ))
            ) : (
              <StatusChip tone="accent">platform admin</StatusChip>
            )}
            {preview && <StatusChip tone="info">sample session</StatusChip>}
          </div>
          <p className="mt-4 text-[12px] leading-relaxed text-fg-3">
            Admin is checked with the helper when you sign in, every 10 minutes and whenever the console opens (last: {checkedAt ? relTime(checkedAt) : "never"}). If a check fails the console closes.
          </p>
        </Panel>
        <Panel title="Capability" action={<CapabilityBadge />}>
          <KeyVals
            items={[
              ["Expires", state === "active" && expiresAt ? new Date(expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Not elevated"],
              ["Step-up method", hints?.method ?? "—"],
              ["Sign-in age", hints?.sessionAgeMinutes !== null && hints?.sessionAgeMinutes !== undefined ? `${hints.sessionAgeMinutes} min` : "—"],
              ["Step-up window", hints ? `${hints.sessionMaxMinutes} min after sign-in` : "—"],
              ["Fresh enough", hints?.freshEnough === null || !hints ? "Unknown" : hints.freshEnough ? "Yes" : "No: sign out and in again"],
            ]}
          />
          {stepUpError && <div className="mt-3 rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">{stepUpError}</div>}
          <div className="mt-4">
            <StepUpButton />
          </div>
        </Panel>
      </div>

      <div className="mb-3 mt-7 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold text-fg">Staff catalog</h3>
          <p className="mt-0.5 text-[12px] text-fg-3">
            {catalog ? `${catalog.length} routes` : "Not loaded"}
            {catalogAuth?.mutates?.length ? ` · changes need ${catalogAuth.mutates.join(", ")}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter routes" icon={<Search className="size-4" />} wrapClassName="w-56" />
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={() => void loadCatalog()}>
            Reload
          </Button>
        </div>
      </div>
      {catalogError && <ErrorNote message={catalogError} onRetry={() => void loadCatalog()} />}
      <DataTable columns={columns} rows={routes} rowKey={(r) => `${r.method} ${r.path}`} loading={catalog === null && !catalogError} empty={filter ? "No routes match" : "No routes"} />
      <div className="mt-6">
        <RawJson value={whoami} title="whoami (tokens removed)" />
      </div>
    </AdminPage>
  );
}
