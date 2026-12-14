import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, KeyRound, Link2, LogOut, Mail, MonitorX, Trash, Unlink } from "lucide-react";
import { Button, HoldButton } from "@/components/ui/Button";
import { Input, Row } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { native } from "@/backend/tauri";
import { desktopOnly } from "@/lib/instanceActions";
import { useAccount } from "@/stores/account";
import {
  changeAvatar,
  changeHandle,
  changePassword,
  deleteAccount,
  linkProvider,
  LINK_PROVIDERS,
  loadProviders,
  sendPasswordReset,
  signOutEverywhere,
  unlinkProvider,
  useAccountManage,
} from "@/stores/accountManage";
import { useSocial } from "@/stores/social";
import { toast } from "@/stores/ui";

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-[13px] text-fg-3">{hint}</p>}
      <div className="mt-4 rounded-2xl border border-line bg-ink-1 px-4">{children}</div>
    </section>
  );
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Handle and profile picture. */
export function ProfileIdentity() {
  const me = useSocial((s) => s.me);
  const busy = useAccountManage((s) => s.busy);
  const [editing, setEditing] = useState(false);
  const [handle, setHandle] = useState(me.handle);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const saveHandle = async () => {
    setErr("");
    try {
      await changeHandle(handle);
      setEditing(false);
    } catch (e) {
      setErr(msg(e));
    }
  };
  return (
    <Section title="Profile" hint="Your handle is how people find and mention you. Your picture shows in friends, guilds and chat.">
      <Row title="Handle" hint={editing ? err || "3 to 50 letters, numbers, dots, dashes or underscores." : `@${me.handle}`}>
        {editing ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void saveHandle();
            }}
          >
            <Input autoFocus icon={<span className="text-[13px]">@</span>} value={handle} onChange={(e) => setHandle(e.target.value)} wrapClassName="w-[200px]" aria-label="New handle" />
            <Button size="sm" variant="primary" type="submit" loading={busy === "handle"} disabled={!handle.trim() || handle.replace(/^@/, "") === me.handle}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setHandle(me.handle);
              setErr("");
              setEditing(true);
            }}
          >
            Change
          </Button>
        )}
      </Row>
      <Row title="Profile picture" hint="PNG, JPG or WebP. It's cropped to a square.">
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 8 * 1024 * 1024) return toast({ title: "That picture is too big", body: "Pick one under 8 MB.", tone: "warn" });
            void changeAvatar(f);
          }}
        />
        <div className="flex gap-2">
          {me.avatar && (
            <Button size="sm" variant="ghost" disabled={busy === "avatar"} onClick={() => void changeAvatar(null)}>
              Remove
            </Button>
          )}
          <Button size="sm" variant="secondary" icon={<Camera className="size-3.5" />} loading={busy === "avatar"} onClick={() => file.current?.click()}>
            Upload
          </Button>
        </div>
      </Row>
    </Section>
  );
}

/** Linked Google/GitHub/Discord/Microsoft accounts, from `/v1/auth/oauth/providers`. */
export function SignInMethods() {
  const providers = useAccountManage((s) => s.providers);
  const status = useAccountManage((s) => s.status);
  const error = useAccountManage((s) => s.error);
  const linking = useAccountManage((s) => s.linking);
  const busy = useAccountManage((s) => s.busy);
  const hasPassword = useAccountManage((s) => s.hasPassword);
  useEffect(() => {
    if (status === "idle") void loadProviders();
  }, [status]);
  const linkedCount = (providers?.length ?? 0) + (hasPassword ? 1 : 0);
  return (
    <Section title="Sign-in methods" hint="Use any linked account to sign in. Linking opens your browser.">
      {status === "error" && (
        <Row title="Couldn't load linked accounts" hint={error}>
          <Button size="sm" variant="secondary" onClick={() => void loadProviders()}>
            Retry
          </Button>
        </Row>
      )}
      {LINK_PROVIDERS.map((p) => {
        const linked = !!providers?.includes(p.id);
        const waiting = linking === p.id;
        return (
          <Row key={p.id} title={p.label} hint={status === "loading" && !providers ? "Checking…" : waiting ? "Finish in your browser…" : linked ? "Linked" : "Not linked"}>
            {linked ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<Unlink className="size-3.5" />}
                loading={busy === `unlink:${p.id}`}
                disabled={linkedCount <= 1}
                title={linkedCount <= 1 ? "Your only way to sign in can't be removed" : undefined}
                onClick={() => void unlinkProvider(p.id)}
              >
                Unlink
              </Button>
            ) : (
              <Button size="sm" variant="secondary" icon={<Link2 className="size-3.5" />} disabled={!providers || !!linking} loading={waiting} onClick={() => void linkProvider(p.id)}>
                Link
              </Button>
            )}
          </Row>
        );
      })}
    </Section>
  );
}

/** Change the password, or email a reset link (accounts made in the launcher have a random one). */
export function PasswordSection() {
  const busy = useAccountManage((s) => s.busy);
  const hasPassword = useAccountManage((s) => s.hasPassword);
  const email = useSocial((s) => s.me.email);
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const close = () => {
    setOpen(false);
    setCur("");
    setNext("");
    setAgain("");
    setErr("");
  };
  const save = async () => {
    if (next !== again) return setErr("The new passwords don't match.");
    setErr("");
    try {
      await changePassword(cur, next);
      close();
    } catch (e) {
      setErr(msg(e));
    }
  };
  return (
    <Section title="Password" hint="Accounts made in the launcher start with a random password. Use the reset email to set one you know.">
      <Row title="Change password" hint={hasPassword ? "You need your current password." : "No password on this account yet."}>
        <Button size="sm" variant="secondary" icon={<KeyRound className="size-3.5" />} disabled={!hasPassword} onClick={() => setOpen(true)}>
          Change
        </Button>
      </Row>
      <Row title="Reset by email" hint={email ? `Sends a link to ${email}.` : "There's no email on this account."}>
        <Button size="sm" variant="ghost" icon={<Mail className="size-3.5" />} disabled={!email} loading={busy === "reset"} onClick={() => void sendPasswordReset()}>
          Send link
        </Button>
      </Row>
      <Modal open={open} onClose={close} label="Change password" className="w-[min(420px,calc(100vw-48px))]">
        <ModalHeader title="Change password" onClose={close} />
        <form
          className="space-y-3 px-6 pb-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Input type="password" autoComplete="current-password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} aria-label="Current password" />
          <Input type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={next} onChange={(e) => setNext(e.target.value)} aria-label="New password" />
          <Input type="password" autoComplete="new-password" placeholder="New password again" value={again} onChange={(e) => setAgain(e.target.value)} aria-label="New password again" />
          {err && <div className="text-[12px] text-bad">{err}</div>}
          <Button type="submit" variant="primary" className="w-full" loading={busy === "password"} disabled={!cur || !next || !again}>
            Update password
          </Button>
        </form>
      </Modal>
    </Section>
  );
}

/** Sign out, sign out everywhere, delete the account (type your handle, then hold). */
export function SessionSection() {
  const me = useSocial((s) => s.me);
  const busy = useAccountManage((s) => s.busy);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");
  const [withGuilds, setWithGuilds] = useState(false);
  const [err, setErr] = useState("");
  const close = () => {
    setDeleting(false);
    setTyped("");
    setWithGuilds(false);
    setErr("");
  };
  const confirmWord = me.handle || "delete";
  const matches = typed.replace(/^@/, "").trim().toLowerCase() === confirmWord.toLowerCase();
  const doDelete = async () => {
    setErr("");
    try {
      await deleteAccount({ deleteOwnedGuilds: withGuilds });
      close();
    } catch (e) {
      setErr(msg(e));
    }
  };
  return (
    <Section title="Session">
      <Row title="Sign out" hint="Local builds stay on this PC.">
        <Button size="sm" variant="secondary" icon={<LogOut className="size-3.5" />} onClick={() => (native ? void useAccount.getState().signOut() : desktopOnly("Signing out"))}>
          Sign out
        </Button>
      </Row>
      <Row title="Sign out everywhere" hint="Ends every session on every device, this one included. Use it if you lost a device.">
        <Button size="sm" variant="secondary" icon={<MonitorX className="size-3.5" />} loading={busy === "logout-all"} onClick={() => void signOutEverywhere()}>
          Sign out everywhere
        </Button>
      </Row>
      <Row title="Delete account" hint="Removes your profile, friends and guild memberships. Builds on this PC are not deleted.">
        <Button size="sm" variant="danger" icon={<Trash className="size-3.5" />} onClick={() => setDeleting(true)}>
          Delete…
        </Button>
      </Row>
      <Modal open={deleting} onClose={close} label="Delete account" className="w-[min(460px,calc(100vw-48px))]">
        <ModalHeader title="Delete your CultForge account?" sub="This can't be undone. Your profile, friends, messages and guild memberships go. Builds on this PC stay." onClose={close} />
        <div className="space-y-4 px-6 pb-6">
          <div className="text-[12.5px] text-fg-3">
            Type <span className="font-mono text-fg">{confirmWord}</span> to confirm
            <Input wrapClassName="mt-1.5" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Confirm handle" autoComplete="off" />
          </div>
          <label className="flex items-start gap-2.5 text-[12.5px] text-fg-2">
            <input type="checkbox" className="mt-0.5 accent-[var(--color-bad)]" checked={withGuilds} onChange={(e) => setWithGuilds(e.target.checked)} />
            <span>Also delete guilds I own. Otherwise, transfer or delete them first.</span>
          </label>
          {err && <div className="rounded-lg border border-bad/30 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">{err}</div>}
          <HoldButton className="w-full" duration={1800} icon={<Trash className="size-3.5" />} disabled={!matches || busy === "delete"} onConfirm={() => void doDelete()}>
            {busy === "delete" ? "Deleting…" : "Hold to delete forever"}
          </HoldButton>
        </div>
      </Modal>
    </Section>
  );
}
