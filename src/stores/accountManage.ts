/**
 * Account management (Settings → Account), desktop through the helper:
 *   linked sign-ins   auth/list_oauth_providers, auth/link_oauth_provider
 *                     (opens the provider in the browser; it returns to the
 *                     helper's /auth/callback), auth/unlink_oauth_provider
 *   password          auth/update_password (SHA-256 digests, like sign-up),
 *                     auth/password_forgot (reset link by email)
 *   sessions          auth/ct_logout_all, then the helper's /logout
 *   handle, avatar    helper /auth/update_handle, /auth/update_avatar
 *   delete            helper /auth/delete_account (soft delete; the helper
 *                     clears the session and broadcasts session_cleared)
 * The preview simulates each step.
 */
import { create } from "zustand";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { onSession, useAccount } from "./account";
import { useSocial } from "./social";
import { toast } from "./ui";

export type LinkProvider = "google" | "github" | "discord" | "microsoft";
export const LINK_PROVIDERS: { id: LinkProvider; label: string }[] = [
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
  { id: "discord", label: "Discord" },
  { id: "microsoft", label: "Microsoft" },
];

interface ManageState {
  providers: LinkProvider[] | null;
  hasPassword: boolean;
  status: "idle" | "loading" | "ready" | "error";
  error?: string;
  /** Provider waiting for the browser to finish linking. */
  linking: LinkProvider | null;
  busy: string | null;
}

export const useAccountManage = create<ManageState>()(() => ({
  providers: native ? null : ["google", "github"],
  hasPassword: !native,
  status: native ? "idle" : "ready",
  linking: null,
  busy: null,
}));

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const setBusy = (busy: string | null) => useAccountManage.setState({ busy });

/** SHA-256 hex digest: CultForge never receives plain passwords. */
export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadProviders() {
  if (!native) return;
  useAccountManage.setState((s) => ({ status: s.providers ? s.status : "loading", error: undefined }));
  try {
    const o = sc.objOf(await sc.send("auth", "list_oauth_providers"), []);
    const list = (Array.isArray(o.providers) ? o.providers : []).map((p) => String(p).toLowerCase()).filter((p): p is LinkProvider => LINK_PROVIDERS.some((x) => x.id === p));
    useAccountManage.setState({ providers: list, hasPassword: o.has_password === true, status: "ready" });
  } catch (e) {
    useAccountManage.setState({ status: "error", error: errMsg(e) });
  }
}

export async function linkProvider(p: LinkProvider) {
  const label = LINK_PROVIDERS.find((x) => x.id === p)?.label ?? p;
  if (!native) {
    useAccountManage.setState((s) => ({ providers: [...new Set([...(s.providers ?? []), p])] }));
    toast({ title: `${label} linked`, tone: "ok" });
    return;
  }
  setBusy(`link:${p}`);
  try {
    const redirect = `${await sc.origin()}/auth/callback`;
    const r = sc.objOf(await sc.send("auth", "link_oauth_provider", { provider: p, redirect_uri: redirect }), ["data"]);
    const url = [r.location, r.url, r.redirect].find((v): v is string => typeof v === "string" && /^https?:\/\//.test(v));
    if (!url) throw new Error(sc.str(r, "message", "detail") || "CultForge didn't return a sign-in page.");
    await sc.openExternal(url);
    useAccountManage.setState({ linking: p });
    toast({ title: `Finish linking ${label} in your browser`, body: "This page updates when you're done." });
  } catch (e) {
    toast({ title: `Couldn't link ${label}`, body: errMsg(e), tone: "bad" });
  } finally {
    setBusy(null);
  }
}

export async function unlinkProvider(p: LinkProvider) {
  const label = LINK_PROVIDERS.find((x) => x.id === p)?.label ?? p;
  const s = useAccountManage.getState();
  if ((s.providers?.length ?? 0) <= 1 && !s.hasPassword) {
    toast({ title: `${label} is your only way to sign in`, body: "Link another account first.", tone: "warn" });
    return;
  }
  if (!native) {
    useAccountManage.setState((st) => ({ providers: (st.providers ?? []).filter((x) => x !== p) }));
    toast({ title: `${label} unlinked` });
    return;
  }
  setBusy(`unlink:${p}`);
  try {
    await sc.mutate("auth", "unlink_oauth_provider", { provider: p }, "DELETE");
    toast({ title: `${label} unlinked` });
    await loadProviders();
  } catch (e) {
    toast({ title: `Couldn't unlink ${label}`, body: errMsg(e), tone: "bad" });
  } finally {
    setBusy(null);
  }
}

/** Change the password. Throws a readable error for the form. */
export async function changePassword(current: string, next: string) {
  if (next.length < 8) throw new Error("Use at least 8 characters.");
  if (current === next) throw new Error("The new password is the same as the current one.");
  if (!native) {
    toast({ title: "Password updated", tone: "ok" });
    return;
  }
  setBusy("password");
  try {
    await sc.mutate("auth", "update_password", { old_password: await sha256Hex(current), new_password: await sha256Hex(next) });
    toast({ title: "Password updated", tone: "ok" });
    useAccountManage.setState({ hasPassword: true });
  } catch (e) {
    throw new Error(e instanceof sc.SidecarError && e.status === 401 ? "The current password is wrong." : errMsg(e));
  } finally {
    setBusy(null);
  }
}

/** Email a reset link (also how accounts made in the launcher get a password they know). */
export async function sendPasswordReset() {
  const email = useSocial.getState().me.email;
  if (!email) {
    toast({ title: "No email on this account", body: "Link Google, GitHub, Discord or Microsoft to add one.", tone: "warn" });
    return;
  }
  if (!native) {
    toast({ title: "Check your email", body: `A reset link is on its way to ${email}.`, tone: "ok" });
    return;
  }
  setBusy("reset");
  try {
    await sc.mutate("auth", "password_forgot", { email });
    toast({ title: "Check your email", body: `If ${email} is on your account, a reset link is on its way.`, tone: "ok" });
  } catch (e) {
    toast({ title: "Couldn't send the reset link", body: errMsg(e), tone: "bad" });
  } finally {
    setBusy(null);
  }
}

/** Revoke every session on every device, this one included. */
export async function signOutEverywhere() {
  if (!native) {
    toast({ title: "Signed out everywhere" });
    return;
  }
  setBusy("logout-all");
  try {
    const o = sc.objOf(await sc.mutate("auth", "ct_logout_all"), []);
    const n = Number(sc.objOf(o.data ?? {}, []).revoked);
    toast({ title: "Signed out everywhere", body: Number.isFinite(n) ? `${n} session${n === 1 ? "" : "s"} ended.` : undefined });
    await useAccount.getState().signOut();
  } catch (e) {
    toast({ title: "Couldn't sign out everywhere", body: errMsg(e), tone: "bad" });
  } finally {
    setBusy(null);
  }
}

export async function changeHandle(handle: string) {
  const h = handle.replace(/^@/, "").trim();
  if (!/^[A-Za-z0-9_.-]{3,50}$/.test(h)) throw new Error("3 to 50 letters, numbers, dots, dashes or underscores.");
  if (!native) {
    useSocial.setState((s) => ({ me: { ...s.me, handle: h } }));
    toast({ title: `You're now @${h}`, tone: "ok" });
    return;
  }
  setBusy("handle");
  try {
    const r = await sc.request<{ status?: boolean; message?: string }>("/auth/update_handle", { method: "POST", body: { new_handle_name: h } });
    if (r?.status === false) throw new Error(r.message || "That handle can't be used.");
    await useAccount.getState().refresh();
    toast({ title: `You're now @${h}`, tone: "ok" });
  } catch (e) {
    throw new Error(errMsg(e));
  } finally {
    setBusy(null);
  }
}

/** Shrink a picture to a 256 px square PNG before upload. */
async function squarePng(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("That file isn't an image CultForge can read."));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    if (!g) throw new Error("Couldn't prepare the picture.");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Upload a new profile picture, or clear it with `null`. */
export async function changeAvatar(file: File | null) {
  if (!native) {
    if (file) {
      const dataUrl = await squarePng(file);
      useSocial.setState((s) => ({ me: { ...s.me, avatar: dataUrl } }));
    } else useSocial.setState((s) => ({ me: { ...s.me, avatar: undefined } }));
    toast({ title: file ? "Profile picture updated" : "Profile picture removed", tone: "ok" });
    return;
  }
  setBusy("avatar");
  try {
    const body = file ? { avatar_base64: await squarePng(file), content_type: "image/png" } : { avatar_url: null };
    const r = await sc.request<{ status?: boolean; message?: string }>("/auth/update_avatar", { method: "POST", body });
    if (r?.status === false) throw new Error(r.message || "The picture wasn't accepted.");
    const me = useSocial.getState().me;
    useSocial.setState({ me: { ...me, avatar: file ? sc.avatarUrl(me.id, Date.now()) : undefined } });
    toast({ title: file ? "Profile picture updated" : "Profile picture removed", tone: "ok" });
  } catch (e) {
    toast({ title: "Couldn't change your picture", body: errMsg(e), tone: "bad" });
  } finally {
    setBusy(null);
  }
}

/** Delete (deactivate) the account. Throws a readable error; 409 means you still own guilds. */
export async function deleteAccount(opts: { deleteOwnedGuilds: boolean }): Promise<void> {
  if (!native) {
    toast({ title: "Account deleted", body: "Preview only: nothing was removed.", tone: "warn" });
    return;
  }
  setBusy("delete");
  try {
    const r = await sc.request<{ status?: boolean; message?: string }>("/auth/delete_account", { method: "POST", body: { confirm: true, delete_owned_guilds: opts.deleteOwnedGuilds } });
    if (r?.status === false) throw new Error(r.message || "The account wasn't deleted.");
    toast({ title: "Your account was deleted", body: "Builds on this PC are still here." });
  } catch (e) {
    if (e instanceof sc.SidecarError && e.status === 409) throw new Error("You still own guilds. Delete them first, or tick the box to delete them with your account.");
    throw new Error(errMsg(e));
  } finally {
    setBusy(null);
  }
}

let started = false;
/** Refresh linked accounts when a link finishes in the browser. Desktop only. */
export function startAccountManage() {
  if (started || !native) return;
  started = true;
  sc.onFrame((f) => {
    if (f.type !== "oauth_callback" || !useAccountManage.getState().linking) return;
    // The callback also sits in /auth/oauth/pending (one-shot): consume it so sign-in doesn't see it later.
    void sc.request("/auth/oauth/pending").catch(() => {});
    const p = useAccountManage.getState().linking;
    useAccountManage.setState({ linking: null });
    const ok = f.status !== false;
    toast({ title: ok ? `${LINK_PROVIDERS.find((x) => x.id === p)?.label ?? "Account"} linked` : "Linking didn't finish", body: ok ? undefined : sc.str(f, "message") || undefined, tone: ok ? "ok" : "bad" });
    void loadProviders();
  });
  onSession({ signedIn: () => void loadProviders(), signedOut: () => useAccountManage.setState({ providers: null, status: "idle", linking: null }) });
}
