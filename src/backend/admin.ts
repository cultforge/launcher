/**
 * Staff endpoints on the CultForge helper (`client.py`). The helper keeps the
 * elevated capability in memory, checks every call against the staff catalog
 * and the server enforces admin on top: nothing here grants anything, it only
 * asks. Contracts: v2 `lib/adminApi.ts`.
 *
 *   GET  /admin/whoami   → { admin, roles, user_id, step_up_method, session_age_minutes,
 *                            step_up_session_max_minutes, session_fresh_enough,
 *                            local: { capability_active, capability_expires_at } }
 *   POST /admin/step-up  → { local: {...} }   (needs a recent OAuth sign-in)
 *   GET  /admin/catalog  → { data: [{ method, path, mutate }], auth }
 *   POST /admin/request  ← { method, path, query, body }
 *
 * The browser preview has no helper. With `?admin=preview` in the URL it
 * answers from `adminMock.ts` (clearly sample data) so the console can be
 * looked at; without it the preview is a non-admin.
 */
import { native } from "./tauri";
import { request, SidecarError } from "./sidecar";
import { asRecord, unwrapAdminData, type Rec } from "@/lib/adminParse";

/** Browser preview with `?admin=preview`: mock staff session. Never true in the desktop app. */
export const adminPreview = !native && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("admin") === "preview";

export interface CatalogEntry {
  method: string;
  path: string;
  mutate: boolean;
}

export interface CatalogAuth {
  reads?: string[];
  mutates?: string[];
  stepUpUrl?: string;
}

export interface StepUpHints {
  method: string | null;
  sessionAgeMinutes: number | null;
  sessionMaxMinutes: number;
  freshEnough: boolean | null;
}

export interface LocalCapability {
  active: boolean;
  expiresAt: number | null;
}

export interface Whoami {
  admin: boolean;
  roles: string[];
  userId: string | null;
  handle: string | null;
  hints: StepUpHints;
  local: LocalCapability;
  /** The response with anything token-like removed (for the Session view). */
  raw: Rec;
}

export interface AdminCall {
  method: string;
  path: string;
  query?: Record<string, string>;
  body?: Rec;
}

/** 401/403 from a staff call: the capability expired (or admin was revoked). */
export const isCapabilityError = (e: unknown) => e instanceof SidecarError && (e.status === 401 || e.status === 403);

const mock = () => import("./adminMock");

/** Seconds or ms epoch → ms. */
const epochMs = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? (v < 1e12 ? v * 1000 : v) : null);

function parseLocal(raw: unknown): LocalCapability {
  const o = asRecord(raw);
  return { active: o?.capability_active === true, expiresAt: epochMs(o?.capability_expires_at) };
}

const SECRET_KEY = /token|secret|jwt|capability$|bearer|password|key$/i;

function scrub(o: Rec): Rec {
  const out: Rec = {};
  for (const [k, v] of Object.entries(o)) if (!SECRET_KEY.test(k)) out[k] = asRecord(v) ? scrub(v as Rec) : v;
  return out;
}

export function parseWhoami(raw: unknown): Whoami {
  const top = asRecord(raw) ?? {};
  const data = asRecord(top.data) ?? top;
  // Admin only when the flag is literally `true` (top level or under data).
  const admin = top.admin === true || data.admin === true;
  const roles = Array.isArray(data.roles) ? data.roles.map(String) : [];
  const str = (k: string) => (typeof data[k] === "string" && (data[k] as string).trim() ? (data[k] as string).trim() : null);
  return {
    admin,
    roles,
    userId: str("user_id") ?? str("id"),
    handle: str("handle") ?? str("handle_name") ?? str("username"),
    hints: {
      method: str("step_up_method"),
      sessionAgeMinutes: typeof data.session_age_minutes === "number" ? data.session_age_minutes : null,
      sessionMaxMinutes: typeof data.step_up_session_max_minutes === "number" ? data.step_up_session_max_minutes : 10,
      freshEnough: typeof data.session_fresh_enough === "boolean" ? data.session_fresh_enough : null,
    },
    local: parseLocal(top.local ?? data.local),
    raw: scrub({ ...data, local: top.local ?? data.local }),
  };
}

export async function fetchWhoami(): Promise<Whoami> {
  if (adminPreview) return parseWhoami(await (await mock()).mockWhoami());
  if (!native) throw new SidecarError("No helper in the browser preview", 0);
  return parseWhoami(await request<unknown>("/admin/whoami"));
}

export async function postStepUp(): Promise<LocalCapability> {
  if (adminPreview) return parseLocal(asRecord(await (await mock()).mockStepUp())?.local);
  if (!native) throw new SidecarError("No helper in the browser preview", 0);
  const raw = asRecord(await request<unknown>("/admin/step-up", { method: "POST" })) ?? {};
  return parseLocal(raw.local ?? asRecord(raw.data)?.local);
}

export async function fetchCatalog(): Promise<{ entries: CatalogEntry[]; auth: CatalogAuth }> {
  const raw = adminPreview ? await (await mock()).mockCatalog() : native ? await request<unknown>("/admin/catalog") : null;
  if (raw === null) throw new SidecarError("No helper in the browser preview", 0);
  const top = asRecord(raw) ?? {};
  const list = unwrapAdminData<unknown>(raw);
  const entries = (Array.isArray(list) ? list : [])
    .map((e) => asRecord(e))
    .filter((e): e is Rec => !!e)
    .map((e) => ({ method: String(e.method ?? "GET").toUpperCase(), path: String(e.path ?? ""), mutate: e.mutate === true }))
    .filter((e) => e.path.startsWith("/v1/admin/"));
  const auth = asRecord(top.auth) ?? {};
  return {
    entries,
    auth: {
      reads: Array.isArray(auth.reads) ? auth.reads.map(String) : undefined,
      mutates: Array.isArray(auth.mutates) ? auth.mutates.map(String) : undefined,
      stepUpUrl: typeof auth.step_up_url === "string" ? auth.step_up_url : undefined,
    },
  };
}

/** One staff call through the helper's catalog-guarded proxy. */
export async function adminRequest(c: AdminCall): Promise<unknown> {
  const call = { method: c.method.toUpperCase(), path: c.path, query: c.query, body: c.body };
  if (adminPreview) return (await mock()).mockRequest(call);
  if (!native) throw new SidecarError("No helper in the browser preview", 0);
  return request<unknown>("/admin/request", { method: "POST", body: call });
}
