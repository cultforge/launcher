/** Access: how you got in, how long you can change things, and what the helper lets through. */
import { useMemo, useState } from "react";
import { Check, Circle, KeyRound, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { CopyId, exactTime, Mono, RelTime, StatusPill } from "@/components/adminkit/bits";
import { PropertyList } from "@/components/adminkit/detail";
import { Callout, PageBody, PageHeader, Panel } from "@/components/adminkit/shell";
import { DataTable, FilterChip, SearchField, Toolbar, ToolbarDivider, type Column } from "@/components/adminkit/table";
import { useCapability } from "../hooks";
import { RawJson, StepUpButton } from "../ui";

type Route = { method: string; path: string; mutate: boolean };

const areaOf = (r: Route) => r.path.replace(/^\/v1\/admin\//, "").split("/")[0] || "other";

const routeColumns: Column<Route>[] = [
  {
    id: "method",
    header: "Method",
    width: 90,
    sort: (r) => r.method,
    cell: (r) => <span className={cn("font-mono text-[11px] font-semibold", r.method === "GET" ? "text-fg-3" : r.method === "DELETE" ? "text-bad" : "text-info")}>{r.method}</span>,
  },
  { id: "path", header: "Path (under /v1/admin)", sort: (r) => r.path, cell: (r) => <Mono className="block truncate">{r.path.replace(/^\/v1\/admin/, "")}</Mono> },
  { id: "area", header: "Area", width: 160, sort: areaOf, cell: (r) => <span className="capitalize text-fg-3">{areaOf(r).replace(/-/g, " ")}</span> },
  { id: "kind", header: "Needs", width: 120, sort: (r) => (r.mutate ? 0 : 1), cell: (r) => (r.mutate ? <StatusPill tone="warn">Step-up</StatusPill> : <StatusPill dot={false}>Read</StatusPill>) },
];

function Step({ ok, title, sub }: { ok: boolean | null; title: string; sub: string }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", ok ? "border-ok/40 bg-ok/15 text-ok" : ok === false ? "border-bad/40 bg-bad/10 text-bad" : "border-line-2 text-fg-4")}>
        {ok ? <Check className="size-2.5" /> : ok === false ? <X className="size-2.5" /> : <Circle className="size-1.5" />}
      </span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-fg">{title}</div>
        <div className="text-[11.5px] text-fg-3">{sub}</div>
      </div>
    </li>
  );
}

export function AccessSection() {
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
  const { state, expiresAt, left } = useCapability(5_000);
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<"all" | "read" | "write">("all");
  const active = state === "active";

  const routes = useMemo(
    () =>
      (catalog ?? []).filter(
        (r) => (!filter || `${r.method} ${r.path}`.toLowerCase().includes(filter.toLowerCase())) && (kind === "all" || (kind === "write") === r.mutate),
      ),
    [catalog, filter, kind],
  );
  const reads = (catalog ?? []).filter((r) => !r.mutate).length;
  const writes = (catalog ?? []).filter((r) => r.mutate).length;

  return (
    <div>
      <PageHeader
        title="Access"
        meta={<StatusPill tone={active ? "ok" : "neutral"}>{active ? "Write access" : "Read-only"}</StatusPill>}
        desc="The helper checks you're staff on sign-in, every 10 minutes and whenever the console opens. Reading needs that; changing anything also needs a step-up."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", checking && "animate-spin")} />} onClick={() => void refresh()} disabled={checking}>
            Check again
          </Button>
        }
      />
      <PageBody>
        {stepUpError && <Callout tone="bad" icon={<X />} title="Step-up failed">{stepUpError}</Callout>}
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="Step-up session" actions={<StepUpButton size="xs" />}>
            <PropertyList
              items={[
                ["State", active ? <StatusPill key="s" tone="ok">Write access</StatusPill> : <StatusPill key="s" tone={state === "relogin" ? "bad" : "neutral"}>{state === "relogin" ? "Sign in again to step up" : state === "expired" ? "Step-up expired" : "Read-only"}</StatusPill>],
                ["Expires", active && expiresAt ? exactTime(expiresAt) : "—"],
                ["Time left", active && left !== null ? <span key="l" className={cn("tabular", left <= 2 && "text-warn")}>{left} min</span> : "—"],
                ["Sign-in method", hints?.method ?? "—"],
              ]}
            />
            <ol className="mt-3 divide-y divide-line border-t border-line">
              <Step ok title="Staff account confirmed" sub={`whoami said admin for ${handle ? `@${handle}` : "this account"}.`} />
              <Step
                ok={hints?.freshEnough ?? null}
                title="Recent sign-in"
                sub={hints?.sessionAgeMinutes !== null && hints?.sessionAgeMinutes !== undefined ? `Signed in ${hints.sessionAgeMinutes} min ago; step-up allowed within ${hints.sessionMaxMinutes} min.` : `Step-up needs a sign-in in the last ${hints?.sessionMaxMinutes ?? 10} minutes.`}
              />
              <Step ok={active ? true : null} title="Step-up capability" sub={active ? "Granted. Every change still asks you to confirm." : "Not held. Reading works; changes are refused."} />
            </ol>
            <p className="mt-2 text-[11.5px] leading-relaxed text-fg-3">The capability lives in the helper's memory only and ends on its own. A refused call drops it at once.</p>
          </Panel>

          <Panel title="Staff identity">
            <PropertyList
              items={[
                ["Handle", handle ? `@${handle}` : "Staff"],
                ["User id", <CopyId key="u" id={userId ?? ""} />],
                [
                  "Roles",
                  <span key="r" className="flex flex-wrap gap-1">
                    {(roles.length ? roles : ["platform_admin"]).map((r) => (
                      <StatusPill key={r} tone={/admin/.test(r) ? "accent" : "neutral"}>
                        {r}
                      </StatusPill>
                    ))}
                    {preview && <StatusPill tone="info">sample session</StatusPill>}
                  </span>,
                ],
                ["Last check", <RelTime key="c" at={checkedAt} empty="Just now" />],
                ["Routes", catalog ? `${catalog.length} (${reads} read, ${writes} change)` : "—"],
              ]}
            />
            <p className="mt-3 text-[11.5px] leading-relaxed text-fg-3">
              {catalogAuth?.reads?.length ? `Reading needs ${catalogAuth.reads.join(" or ")}. ` : ""}
              {catalogAuth?.mutates?.length ? `Changes need ${catalogAuth.mutates.join(" or ")}.` : ""} Signing out, switching account or a failed check closes the console and forgets everything above.
            </p>
          </Panel>
        </div>

        <div className="space-y-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-[14px] font-semibold text-fg">Staff catalog</h2>
            <span className="text-[12px] text-fg-3">routes the helper lets through</span>
          </div>
          <Toolbar>
            <SearchField value={filter} onChange={setFilter} placeholder="Filter routes" width={260} />
            <ToolbarDivider />
            <FilterChip on={kind === "all"} onClick={() => setKind("all")} count={catalog?.length ?? null}>
              All
            </FilterChip>
            <FilterChip on={kind === "read"} onClick={() => setKind("read")} count={catalog ? reads : null}>
              Read
            </FilterChip>
            <FilterChip on={kind === "write"} onClick={() => setKind("write")} count={catalog ? writes : null} tone="warn">
              Needs step-up
            </FilterChip>
            <Button size="xs" variant="ghost" className="ml-auto" icon={<KeyRound className="size-3" />} onClick={() => void loadCatalog()}>
              Reload catalog
            </Button>
          </Toolbar>
          <DataTable
            label="Staff catalog"
            rows={routes}
            columns={routeColumns}
            rowKey={(r) => `${r.method} ${r.path}`}
            loading={catalog === null && !catalogError}
            error={catalogError}
            onRetry={() => void loadCatalog()}
            pageSize={25}
            empty={{ title: filter ? "No routes match" : "The helper allows no staff routes" }}
          />
        </div>
        <RawJson value={whoami} title="whoami (tokens removed)" />
      </PageBody>
    </div>
  );
}
