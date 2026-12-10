/** Throttles: rate limits written as a sentence, with presets, and live ones counting down. */
import { useState, type ReactNode } from "react";
import { Globe, Hash, RefreshCw, Route, Timer, User } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { adminApi } from "@/lib/adminApi";
import { fullTime, pickAdminNumber, pickAdminString, relTime, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/hooks";
import { deleteLimit } from "../actions";
import { askConfirm } from "../confirmStore";
import { limitEnds, useLimits } from "../feeds";
import { fieldCls, Gate, IconTile, Mono, PageHead, Widget } from "../ui";

const SCOPES = [
  { value: "user", label: "user", key: "usr_…", Icon: User },
  { value: "ip", label: "IP address", key: "203.0.113.7", Icon: Hash },
  { value: "path", label: "API path", key: "/v1/…", Icon: Route },
  { value: "global", label: "everyone", key: "optional label", Icon: Globe },
];

const PRESETS = [
  { name: "Login brute force", scope: "ip", times: 10, seconds: 60, ttl: 3600, reason: "Login brute force" },
  { name: "Scraper burst", scope: "path", times: 30, seconds: 60, ttl: 86_400, reason: "Scraper burst" },
  { name: "DM spam", scope: "user", times: 5, seconds: 300, ttl: 7200, reason: "DM spam" },
];

const WINDOWS = [10, 30, 60, 300, 3600];
const TTLS = [600, 3600, 7200, 21_600, 86_400, 604_800];

const secs = (v: number) => (v >= 86_400 && v % 86_400 === 0 ? `${v / 86_400} d` : v >= 3600 && v % 3600 === 0 ? `${v / 3600} h` : v >= 60 && v % 60 === 0 ? `${v / 60} min` : `${v} s`);

function Inline({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex align-middle", className)}>{children}</span>;
}

export function ThrottlesSection() {
  const now = useNow(15_000);
  const list = useLimits();
  const [scope, setScope] = useState("ip");
  const [key, setKey] = useState("");
  const [times, setTimes] = useState("10");
  const [seconds, setSeconds] = useState(60);
  const [ttl, setTtl] = useState(3600);
  const [reason, setReason] = useState("");
  const sc = SCOPES.find((s) => s.value === scope)!;
  const valid = (scope === "global" || key.trim()) && Number(times) > 0;
  const live = (list.data ?? []).filter((r) => {
    const e = limitEnds(r);
    return e === null || e > now;
  });
  const ended = (list.data ?? []).filter((r) => {
    const e = limitEnds(r);
    return e !== null && e <= now;
  });

  const create = () =>
    askConfirm({
      title: "Create throttle",
      target: `${sc.label}: ${key.trim() || "everyone"}`,
      risk: scope === "global" ? "high" : "low",
      effects: [`At most ${times} requests every ${secs(seconds)}.`, `Lifts itself after ${secs(ttl)}.`, ...(scope === "global" ? ["Applies to every caller of the API."] : [])],
      undo: "Undo: lift it from the list on this page.",
      body: reason.trim() ? <>Reason: {reason.trim()}</> : undefined,
      confirmLabel: "Create throttle",
      run: () => adminApi.createRateLimit({ scope, key: key.trim(), times: Number(times), seconds, ttl_seconds: ttl, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      success: "Throttle created",
      invalidates: ["limits"],
      after: () => {
        setKey("");
        setReason("");
      },
    });

  const sel = "h-9 cursor-pointer rounded-[10px] border border-line-2 bg-ink-3 px-2.5 text-[14px] font-medium text-fg outline-none focus:border-accent/60";

  return (
    <div>
      <PageHead
        title="Throttles"
        desc="Cap how often a user, an IP or an API path can call CultForge. Every throttle lifts itself after a while."
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", list.loading && "animate-spin")} />} onClick={() => void list.reload()}>
            Refresh
          </Button>
        }
      />

      <Widget title="New throttle" icon={<Timer />} meta="read it as a sentence">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) create();
          }}
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-3 text-[15px] leading-9 text-fg-2">
            <span>Limit</span>
            <Inline>
              <select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value)} className={sel}>
                {SCOPES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Inline>
            {scope !== "global" && (
              <Inline>
                <input aria-label="Key" value={key} onChange={(e) => setKey(e.target.value)} placeholder={sc.key} spellCheck={false} className={cn(fieldCls, "h-9 w-56 font-mono text-[13px]")} />
              </Inline>
            )}
            <span>to</span>
            <Inline>
              <input aria-label="Max requests" value={times} onChange={(e) => setTimes(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={cn(fieldCls, "h-9 w-20 text-center text-[14px] font-medium tabular")} />
            </Inline>
            <span>requests every</span>
            <Inline>
              <select aria-label="Window" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className={sel}>
                {WINDOWS.map((w) => (
                  <option key={w} value={w}>
                    {secs(w)}
                  </option>
                ))}
              </select>
            </Inline>
            <span>for the next</span>
            <Inline>
              <select aria-label="Lifts after" value={ttl} onChange={(e) => setTtl(Number(e.target.value))} className={sel}>
                {TTLS.map((w) => (
                  <option key={w} value={w}>
                    {secs(w)}
                  </option>
                ))}
              </select>
            </Inline>
            <span>because</span>
            <Inline className="min-w-[220px] flex-1">
              <input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="why (shown in the audit log)" className={cn(fieldCls, "h-9 text-[13px]")} />
            </Inline>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <span className="text-[11.5px] text-fg-3">Presets</span>
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setScope(p.scope);
                  setTimes(String(p.times));
                  setSeconds(p.seconds);
                  setTtl(p.ttl);
                  setReason(p.reason);
                }}
                className="rounded-lg border border-line px-2.5 py-1 text-[12px] text-fg-2 hover:border-line-2 hover:text-fg"
              >
                {p.name} <span className="text-fg-4">· {p.times}/{secs(p.seconds)}</span>
              </button>
            ))}
            <Button type="submit" variant="primary" className="ml-auto" disabled={!valid}>
              Create throttle…
            </Button>
          </div>
        </form>
      </Widget>

      <div className="mb-3 mt-7 flex items-baseline gap-3">
        <h3 className="text-[14px] font-semibold text-fg">Live throttles</h3>
        <span className="text-[12px] text-fg-3 tabular">{live.length} active</span>
      </div>
      <Gate loading={list.loading} error={list.error} empty={!live.length} onRetry={() => void list.reload()} emptyTitle="No throttles in force" emptyBody="Nothing is being rate-limited beyond the defaults. Use the sentence above when someone hammers the API." skeleton={3}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-3">
          {live.map((r, i) => (
            <LimitCard key={pickAdminString(r, ["id", "key"], String(i))} r={r} now={now} />
          ))}
        </div>
      </Gate>
      {ended.length > 0 && (
        <div className="mt-6">
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-3">Lifted on their own · still on record</div>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-ink-1">
            {ended.map((r, i) => (
              <li key={pickAdminString(r, ["id", "key"], String(i))} className="flex items-center gap-4 px-4 py-2.5 text-[12.5px] text-fg-3">
                <span className="w-20 shrink-0 text-[11px] uppercase tracking-[0.08em]">{pickAdminString(r, ["scope"], "")}</span>
                <Mono className="w-56 shrink-0 truncate">{pickAdminString(r, ["key", "name", "id"])}</Mono>
                <span className="min-w-0 flex-1 truncate">{pickAdminString(r, ["reason", "note"], "No reason recorded")}</span>
                <span className="shrink-0 tabular" title={fullTime(limitEnds(r))}>
                  ended {relTime(limitEnds(r))}
                </span>
                <Button size="xs" variant="ghost" onClick={() => deleteLimit(r)}>
                  Remove…
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function LimitCard({ r, now }: { r: Rec; now: number }) {
  const ends = limitEnds(r);
  const start = toTime(r.created_at);
  const total = ends && start ? ends - start : null;
  const left = ends ? Math.max(0, ends - now) : null;
  const scope = pickAdminString(r, ["scope", "kind"], "");
  const S = SCOPES.find((s) => s.value === scope) ?? SCOPES[0];
  const win = pickAdminNumber(r, ["seconds", "window_seconds", "window", "period"]);
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-ink-1 p-4">
      <div className="flex items-start gap-3">
        <IconTile tone="warn">
          <S.Icon />
        </IconTile>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-[0.08em] text-fg-3">{S.label}</div>
          <Mono className="block truncate text-[13px] text-fg">{pickAdminString(r, ["key", "name", "id"])}</Mono>
        </div>
        <div className="text-right">
          <div className="text-[18px] font-semibold leading-none tracking-tight text-fg tabular">{pickAdminString(r, ["times", "limit", "max"])}</div>
          <div className="mt-1 text-[10.5px] text-fg-3">per {win !== null ? secs(win) : "—"}</div>
        </div>
      </div>
      <div className="mt-3 line-clamp-2 min-h-[18px] text-[12px] text-fg-2">{pickAdminString(r, ["reason", "note"], "No reason recorded")}</div>
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[11px] text-fg-3 tabular">
          <span title={fullTime(start)}>set {relTime(start)}</span>
          <span title={ends ? fullTime(ends) : undefined}>{left !== null ? `lifts in ${left > 3600_000 ? `${Math.round(left / 3600_000)} h` : `${Math.max(1, Math.round(left / 60_000))} min`}` : "no end"}</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-warn/70" style={{ width: `${total && left !== null ? (left / total) * 100 : 100}%` }} />
        </div>
      </div>
      <div className="mt-3 flex justify-end border-t border-line pt-3">
        <Button size="xs" variant="ghost" className="text-bad hover:text-bad" onClick={() => deleteLimit(r)}>
          Lift now…
        </Button>
      </div>
    </div>
  );
}
