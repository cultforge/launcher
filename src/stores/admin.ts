/**
 * Staff (admin) session. The console and its title-bar toggle exist only while
 * `isAdmin === true`, and that only comes from a successful `/admin/whoami`
 * for the account that is signed in right now:
 *
 * - checked on sign-in, every 10 minutes, and every time the console opens;
 * - any failure, `admin: false`, sign-out or a different account → everything
 *   is cleared and the console closes at once;
 * - nothing security-relevant is persisted (only the last open section);
 * - mutations need an active step-up capability; a 401/403 drops it.
 *
 * Browser preview: admin only with `?admin=preview` (mock data, see
 * `backend/adminMock.ts`), otherwise a non-admin.
 */
import { create } from "zustand";
import { native } from "@/backend/tauri";
import { SidecarError } from "@/backend/sidecar";
import {
  adminPreview,
  adminRequest,
  fetchCatalog,
  fetchWhoami,
  isCapabilityError,
  postStepUp,
  type CatalogAuth,
  type CatalogEntry,
  type StepUpHints,
} from "@/backend/admin";
import { buildAdminQuery, type QueryInput, type Rec } from "@/lib/adminParse";
import { onSession, useAccount } from "./account";
import { useNav } from "./nav";
import { useSocial } from "./social";
import { toast } from "./ui";

export type AdminSection =
  | "home"
  | "health"
  | "audit"
  | "inbox"
  | "users"
  | "limits"
  | "guilds"
  | "invites"
  | "comms"
  | "auth"
  | "chloe"
  | "hotfixes"
  | "reports"
  | "session";

export const ADMIN_SECTION_LABEL: Record<AdminSection, string> = {
  home: "Command center",
  health: "Health",
  audit: "Activity",
  inbox: "Triage",
  users: "People",
  limits: "Throttles",
  guilds: "Guilds",
  invites: "Invites",
  comms: "Broadcasts",
  auth: "Sign-in",
  chloe: "Chloe",
  hotfixes: "Hotfix notices",
  reports: "Reports",
  session: "Access",
};

export const ADMIN_SECTIONS = Object.keys(ADMIN_SECTION_LABEL) as AdminSection[];

/** Section ids from the previous console (saved section, ?console= links). */
const LEGACY_SECTION: Record<string, AdminSection> = { overview: "home", "rate-limits": "limits" };

export function asSection(v: string | null): AdminSection | null {
  if (!v) return null;
  const s = LEGACY_SECTION[v] ?? v;
  return ADMIN_SECTIONS.includes(s as AdminSection) ? (s as AdminSection) : null;
}

/** A user or guild opened as its own page inside the console. */
export interface AdminEntity {
  kind: "user" | "guild";
  id: string;
  /** Display name while the record loads. */
  label?: string;
}

interface AdminView {
  section: AdminSection;
  entity: AdminEntity | null;
}

const SECTION_KEY = "cf-gen3-admin-section";
const RECHECK_MS = 10 * 60_000;

function savedSection(): AdminSection {
  try {
    return asSection(localStorage.getItem(SECTION_KEY)) ?? "home";
  } catch {
    return "home";
  }
}

interface AdminState {
  /** null = not checked yet. Only `true` shows anything. */
  isAdmin: boolean | null;
  checking: boolean;
  /** Mock session in the browser preview. */
  preview: boolean;
  roles: string[];
  userId: string | null;
  handle: string | null;
  /** Account id (`me.id`) the last successful check was for. */
  checkedFor: string | null;
  checkedAt: number | null;
  whoami: Rec | null;
  hints: StepUpHints | null;
  capabilityActive: boolean;
  capabilityExpiresAt: number | null;
  /** When this console first saw the capability (for the countdown ring). */
  capabilitySince: number | null;
  stepping: boolean;
  stepUpError: string | null;
  catalog: CatalogEntry[] | null;
  catalogAuth: CatalogAuth | null;
  catalogError: string | null;
  open: boolean;
  section: AdminSection;
  /** Entity page on top of the section (user profile, guild page). */
  entity: AdminEntity | null;
  /** Console-internal back stack. */
  history: AdminView[];

  refresh: () => Promise<boolean>;
  stepUp: () => Promise<boolean>;
  loadCatalog: () => Promise<void>;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setSection: (s: AdminSection) => void;
  openEntity: (e: AdminEntity) => void;
  /** Back inside the console; false when there's nothing to go back to. */
  back: () => boolean;
  /** A staff call came back 401/403: drop the capability. */
  capabilityLost: () => void;
  /** Forget everything (sign-out, failed check). */
  reset: () => void;
}

const CLEARED = {
  isAdmin: false,
  checking: false,
  roles: [] as string[],
  userId: null,
  handle: null,
  checkedFor: null,
  checkedAt: null,
  whoami: null,
  hints: null,
  capabilityActive: false,
  capabilityExpiresAt: null,
  capabilitySince: null,
  stepping: false,
  stepUpError: null,
  catalog: null,
  catalogAuth: null,
  catalogError: null,
  open: false,
  entity: null,
  history: [] as AdminView[],
} satisfies Partial<AdminState>;

/** Bumped on every reset, so a whoami that was in flight can't re-open the gate afterwards. */
let generation = 0;
let expiryTimer = 0;

/** The account is signed in for real (desktop), or the preview runs with ?admin=preview. */
function accountReady(): boolean {
  const status = useAccount.getState().status;
  if (adminPreview) return status === "preview" || status === "signed-in";
  return native && status === "signed-in";
}

const currentAccount = () => useSocial.getState().me.id || null;

function scheduleExpiry(at: number | null) {
  window.clearTimeout(expiryTimer);
  if (at === null) return;
  const ms = at - Date.now();
  if (ms <= 0) {
    useAdmin.setState({ capabilityActive: false });
    return;
  }
  // setTimeout caps at ~24.8 days; a capability never lives that long, but stay safe.
  expiryTimer = window.setTimeout(() => {
    if (useAdmin.getState().capabilityActive) {
      useAdmin.setState({ capabilityActive: false });
      toast({ title: "Admin step-up expired", body: "Step up again before changing anything.", tone: "warn" });
    }
  }, Math.min(ms, 2 ** 31 - 1));
}

export const useAdmin = create<AdminState>()((set, get) => ({
  ...CLEARED,
  isAdmin: null,
  preview: adminPreview,
  section: savedSection(),

  refresh: async () => {
    if (!accountReady()) {
      get().reset();
      return false;
    }
    const gen = generation;
    const account = currentAccount();
    set({ checking: true });
    try {
      const w = await fetchWhoami();
      // Signed out, switched account or reset while we waited: this answer is stale.
      if (gen !== generation || !accountReady() || currentAccount() !== account) return false;
      if (!w.admin) {
        get().reset();
        return false;
      }
      const active = w.local.active && (w.local.expiresAt === null || w.local.expiresAt > Date.now());
      set({
        isAdmin: true,
        checking: false,
        roles: w.roles,
        userId: w.userId,
        handle: w.handle,
        checkedFor: account,
        checkedAt: Date.now(),
        whoami: w.raw,
        hints: w.hints,
        capabilityActive: active,
        capabilityExpiresAt: w.local.expiresAt,
        capabilitySince: active ? (get().capabilitySince ?? Date.now()) : null,
      });
      scheduleExpiry(w.local.active ? w.local.expiresAt : null);
      if (get().catalog === null && get().open) void get().loadCatalog();
      return true;
    } catch {
      if (gen === generation) get().reset();
      return false;
    }
  },

  stepUp: async () => {
    if (get().isAdmin !== true || get().stepping) return false;
    set({ stepping: true, stepUpError: null });
    const gen = generation;
    try {
      const local = await postStepUp();
      if (gen !== generation) return false;
      if (!local.active) throw new SidecarError("The helper didn't grant a capability", 403);
      set({ stepping: false, capabilityActive: true, capabilityExpiresAt: local.expiresAt, capabilitySince: Date.now() });
      scheduleExpiry(local.expiresAt);
      toast({ title: "Stepped up", body: local.expiresAt ? `Admin actions unlocked until ${new Date(local.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : "Admin actions unlocked.", tone: "ok" });
      void get().loadCatalog();
      return true;
    } catch (e) {
      if (gen !== generation) return false;
      const stale = e instanceof SidecarError && (e.status === 401 || e.status === 403);
      const msg = stale
        ? "Step-up needs a recent sign-in. Sign out and sign in again, then step up."
        : e instanceof Error && e.message
          ? e.message
          : "Step-up failed";
      set({ stepping: false, stepUpError: msg, hints: stale && get().hints ? { ...get().hints!, freshEnough: false } : get().hints });
      toast({ title: "Couldn't step up", body: msg, tone: "bad" });
      return false;
    }
  },

  loadCatalog: async () => {
    if (get().isAdmin !== true) return;
    const gen = generation;
    try {
      const { entries, auth } = await fetchCatalog();
      if (gen !== generation) return;
      set({ catalog: entries, catalogAuth: auth, catalogError: null });
    } catch (e) {
      if (gen !== generation) return;
      set({ catalogError: e instanceof Error ? e.message : "Catalog unavailable" });
    }
  },

  setOpen: (open) => {
    if (!open) {
      if (get().open) set({ open: false });
      return;
    }
    if (get().isAdmin !== true) return;
    set({ open: true });
    // Re-check on every open; a failed check closes it again.
    void get().refresh();
    if (get().catalog === null) void get().loadCatalog();
  },

  toggle: () => get().setOpen(!get().open),

  setSection: (section) => {
    const { section: from, entity } = get();
    if (from === section && !entity) return;
    set({ section, entity: null, history: [...get().history, { section: from, entity }].slice(-30) });
    try {
      localStorage.setItem(SECTION_KEY, section);
    } catch {
      /* private mode */
    }
  },

  openEntity: (e) => {
    const { section, entity } = get();
    if (entity && entity.kind === e.kind && entity.id === e.id) return;
    set({ entity: e, history: [...get().history, { section, entity }].slice(-30) });
  },

  back: () => {
    const h = get().history;
    if (!h.length) return false;
    const prev = h[h.length - 1];
    set({ section: prev.section, entity: prev.entity, history: h.slice(0, -1) });
    return true;
  },

  capabilityLost: () => {
    if (!get().capabilityActive) return;
    window.clearTimeout(expiryTimer);
    set({ capabilityActive: false, capabilityExpiresAt: Date.now(), capabilitySince: null });
    toast({ title: "Admin capability ended", body: "The server refused the call. Step up again to continue.", tone: "warn" });
    // Also confirms the account is still an admin at all.
    void get().refresh();
  },

  reset: () => {
    generation++;
    window.clearTimeout(expiryTimer);
    set({ ...CLEARED });
  },
}));

/* ---------------------------------------------------------------- staff calls */

export class AdminActionError extends Error {}

const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Read through the catalog proxy. 401/403 drops the capability. */
export async function adminGet(path: string, query?: QueryInput): Promise<unknown> {
  if (useAdmin.getState().isAdmin !== true) throw new AdminActionError("Admin session ended");
  try {
    return await adminRequest({ method: "GET", path, query: buildAdminQuery(query) });
  } catch (e) {
    if (isCapabilityError(e)) useAdmin.getState().capabilityLost();
    throw new AdminActionError(errMsg(e, "Request failed"));
  }
}

/** Change something. Refuses without an active, unexpired capability. */
export async function adminMutate(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: Rec, query?: QueryInput): Promise<unknown> {
  const s = useAdmin.getState();
  if (s.isAdmin !== true) throw new AdminActionError("Admin session ended");
  if (!s.capabilityActive || (s.capabilityExpiresAt !== null && s.capabilityExpiresAt <= Date.now())) {
    if (s.capabilityActive) useAdmin.setState({ capabilityActive: false });
    throw new AdminActionError("Step up first: admin actions need a fresh capability.");
  }
  try {
    return await adminRequest({ method, path, body, query: buildAdminQuery(query) });
  } catch (e) {
    if (isCapabilityError(e)) useAdmin.getState().capabilityLost();
    throw new AdminActionError(errMsg(e, "Action failed"));
  }
}

/** True while an unexpired capability is held. */
export const capabilityLive = (s: Pick<AdminState, "capabilityActive" | "capabilityExpiresAt">, now = Date.now()) =>
  s.capabilityActive && (s.capabilityExpiresAt === null || s.capabilityExpiresAt > now);

let started = false;

/** Wire the gate: sign-in/out, account changes, periodic re-check, leaving via navigation. */
export function startAdmin() {
  if (started) return;
  started = true;
  if (!native && !adminPreview) {
    useAdmin.setState({ isAdmin: false });
    return;
  }

  onSession({
    signedIn: () => {
      useAdmin.getState().reset();
      void useAdmin.getState().refresh();
    },
    signedOut: () => useAdmin.getState().reset(),
  });

  // Any status other than signed-in (signed out, offline, remote down…) clears the gate.
  useAccount.subscribe((s, prev) => {
    if (s.status !== prev.status && !accountReady()) useAdmin.getState().reset();
  });

  // A different account (id changes) never inherits the previous one's admin.
  useSocial.subscribe((s, prev) => {
    if (s.me.id === prev.me.id) return;
    const a = useAdmin.getState();
    if (a.checkedFor !== null && a.checkedFor !== s.me.id) {
      a.reset();
      void useAdmin.getState().refresh();
    }
  });

  // Navigating anywhere (rail, palette, back) leaves the console.
  useNav.subscribe((s, prev) => {
    if (s.route !== prev.route) useAdmin.getState().setOpen(false);
  });

  window.setInterval(() => {
    if (accountReady()) void useAdmin.getState().refresh();
  }, RECHECK_MS);

  if (accountReady()) {
    void useAdmin
      .getState()
      .refresh()
      .then((ok) => {
        // Preview deep link: ?admin=preview&console=users opens the console on a section,
        // console=user:<id> / guild:<id> on an entity page.
        const want = new URLSearchParams(window.location.search).get("console");
        if (ok && adminPreview && want !== null) {
          const a = useAdmin.getState();
          const m = /^(user|guild):(.+)$/.exec(want);
          if (m) {
            a.setSection(m[1] === "user" ? "users" : "guilds");
            useAdmin.getState().openEntity({ kind: m[1] as AdminEntity["kind"], id: m[2] });
            useAdmin.setState({ history: [] });
          } else {
            const s = asSection(want);
            if (s) a.setSection(s);
            useAdmin.setState({ history: [] });
          }
          useAdmin.getState().setOpen(true);
        }
      });
  }
}
