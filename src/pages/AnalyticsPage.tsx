/**
 * Platform analytics for people with the Platform Intelligence Analyst role:
 * headline numbers against the period before, one large trend, smaller trends,
 * splits and top lists, and who else has the role. Totals only, no personal data.
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCw, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { AreaChart, Columns } from "@/components/admin/charts";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, Empty, Input, Segmented } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import { addAnalyst, change, loadAnalysts, loadOverview, removeAnalyst, useAnalyst, type Analyst, type Named, type Overview, type Range } from "@/stores/analytics";
import { toast } from "@/stores/ui";

/** Every number the server can send, in the order shown. Unknown ids are ignored. */
const LABEL: Record<string, string> = {
  active_users: "Active players",
  new_users: "New accounts",
  play_hours: "Hours played",
  users: "Accounts",
  guilds: "Guilds",
  verified_guilds: "Verified guilds",
  servers_online: "Servers online",
  launcher_sessions: "Sign-ins",
  chloe_messages: "Chloe messages",
  tokens_minted: "CultTokens earned",
  tokens_spent: "CultTokens spent",
  store_sales: "CultStore sales",
  pending_reviews: "Waiting for review",
  providers: "Sign-in provider",
  item_kinds: "What sells",
  loaders: "Mod loader",
  minecraft_versions: "Minecraft version",
  servers: "Busiest servers",
  items: "Best sellers",
  creators: "Top creators",
};
const order = Object.keys(LABEL);
const known = <T,>(o: Record<string, T[]>) => order.filter((k) => o[k]?.length).map((k) => [k, o[k]] as const);
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

function Delta({ value, previous }: { value: number; previous: number | null }) {
  const pct = change(value, previous);
  if (pct === null) return null;
  const Icon = pct < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <span className={cn("flex items-center gap-0.5 text-[11.5px] tabular", pct === 0 ? "text-fg-4" : pct < 0 ? "text-bad" : "text-ok")}>
      {pct !== 0 && <Icon className="size-3.5" />}
      {Math.abs(pct)}%
    </span>
  );
}

function Bars({ rows }: { rows: Named[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.id} className="text-[12.5px]">
          <div className="flex justify-between gap-3">
            <span className="block truncate first-letter:uppercase">{r.name}</span>
            <span className="text-fg-3 tabular">{r.value.toLocaleString()}</span>
          </div>
          <div className="mt-1 h-1.5 bg-white/[0.06]">
            <div className="h-full bg-accent" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Analysts() {
  const [rows, setRows] = useState<Analyst[] | null>(null);
  const [error, setError] = useState("");
  const [user, setUser] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Analyst | null>(null);
  const load = useCallback(() => loadAnalysts().then((r) => (setRows(r), setError("")), (e: unknown) => setError(errMsg(e))), []);
  useEffect(() => void load(), [load]);
  const act = async (title: string, run: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await run();
      toast({ tone: "ok", title });
      setUser("");
      setRemoving(null);
      await load();
    } catch (e) {
      toast({ tone: "bad", title: "That didn't work", body: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-5">
      <h2 className="text-[14px] font-semibold">Platform Intelligence Analysts</h2>
      <p className="mt-1 text-[12.5px] text-fg-3">Only they can open this page. Each of them can add and remove others.</p>
      <form
        className="mt-4 flex max-w-[460px] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const who = user.trim().replace(/^@/, "");
          if (who) void act("Analyst added", () => addAnalyst(who));
        }}
      >
        <Input aria-label="Handle or user id" placeholder="Handle or user id" value={user} onChange={(e) => setUser(e.target.value)} wrapClassName="flex-1" spellCheck={false} />
        <Button type="submit" variant="primary" disabled={busy || !user.trim()} icon={<UserPlus className="size-3.5" />}>
          Add analyst
        </Button>
      </form>
      {error && <p className="mt-3 text-[12.5px] text-bad">{error}</p>}
      <ul className="mt-4 divide-y divide-line">
        {(rows ?? []).map((a) => (
          <li key={a.userId} className="flex items-center gap-3 py-2 text-[12.5px]">
            <ShieldCheck className="size-4 text-accent" />
            <span className="flex-1 truncate">
              <span className="font-medium">@{a.handle || a.userId}</span>
              {a.grantedAt && <span className="text-fg-4"> · added {ago(Date.parse(a.grantedAt))}</span>}
            </span>
            {rows!.length > 1 && (
              <IconButton label={`Remove ${a.handle}`} size="sm" disabled={busy} onClick={() => setRemoving(a)}>
                <UserMinus className="size-4" />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      <Modal open={!!removing} onClose={() => setRemoving(null)} label="Remove analyst" className="w-[420px]">
        <ModalHeader title={`Remove @${removing?.handle ?? ""}?`} sub="They can't open Analytics any more. Another analyst can add them again." onClose={() => setRemoving(null)} />
        <div className="flex justify-end gap-2 px-6 pb-6 pt-3">
          <Button variant="ghost" onClick={() => setRemoving(null)}>
            Keep them
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => removing && void act("Analyst removed", () => removeAnalyst(removing.userId))}>
            Remove analyst
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

export function AnalyticsPage() {
  const analyst = useAnalyst((s) => s.analyst);
  const [days, setDays] = useState<Range>(30);
  const [metric, setMetric] = useState("active_users");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!analyst) return;
    let live = true;
    loadOverview(days).then(
      (r) => live && (setData(r), setError("")),
      (e: unknown) => live && setError(errMsg(e)),
    );
    return () => {
      live = false;
    };
  }, [analyst, days, attempt]);

  if (!analyst) return <Empty className="h-full" icon={<ShieldCheck className="size-5" />} title="Analytics is for analysts" body="It opens for accounts with the Platform Intelligence Analyst role." />;

  const series = data ? known(data.series) : [];
  const main = series.find(([id]) => id === metric) ?? series[0];
  const rest = series.filter(([id]) => id !== main?.[0]);
  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-8 pb-36 pt-7">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1">
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Analytics</h1>
          <p className="mt-1 text-[13px] text-fg-2">How CultForge is doing. Totals only, compared with the {days} days before.</p>
        </div>
        <Segmented size="sm" value={String(days) as "7" | "30" | "90"} onChange={(v) => setDays(Number(v) as Range)} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />
        <IconButton label="Refresh" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          <RefreshCw className="size-4" />
        </IconButton>
      </div>
      {error && (
        <Card>
          <Empty title="Couldn't load the numbers" body={error} action={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} />
        </Card>
      )}
      {!data && !error && <div className="py-16 text-center text-[12.5px] text-fg-3">Loading the numbers…</div>}
      {data && (
        <>
          <Card className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] overflow-hidden">
            {order
              .flatMap((id) => data.kpis.filter((k) => k.id === id))
              .map((k) => (
                <div key={k.id} className="-mb-px -mr-px border-b border-r border-line px-5 py-4">
                  <div className="text-[12px] text-fg-3">{LABEL[k.id]}</div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-[22px] font-semibold tabular">{k.value.toLocaleString()}</span>
                    <Delta value={k.value} previous={k.previous} />
                  </div>
                </div>
              ))}
          </Card>
          {main && (
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[14px] font-semibold">{LABEL[main[0]]} per day</h2>
                <Segmented size="sm" value={main[0]} onChange={setMetric} options={series.map(([id]) => ({ value: id, label: LABEL[id] }))} />
              </div>
              <AreaChart data={main[1].map((p) => p.value)} height={240} labelAt={(i) => dayLabel(main[1][i]?.day ?? "")} />
            </Card>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-5">
            {rest.map(([id, points]) => (
              <Card key={id} className="p-5">
                <h2 className="mb-4 text-[13px] font-semibold">{LABEL[id]} per day</h2>
                <Columns data={points.map((p) => p.value)} height={90} labelAt={(i) => dayLabel(points[i]?.day ?? "")} />
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
            {[...known(data.splits), ...known(data.top)].map(([id, rows]) => (
              <Card key={id} className="p-5">
                <h2 className="mb-4 text-[13px] font-semibold">{id === "guilds" ? "Top guilds" : LABEL[id]}</h2>
                <Bars rows={rows} />
              </Card>
            ))}
          </div>
        </>
      )}
      <Analysts />
    </div>
  );
}
