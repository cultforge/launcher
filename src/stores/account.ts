/**
 * Signing in to CultForge (desktop). The helper (`client.py`) owns the session
 * token in the OS keyring; this store only tracks where sign-in is and who
 * "me" is. The browser preview stays signed in as the sample user.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import type { Me } from "@/data/types";
import { skipWhileBusy } from "@/lib/timeout";
import { useSocial } from "./social";
import { toast, useUi } from "./ui";

export type AuthStatus =
  /** Browser preview: always the sample user. */
  | "preview"
  /** Waiting for the helper to start. */
  | "connecting"
  /** The helper didn't start: local play only. */
  | "offline"
  /** CultForge's servers can't be reached: local play only. */
  | "remote-down"
  | "signed-out"
  /** Browser opened for OAuth; waiting for the callback. */
  | "waiting"
  /** New account: pick a username. */
  | "needs-profile"
  | "signed-in";

export type Provider = "google" | "github";

interface Draft {
  name: string;
  handle: string;
  email?: string;
  avatar?: string;
}

interface AccountState {
  status: AuthStatus;
  /** The person chose "Play offline" for this launch. */
  skipped: boolean;
  provider?: Provider;
  error?: string;
  draft?: Draft;
  /** Browser URL for "Open the sign-in page again". */
  authUrl?: string;
  busy: boolean;
  start: () => Promise<void>;
  signIn: (provider: Provider) => Promise<void>;
  cancel: () => void;
  completeProfile: (username: string, handle: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-read "me" (after a handle or avatar change). */
  refresh: () => Promise<void>;
  skip: () => void;
  /** Show the sign-in screen again (after "Play offline"). */
  showSignIn: () => void;
}

const CACHE_KEY = "cf-gen3-me";
const loadCachedMe = (): Me | null => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
  } catch {
    return null;
  }
};

let pollTimer = 0;
let handlePendingRef: (p: Record<string, unknown>) => Promise<void> = async () => {};
const sessionHandlers: { signedIn: () => void; signedOut: () => void }[] = [];
const onSignedIn = () => sessionHandlers.forEach((h) => h.signedIn());
const onSignedOut = () => sessionHandlers.forEach((h) => h.signedOut());

/** Stores register here to (re)load friends, DMs, guilds when a session starts or ends. */
export function onSession(handlers: { signedIn: () => void; signedOut: () => void }) {
  sessionHandlers.push(handlers);
}

function mapProfile(raw: unknown): Me | null {
  const o = sc.objOf(raw);
  if (o.error || o.status === false || (typeof o.code === "number" && o.code >= 400)) return null;
  const id = sc.str(o, "id", "user_id", "userId", "uuid", "uid", "sub");
  const username = sc.str(o, "username", "name", "display_name", "displayName");
  const handle = sc.str(o, "handle_name", "handle", "handleName").replace(/^@/, "");
  if (!username && !handle) return null;
  return {
    id: id || `user:${(username || handle).toLowerCase()}`,
    name: username || handle,
    handle: handle || username,
    hue: sc.hueFor(id || username),
    avatar: id ? sc.avatarUrl(id, Date.now()) : undefined,
    email: sc.str(o, "email") || undefined,
  };
}

const setConnection = (online: boolean) => useUi.getState().setConnection(online ? "online" : "offline");

export const useAccount = create<AccountState>()((set, get) => {
  const stopPolling = () => {
    window.clearInterval(pollTimer);
    pollTimer = 0;
  };

  /** Load "me" from the server; falls back to the cached profile if only the network is down. */
  const loadProfile = async (): Promise<void> => {
    try {
      const me = mapProfile(await sc.send("api", "get_my_profile"));
      if (!me) throw new sc.SidecarError("Your profile couldn't be read", 500);
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...me, avatar: undefined }));
      useSocial.setState({ me });
      set({ status: "signed-in", error: undefined, busy: false, draft: undefined });
      setConnection(true);
      onSignedIn();
    } catch (e) {
      if (sc.isAuthError(e)) {
        localStorage.removeItem(CACHE_KEY);
        set({ status: "signed-out", busy: false, error: e instanceof Error && e.message ? e.message : "Sign in again." });
        return;
      }
      const cached = loadCachedMe();
      if (cached) {
        useSocial.setState({ me: { ...cached, avatar: sc.avatarUrl(cached.id) } });
        set({ status: "remote-down", busy: false });
      } else {
        set({ status: "remote-down", busy: false, error: e instanceof Error ? e.message : String(e) });
      }
      setConnection(false);
    }
  };

  const handlePending = async (p: Record<string, unknown>) => {
    if (get().status !== "waiting") return;
    stopPolling();
    if (p.status === false) {
      set({ status: "signed-out", error: sc.str(p, "message") || "Sign-in was cancelled.", busy: false });
      return;
    }
    const kind = sc.str(p, "token_kind");
    const msg = sc.str(p, "message").toLowerCase();
    const isNew = kind === "register" || (!kind && msg.includes("verified") && !msg.includes("authenticated"));
    if (isNew) {
      const name = sc.str(p, "username", "name").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24);
      set({
        status: "needs-profile",
        busy: false,
        draft: { name, handle: sc.str(p, "handle_name", "handle").replace(/^@/, "") || name.toLowerCase(), email: sc.str(p, "email") || undefined, avatar: sc.str(p, "avatar_url") || undefined },
      });
      return;
    }
    set({ busy: true });
    await loadProfile();
  };

  handlePendingRef = handlePending;

  return {
    status: native ? "connecting" : "preview",
    skipped: false,
    busy: false,

    start: async () => {
      if (!native) return;
      set({ status: "connecting", error: undefined });
      const cached = loadCachedMe();
      if (cached) useSocial.setState({ me: cached });
      if (!(await sc.waitReady())) {
        set({ status: "offline" });
        setConnection(false);
        return;
      }
      const h = await sc.health();
      if (!h.remote) {
        set({ status: "remote-down", error: h.remote_error });
        setConnection(false);
        return;
      }
      setConnection(true);
      const session = await sc.request<{ has_session?: boolean }>("/auth/session").catch(() => null);
      if (!session?.has_session) {
        set({ status: "signed-out" });
        return;
      }
      await loadProfile();
    },

    signIn: async (provider) => {
      set({ provider, busy: true, error: undefined });
      try {
        const redirect = `${await sc.origin()}/auth/callback`;
        const r = sc.objOf(await sc.send("auth", "ct_oauth", { provider, redirect_uri: redirect }), ["data"]);
        const url = [r.location, r.url, r.redirect].find((v): v is string => typeof v === "string" && /^https?:\/\//.test(v));
        if (!url) throw new Error(sc.str(r, "message", "error") || "CultForge didn't return a sign-in page.");
        await sc.openExternal(url);
        set({ status: "waiting", authUrl: url, busy: false });
        stopPolling();
        pollTimer = window.setInterval(
          skipWhileBusy(async () => {
            const p = await sc.request<{ ready?: boolean; oauth?: Record<string, unknown> }>("/auth/oauth/pending", { timeoutMs: 10_000 }).catch(() => null);
            if (p?.ready && p.oauth) void handlePending(p.oauth);
          }),
          1500,
        );
      } catch (e) {
        set({ busy: false, error: e instanceof Error ? e.message : String(e) });
      }
    },

    cancel: () => {
      stopPolling();
      set({ status: "signed-out", busy: false, authUrl: undefined, draft: undefined });
    },

    completeProfile: async (username, handle) => {
      const d = get().draft;
      set({ busy: true, error: undefined });
      try {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const password = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
        const r = await sc.request<{ status?: boolean; message?: string }>("/auth/create_account", {
          method: "POST",
          body: { username, password, email: d?.email ?? null, handle_name: handle || null, avatar_url: d?.avatar ?? null },
        });
        if (r?.status === false) throw new Error(r.message || "That username can't be used.");
        await loadProfile();
      } catch (e) {
        set({ busy: false, error: e instanceof Error ? e.message : String(e) });
      }
    },

    signOut: async () => {
      try {
        await sc.request("/logout");
      } catch {
        /* the helper clears the keyring either way */
      }
      localStorage.removeItem(CACHE_KEY);
      set({ status: "signed-out", skipped: false, draft: undefined, error: undefined });
      onSignedOut();
    },

    refresh: async () => {
      if (!native || get().status !== "signed-in") return;
      try {
        const me = mapProfile(await sc.send("api", "get_my_profile"));
        if (!me) return;
        localStorage.setItem(CACHE_KEY, JSON.stringify({ ...me, avatar: undefined }));
        useSocial.setState({ me });
      } catch {
        /* keep the current profile */
      }
    },

    skip: () => set({ skipped: true }),
    showSignIn: () => {
      set({ skipped: false, error: undefined });
      if (get().status === "offline" || get().status === "remote-down") void get().start();
    },
  };
});

/** Wire realtime auth events and start the first check. Desktop only. */
export function startAccount() {
  if (!native) return;
  sc.onFrame((f) => {
    const s = useAccount.getState();
    if (f.type === "oauth_callback" && s.status === "waiting") {
      // The same item also sits in /auth/oauth/pending (one-shot): consume it so a later sign-in doesn't see it.
      void sc.request("/auth/oauth/pending").catch(() => {});
      void handlePendingRef(f);
    } else if (f.type === "session_cleared" && s.status === "signed-in") {
      useAccount.setState({ status: "signed-out" });
      localStorage.removeItem(CACHE_KEY);
      onSignedOut();
      toast({ title: "You were signed out", body: "Sign in again to see friends and guilds. Local builds still work." });
    } else if (f.type === "socket_open" && (s.status === "offline" || s.status === "remote-down")) {
      void s.start();
    }
  });
  void useAccount.getState().start();
}
