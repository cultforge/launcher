/**
 * The CultForge service helper (`client.py`, started by the Rust backend).
 * It listens on 127.0.0.1 with a per-launch secret and proxies the remote
 * CultForge APIs: `/send/{module}/{command}` plus a few `/auth/*` routes and
 * one WebSocket that relays realtime events. Contracts: v2 `src/lib/client.ts`.
 */
import { call, native } from "./tauri";
import { TimeoutError, withTimeout } from "@/lib/timeout";

const SECRET_QUERY = "cf_loopback";
const SECRET_HEADER = "X-CultForge-Loopback-Secret";

export class SidecarError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** Signed-out errors: the session is gone or this device isn't trusted. */
export const isAuthError = (e: unknown) =>
  e instanceof SidecarError && (e.status === 401 || (e.status === 403 && (e.body as { error?: string } | null)?.error !== "forbidden") || /session expired|not authori[sz]ed/i.test(e.message));

/** CultForge's servers are unreachable, but the helper is up. */
export const isRemoteDown = (e: unknown) => e instanceof SidecarError && (e.status === 503 || (e.body as { error?: string } | null)?.error === "remote_unavailable");

let base = "";
let secret = "";
let resolving: Promise<void> | null = null;

async function locate(): Promise<void> {
  if (base) return;
  resolving ??= (async () => {
    try {
      const info = await call<{ port: number; loopbackSecret: string }>("get_sidecar_info");
      base = `http://127.0.0.1:${info.port}`;
      secret = info.loopbackSecret ?? "";
    } catch (e) {
      resolving = null;
      throw e;
    }
  })();
  return resolving;
}

/** http://127.0.0.1:{port} of the running helper. */
export async function origin(): Promise<string> {
  await locate();
  return base;
}

const withSecret = (url: string) => (secret ? `${url}${url.includes("?") ? "&" : "?"}${SECRET_QUERY}=${encodeURIComponent(secret)}` : url);

function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    for (const k of ["message", "detail", "error"]) {
      const v = b[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return fallback;
}

/** Longer than the helper's own 30 s upstream timeout, so its answer (or error) normally arrives first. */
const READ_TIMEOUT_MS = 35_000;
/** Writes can carry uploads (avatars, guild art, manifests). */
const WRITE_TIMEOUT_MS = 90_000;

/** Low-level request against the helper. Throws SidecarError on HTTP or envelope errors, and after a time-out. */
export async function request<T>(path: string, init: { method?: string; query?: Record<string, unknown>; body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  await locate();
  const method = init.method ?? "GET";
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== null) qs.set(k, String(v));
  const url = withSecret(`${base}${path}${qs.size ? `?${qs}` : ""}`);
  const headers: Record<string, string> = {};
  if (method !== "GET" && method !== "HEAD") {
    headers["Content-Type"] = "application/json";
    if (secret) headers[SECRET_HEADER] = secret;
  }
  const timeoutMs = init.timeoutMs ?? (method === "GET" || method === "HEAD" ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
  let res: Response;
  let text: string;
  try {
    [res, text] = await withTimeout(
      timeoutMs,
      async (signal) => {
        const r = await fetch(url, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal });
        return [r, await r.text()] as const;
      },
      init.signal,
    );
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    // 504: the helper is up but this call got no answer (the remote is slow); 0: the helper itself is unreachable.
    if (e instanceof TimeoutError) throw new SidecarError("CultForge took too long to answer. Try again.", 504);
    throw new SidecarError("The CultForge helper isn't responding", 0);
  }
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* keep text */
  }
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
  const redirect = body && typeof body === "object" && (body as { redirect?: unknown }).redirect === true;
  if (!redirect && (!res.ok || (typeof code === "number" && code >= 400))) {
    throw new SidecarError(messageOf(body, `Request failed (${res.status})`), typeof code === "number" && code >= 400 ? code : res.status, body);
  }
  return body as T;
}

/** Send a file as the raw body, with its details in the query. */
export async function upload(path: string, file: Blob, query: Record<string, string>): Promise<unknown> {
  await locate();
  const res = await fetch(withSecret(`${base}${path}?${new URLSearchParams(query)}`), {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", ...(secret ? { [SECRET_HEADER]: secret } : {}) },
    body: file,
  }).catch(() => {
    throw new SidecarError("The CultForge helper isn't responding", 0);
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new SidecarError(messageOf(body, `Upload failed (${res.status})`), res.status, body);
  return body;
}

/** Some server command ids contain "/", "'" or brackets; encode them as one path segment (the helper's route accepts slashes). */
const sendPath = (module: string, command: string) => `/send/${encodeURIComponent(module)}/${encodeURIComponent(command)}`;

/** GET a remote command; params go in the query string. */
export const send = <T>(module: string, command: string, params?: Record<string, unknown>, signal?: AbortSignal) =>
  request<T>(sendPath(module, command), { query: params, signal });

/** Change something remotely. DELETE params go in the query (the helper ignores DELETE bodies). */
export const mutate = <T>(module: string, command: string, body: Record<string, unknown> = {}, method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST") =>
  method === "DELETE" ? request<T>(sendPath(module, command), { method, query: body }) : request<T>(sendPath(module, command), { method, body });

export interface Health {
  local: boolean;
  remote: boolean;
  version?: string;
  remote_error?: string;
}

/** Wait for the helper to answer /ping (it starts with the app). */
export async function waitReady(timeoutMs = 20_000): Promise<boolean> {
  if (!native) return false;
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const r = await request<{ status?: string }>("/ping", { timeoutMs: 2000 });
      if (r?.status === "ok") return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

export const health = () => request<Health>("/health").catch((): Health => ({ local: false, remote: false }));

/** URL for an image the helper proxies (CultForge's CDN rejects direct requests). */
export function mediaUrl(path: string): string | undefined {
  if (!base) return undefined;
  return withSecret(`${base}${path.startsWith("/") ? path : `/${path}`}`);
}

/** Avatar for a user id. Legacy ids contain a slash, which the route keeps. */
export const avatarUrl = (userId: string, bust?: string | number) =>
  userId ? mediaUrl(`/media/avatar/${userId.split("/").map(encodeURIComponent).join("/")}${bust ? `?cb=${bust}` : ""}`) : undefined;

/** Open a URL in the system browser (OAuth, links). */
export const openExternal = (url: string) => call<void>("plugin:opener|open_url", { url });

/* ------------------------------------------------------------------ realtime */

export type Frame = { type?: string; [k: string]: unknown };
type Listener = (frame: Frame) => void;
const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let backoff = 1000;
let retryTimer = 0;
let wsStarted = false;

async function connect() {
  try {
    await locate();
  } catch {
    return schedule();
  }
  try {
    socket = new WebSocket(withSecret(`${base.replace(/^http/, "ws")}/ws`));
  } catch {
    return schedule();
  }
  socket.onopen = () => {
    backoff = 1000;
    for (const l of listeners) l({ type: "socket_open" });
  };
  socket.onmessage = (ev) => {
    let frame: unknown;
    try {
      frame = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (!frame || typeof frame !== "object") return;
    for (const l of listeners) l(frame as Frame);
  };
  socket.onclose = () => {
    socket = null;
    schedule();
  };
  socket.onerror = () => socket?.close();
}

function schedule() {
  if (retryTimer) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = 0;
    void connect();
  }, backoff);
  backoff = Math.min(backoff * 2, 15_000);
}

/** Subscribe to relayed realtime frames. Opens the socket on first use. */
export function onFrame(listener: Listener): () => void {
  listeners.add(listener);
  if (!wsStarted && native) {
    wsStarted = true;
    void connect();
  }
  return () => listeners.delete(listener);
}

/** Send a frame upstream (guild channel join/leave and similar). */
export function sendFrame(frame: Frame): boolean {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(frame));
  return true;
}

/* --------------------------------------------------------------- unwrapping */

/** v2's APIs wrap lists inconsistently: bare array, or under one of these keys. */
export function listOf<T = Record<string, unknown>>(raw: unknown, keys = ["data", "items", "results"]): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object") {
    for (const k of keys) {
      const v = (raw as Record<string, unknown>)[k];
      if (Array.isArray(v)) return v as T[];
      if (v && typeof v === "object") {
        const inner = listOf<T>(v, keys);
        if (inner.length) return inner;
      }
    }
  }
  return [];
}

/** First object found under the usual wrapper keys (or the value itself). */
export function objOf(raw: unknown, keys = ["data", "user", "profile", "payload", "result"]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  for (const k of keys) {
    const v = o[k];
    if (v && typeof v === "object" && !Array.isArray(v)) return objOf(v, keys);
  }
  return o;
}

export const str = (o: Record<string, unknown>, ...keys: string[]): string => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return "";
};

export const when = (o: Record<string, unknown>, ...keys: string[]): number => {
  const t = Date.parse(str(o, ...keys));
  return Number.isFinite(t) ? t : Date.now();
};

/** Stable hue from an id, so a person's colour never changes. */
export function hueFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 360;
}
