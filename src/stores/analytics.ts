/**
 * Platform analytics: numbers for people with the Platform Intelligence
 * Analyst role. Separate from the staff console: being a platform admin
 * doesn't open it, and nothing here needs a step-up. The server checks the
 * role on every call; this only decides what to show.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { onSession } from "./account";

export type Range = 7 | 30 | 90;
export interface Point {
  day: string;
  value: number;
}
export interface Named {
  id: string;
  name: string;
  value: number;
}
export interface Overview {
  at: string;
  kpis: { id: string; value: number; previous: number | null }[];
  series: Record<string, Point[]>;
  splits: Record<string, Named[]>;
  top: Record<string, Named[]>;
}
export interface Analyst {
  userId: string;
  handle: string;
  grantedBy: string;
  grantedAt: string;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const rec = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const groups = <T>(v: unknown, one: (o: Record<string, unknown>) => T) =>
  Object.fromEntries(Object.entries(rec(v)).map(([k, list]) => [k, Array.isArray(list) ? list.map((x) => one(rec(x))) : []])) as Record<string, T[]>;
const named = (o: Record<string, unknown>): Named => ({ id: sc.str(o, "id") || sc.str(o, "name"), name: sc.str(o, "name") || "Unknown", value: num(o.value) });

export function toOverview(raw: unknown): Overview {
  const o = sc.objOf(raw, ["data"]);
  return {
    at: sc.str(o, "generated_at"),
    kpis: (Array.isArray(o.kpis) ? o.kpis : []).map(rec).map((k) => ({ id: sc.str(k, "id"), value: num(k.value), previous: k.previous === null || k.previous === undefined ? null : num(k.previous) })),
    series: groups(o.series, (p) => ({ day: sc.str(p, "day"), value: num(p.value) })),
    splits: groups(o.splits, named),
    top: groups(o.top, named),
  };
}

export const loadOverview = async (days: Range) => toOverview(await sc.send("api", "analytics_overview", { days }));

export const loadAnalysts = async (): Promise<Analyst[]> =>
  sc.listOf(await sc.send("api", "list_analysts")).map((o) => ({ userId: sc.str(o, "user_id"), handle: sc.str(o, "handle"), grantedBy: sc.str(o, "granted_by"), grantedAt: sc.str(o, "granted_at") }));

export const addAnalyst = (user: string) => sc.mutate("api", "add_analyst", { user });
export const removeAnalyst = (userId: string) => sc.mutate("api", "remove_analyst", { user_id: userId }, "DELETE");

/** Change since the period before, in percent. Null when there is nothing to compare with. */
export const change = (value: number, previous: number | null) => (previous ? Math.round(((value - previous) / previous) * 1000) / 10 : null);

/** Whether this account has the analyst role. False until the server says so. */
export const useAnalyst = create<{ analyst: boolean }>()(() => ({ analyst: false }));

let started = false;
export function startAnalytics() {
  if (started || !native) return;
  started = true;
  let gen = 0;
  onSession({
    signedIn: () => {
      const mine = ++gen;
      useAnalyst.setState({ analyst: false });
      sc.send("api", "analytics_me").then(
        (r) => mine === gen && useAnalyst.setState({ analyst: sc.objOf(r, ["data"]).analyst === true }),
        () => {},
      );
    },
    signedOut: () => {
      gen++;
      useAnalyst.setState({ analyst: false });
    },
  });
}
