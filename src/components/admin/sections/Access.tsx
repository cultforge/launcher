/** Access: how you got in, how long you can change things, and what the helper lets through. */
import { useMemo, useState } from "react";
import { Check, Circle, KeyRound, RefreshCw, Route, Search, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Ring } from "@/components/ui/Charts";
import { Avatar, Input } from "@/components/ui/kit";
import { hueFor } from "@/backend/sidecar";
import { relTime } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useAdmin } from "@/stores/admin";
import { useCapability } from "../hooks";
import { CopyId, ErrorNote, PageHead, RawJson, StatusChip, StepUpButton, Widget } from "../ui";

function Step({ ok, title, sub }: { ok: boolean | null; title: string; sub: string }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border", ok ? "border-ok/40 bg-ok/15 text-ok" : ok === false ? "border-bad/40 bg-bad/10 text-bad" : "border-line-2 text-fg-4")}>
        {ok ? <Check className="size-3" /> : ok === false ? <X className="size-3" /> : <Circle className="size-2" />}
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
  const { state, expiresAt, fraction, left } = useCapability(5_000);
  const [filter, setFilter] = useState("");
  const active = state === "active";

  const groups = useMemo(() => {
    const m = new Map<string, { method: string; path: string; mutate: boolean }[]>();
    for (const r of catalog ?? []) {
      if (filter && !`${r.method} ${r.path}`.toLowerCase().includes(filter.toLowerCase())) continue;
      const area = r.path.replace(/^\/v1\/admin\//, "").split("/")[0] || "other";
      if (!m.has(area)) m.set(area, []);
      m.get(area)!.push(r);
    }
    return [...m.entries()];
  }, [catalog, filter]);
  const reads = (catalog ?? []).filter((r) => !r.mutate).length;
  const writes = (catalog ?? []).filter((r) => r.mutate).length;

  return (
    <div>
      <PageHead
        title="Access"
        desc="The helper checks you're staff on sign-in, every 10 minutes and whenever the console opens. Reading needs that; changing anything also needs a step-up."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", checking && "animate-spin")} />} onClick={() => void refresh()} disabled={checking}>
            Check again
          </Button>
        }
      />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className={cn("rounded-2xl border bg-ink-1 p-5", active ? "border-ok/25" : "border-line")}>
          <div className="flex items-center gap-5">
            <Ring value={active ? fraction : 0} size={96} stroke={6} tone={active ? (left !== null && left <= 2 ? "warn" : "ok") : "fg"}>
              <div className="text-center">
                <div className="text-[22px] font-semibold leading-none tracking-tight text-fg tabular">{active && left !== null ? left : "—"}</div>
                <div className="mt-1 text-[10px] text-fg-3">{active ? "min left" : "locked"}</div>
              </div>
            </Ring>
            <div className="min-w-0 flex-1">
              <div className={cn("text-[11px] font-semibold uppercase tracking-[0.12em]", active ? "text-ok" : "text-fg-3")}>{active ? "Write access" : "Read-only"}</div>
              <div className="mt-1 text-[18px] font-semibold tracking-tight text-fg">
                {active ? (expiresAt ? `Until ${new Date(expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Stepped up") : state === "relogin" ? "Sign in again to step up" : "Step up to change things"}
              </div>
              <div className="mt-0.5 text-[12px] text-fg-3">The capability lives in the helper's memory only and ends on its own. A refused call drops it at once.</div>
              <div className="mt-3">
                <StepUpButton size="md" />
              </div>
            </div>
          </div>
          <ol className="mt-4 divide-y divide-line border-t border-line">
            <Step ok title="Staff account confirmed" sub={`whoami said admin ${checkedAt ? relTime(checkedAt) : "just now"} for ${handle ? `@${handle}` : "this account"}.`} />
            <Step
              ok={hints?.freshEnough ?? null}
              title="Recent sign-in"
              sub={hints?.sessionAgeMinutes !== null && hints?.sessionAgeMinutes !== undefined ? `Signed in ${hints.sessionAgeMinutes} min ago; step-up allowed within ${hints.sessionMaxMinutes} min (${hints.method ?? "method unknown"}).` : `Step-up needs a sign-in in the last ${hints?.sessionMaxMinutes ?? 10} minutes.`}
            />
            <Step ok={active ? true : null} title="Step-up capability" sub={active ? "Granted. Every change still asks you to confirm." : "Not held. Reading works; changes are refused."} />
          </ol>
          {stepUpError && <ErrorNote className="mt-3" message={stepUpError} />}
        </section>

        <section className="rounded-2xl border border-line bg-ink-1 p-5">
          <div className="flex items-center gap-4">
            <Avatar name={handle ?? "S"} hue={hueFor(handle ?? "staff")} size={52} />
            <div className="min-w-0">
              <div className="text-[18px] font-semibold tracking-tight text-fg">{handle ? `@${handle}` : "Staff"}</div>
              {userId && <CopyId id={userId} />}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {(roles.length ? roles : ["platform_admin"]).map((r) => (
              <StatusChip key={r} tone={/admin/.test(r) ? "accent" : "neutral"}>
                {r}
              </StatusChip>
            ))}
            {preview && <StatusChip tone="info">sample session</StatusChip>}
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
            <div>
              <div className="text-[11px] text-fg-3">Routes</div>
              <div className="text-[18px] font-semibold text-fg tabular">{catalog ? catalog.length : "—"}</div>
            </div>
            <div>
              <div className="text-[11px] text-fg-3">Read</div>
              <div className="text-[18px] font-semibold text-fg tabular">{catalog ? reads : "—"}</div>
            </div>
            <div>
              <div className="text-[11px] text-fg-3">Change (step-up)</div>
              <div className="text-[18px] font-semibold text-fg tabular">{catalog ? writes : "—"}</div>
            </div>
          </div>
          <div className="mt-4 text-[11.5px] leading-relaxed text-fg-3">
            {catalogAuth?.reads?.length ? `Reading needs ${catalogAuth.reads.join(" or ")}. ` : ""}
            {catalogAuth?.mutates?.length ? `Changes need ${catalogAuth.mutates.join(" or ")}.` : ""} Signing out, switching account or a failed check closes the console and forgets everything above.
          </div>
        </section>
      </div>

      <Widget
        title="Staff catalog"
        icon={<Route />}
        className="mt-3"
        meta={catalog ? `${catalog.length} routes the helper allows` : undefined}
        action={
          <div className="ml-2 flex items-center gap-2">
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter routes" icon={<Search className="size-3.5" />} wrapClassName="h-8 w-52" />
            <Button size="xs" variant="ghost" icon={<RefreshCw className="size-3" />} onClick={() => void loadCatalog()}>
              Reload
            </Button>
          </div>
        }
      >
        {catalogError && <ErrorNote className="mb-3" message={catalogError} onRetry={() => void loadCatalog()} />}
        {catalog === null && !catalogError ? (
          <div className="py-4 text-[12px] text-fg-3">Loading the catalog…</div>
        ) : groups.length ? (
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-2 min-[1700px]:grid-cols-3">
            {groups.map(([area, routes]) => (
              <div key={area} className="min-w-0">
                <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-3">
                  <span>{area.replace(/-/g, " ")}</span>
                  <span className="tabular text-fg-4">{routes.length}</span>
                </div>
                <ul className="space-y-0.5">
                  {routes.map((r) => (
                    <li key={`${r.method} ${r.path}`} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-[11.5px]">
                      <span className={cn("w-12 shrink-0 font-mono text-[10px] font-semibold", r.method === "GET" ? "text-fg-3" : r.method === "DELETE" ? "text-bad" : "text-info")}>{r.method}</span>
                      <span className="selectable min-w-0 flex-1 truncate font-mono text-fg-2">{r.path.replace(/^\/v1\/admin/, "")}</span>
                      {r.mutate && <KeyRound className="size-3 shrink-0 text-warn" aria-label="Needs step-up" />}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-4 text-[12px] text-fg-3">{filter ? "No routes match." : "The helper allows no staff routes."}</div>
        )}
        <div className="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-[11px] text-fg-3">
          <KeyRound className="size-3 text-warn" /> needs a step-up · <ShieldCheck className="size-3" /> paths are under /v1/admin
        </div>
      </Widget>
      <div className="mt-4">
        <RawJson value={whoami} title="whoami (tokens removed)" />
      </div>
    </div>
  );
}
