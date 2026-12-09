import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, AtSign, CloudOff, ExternalLink, RefreshCw, Shield, Users, WifiOff } from "lucide-react";
import { openExternal } from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { Cover, Logo } from "@/components/ui/Art";
import { Button, Spinner } from "@/components/ui/Button";
import { Empty, Input } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { useAccount, type Provider } from "@/stores/account";
import { useSocial } from "@/stores/social";

/** Preview a state in the browser: ?signin=signed-out|waiting|needs-profile|remote-down|connecting */
const forced = new URLSearchParams(window.location.search).get("signin");

const PROVIDER_LABEL: Record<Provider, string> = { google: "Google", github: "GitHub" };

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.46 1.18 4.94l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38z" />
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden>
      <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57v-2c-3.34.72-4.04-1.6-4.04-1.6-.55-1.4-1.34-1.77-1.34-1.77-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .32.21.7.82.58A12 12 0 0 0 12 .3" />
    </svg>
  );
}

const PERKS: [ReactNode, string, string][] = [
  [<Shield key="s" className="size-4" />, "Guild builds stay in sync", "Your guild publishes a build; you press Play."],
  [<Users key="u" className="size-4" />, "See who's playing", "Join friends on their server in one click."],
  [<WifiOff key="w" className="size-4" />, "Your own builds don't need it", "Local builds launch with or without an account."],
];

const USERNAME = /^[A-Za-z0-9_-]{3,24}$/;

function Shell({ children, k }: { children: ReactNode; k: string }) {
  return (
    <motion.div key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: [0.2, 0.9, 0.1, 1] }}>
      {children}
    </motion.div>
  );
}

function ProfileForm() {
  const draft = useAccount((s) => s.draft);
  const busy = useAccount((s) => s.busy);
  const complete = useAccount((s) => s.completeProfile);
  const cancel = useAccount((s) => s.cancel);
  const [name, setName] = useState(draft?.name ?? "");
  const [handle, setHandle] = useState(draft?.handle ?? "");
  const nameOk = USERNAME.test(name);
  const handleOk = !handle || /^[A-Za-z0-9_.-]{1,32}$/.test(handle);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (nameOk && handleOk && !busy) void complete(name, handle.replace(/^@/, ""));
      }}
    >
      <h1 className="text-[26px] font-semibold tracking-tight">Pick your name</h1>
      <p className="mt-1.5 text-[13.5px] text-fg-2">This is how friends and guilds find you. You can change your handle later.</p>
      <div className="mt-6 space-y-4">
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-fg-2">Username</div>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} placeholder="nova" wrapClassName="h-11" spellCheck={false} />
          <div className={cn("mt-1.5 text-[11.5px]", name && !nameOk ? "text-bad" : "text-fg-4")}>3–24 letters, numbers, _ or -</div>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-fg-2">Handle</div>
          <Input icon={<AtSign className="size-3.5" />} value={handle} onChange={(e) => setHandle(e.target.value.replace(/^@/, "").slice(0, 32))} placeholder={name.toLowerCase() || "nova"} wrapClassName="h-11" spellCheck={false} />
          <div className={cn("mt-1.5 text-[11.5px]", handleOk ? "text-fg-4" : "text-bad")}>{handleOk ? `cultforge.com/u/${handle || name.toLowerCase() || "…"}` : "Letters, numbers, dots, _ or -"}</div>
        </div>
      </div>
      <Button type="submit" variant="primary" size="lg" className="mt-6 w-full" disabled={!nameOk || !handleOk || busy} icon={busy ? <Spinner /> : undefined}>
        Create account
      </Button>
      <button type="button" onClick={cancel} className="mt-3 w-full text-center text-[12.5px] text-fg-3 hover:text-fg">
        Use a different account
      </button>
    </form>
  );
}

export function SignInScreen() {
  const status = useAccount((s) => s.status);
  const skipped = useAccount((s) => s.skipped);
  const error = useAccount((s) => s.error);
  const busy = useAccount((s) => s.busy);
  const provider = useAccount((s) => s.provider);
  const authUrl = useAccount((s) => s.authUrl);
  const { signIn, cancel, skip, start } = useAccount.getState();
  const hasCache = useSocial((s) => !!s.me.id);

  const down = status === "offline" || status === "remote-down";
  const show = (native || !!forced) && !skipped && status !== "signed-in" && status !== "preview" && !((status === "connecting" || down) && hasCache);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
          className="absolute inset-0 z-40 grid grid-cols-[1.1fr_1fr] bg-void"
          role="dialog"
          aria-label="Sign in to CultForge"
        >
          <Cover hues={[22, 330]} seed="cultforge-gen3" className="h-full" markClassName="right-[12%] top-[30%] h-[38%]">
            <div className="flex h-full flex-col justify-end p-12">
              <div className="flex items-center gap-3">
                <Logo className="size-9" />
                <span className="text-[15px] font-semibold tracking-tight">CultForge</span>
              </div>
              <h2 className="mt-5 max-w-[440px] text-[34px] font-semibold leading-[1.1] tracking-tight">Every build. Every guild. One launcher.</h2>
              <div className="mt-8 space-y-4">
                {PERKS.map(([icon, title, body]) => (
                  <div key={title} className="flex gap-3">
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-fg-2">{icon}</span>
                    <div>
                      <div className="text-[13.5px] font-medium">{title}</div>
                      <div className="text-[12.5px] text-fg-3">{body}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Cover>

          <div className="relative flex flex-col justify-center border-l border-line px-14">
            <div className="mx-auto w-full max-w-[360px]">
              <AnimatePresence mode="wait">
                {status === "connecting" && (
                  <Shell k="connecting">
                    <div className="flex flex-col items-center text-center">
                      <Spinner className="size-6" />
                      <div className="mt-4 text-[14px] font-medium">Starting CultForge services…</div>
                      <div className="mt-1 text-[12.5px] text-fg-3">This takes a few seconds the first time.</div>
                    </div>
                  </Shell>
                )}

                {down && (
                  <Shell k="down">
                    <span className="grid size-11 place-items-center rounded-xl border border-warn/30 bg-warn/10 text-warn">
                      <CloudOff className="size-5" />
                    </span>
                    <h1 className="mt-5 text-[26px] font-semibold tracking-tight">{status === "offline" ? "CultForge services didn't start" : "Can't reach CultForge"}</h1>
                    <p className="mt-1.5 text-[13.5px] text-fg-2">
                      {status === "offline"
                        ? "The background helper isn't running, so sign-in, friends and guilds are unavailable."
                        : "Check your connection. Friends, guilds and guild builds come back when it does."}{" "}
                      Your own builds still launch.
                    </p>
                    {error && <div className="mt-3 rounded-lg border border-line bg-ink-1 px-3 py-2 font-mono text-[11px] text-fg-3">{error}</div>}
                    <div className="mt-6 flex gap-2">
                      <Button variant="primary" className="flex-1" onClick={skip}>
                        Play offline
                      </Button>
                      <Button variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => void start()}>
                        Try again
                      </Button>
                    </div>
                  </Shell>
                )}

                {status === "signed-out" && (
                  <Shell k="out">
                    <h1 className="text-[26px] font-semibold tracking-tight">Sign in</h1>
                    <p className="mt-1.5 text-[13.5px] text-fg-2">New here? Signing in with either account creates one.</p>
                    <div className="mt-7 space-y-2.5">
                      {(["google", "github"] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          disabled={busy}
                          onClick={() => void signIn(p)}
                          className="group flex h-12 w-full items-center gap-3 rounded-xl border border-line bg-ink-1 px-4 text-[14px] font-medium transition-colors hover:border-line-2 hover:bg-ink-2 disabled:opacity-60"
                        >
                          {p === "google" ? <GoogleMark /> : <GitHubMark />}
                          <span className="flex-1 text-left">Continue with {PROVIDER_LABEL[p]}</span>
                          {busy && provider === p ? <Spinner /> : <ArrowRight className="size-4 text-fg-4 transition-transform group-hover:translate-x-0.5 group-hover:text-fg-2" />}
                        </button>
                      ))}
                    </div>
                    {error && <div className="mt-3 text-[12.5px] text-bad">{error}</div>}
                    <div className="mt-8 flex items-center gap-3 text-[11px] uppercase tracking-[0.08em] text-fg-4">
                      <span className="h-px flex-1 bg-line" />
                      or
                      <span className="h-px flex-1 bg-line" />
                    </div>
                    <Button variant="ghost" className="mt-4 w-full" onClick={skip}>
                      Play offline
                    </Button>
                    <div className="mt-1 text-center text-[11.5px] text-fg-4">Local builds only. Sign in any time from the account button.</div>
                  </Shell>
                )}

                {status === "waiting" && (
                  <Shell k="waiting">
                    <div className="relative grid size-14 place-items-center">
                      <span className="absolute inset-0 animate-ping rounded-full bg-accent/20" />
                      <span className="relative grid size-12 place-items-center rounded-full border border-accent/40 bg-accent/10 text-accent">
                        {provider === "github" ? <GitHubMark /> : <GoogleMark />}
                      </span>
                    </div>
                    <h1 className="mt-6 text-[26px] font-semibold tracking-tight">Finish in your browser</h1>
                    <p className="mt-1.5 text-[13.5px] text-fg-2">
                      We opened {provider ? PROVIDER_LABEL[provider] : "the"} sign-in in your browser. Come back when it says you're signed in; this screen moves on by itself.
                    </p>
                    {error && <div className="mt-3 text-[12.5px] text-bad">{error}</div>}
                    <div className="mt-6 flex gap-2">
                      <Button variant="secondary" className="flex-1" icon={<ExternalLink className="size-3.5" />} disabled={!authUrl} onClick={() => authUrl && void openExternal(authUrl)}>
                        Open it again
                      </Button>
                      <Button variant="ghost" onClick={cancel}>
                        Cancel
                      </Button>
                    </div>
                  </Shell>
                )}

                {status === "needs-profile" && (
                  <Shell k="profile">
                    <ProfileForm />
                    {error && <div className="mt-3 text-[12.5px] text-bad">{error}</div>}
                  </Shell>
                )}
              </AnimatePresence>
            </div>
            <div className="absolute bottom-6 left-14 right-14 text-center text-[11px] text-fg-4">
              Sign-in happens on CultForge's site in your browser. The launcher never sees your password.
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Browser preview of a sign-in state (see `forced`). */
export function previewSignIn() {
  if (native || !forced) return;
  useAccount.setState({
    status: forced as never,
    provider: "google",
    authUrl: "https://example.invalid",
    draft: { name: "Nova", handle: "nova" },
  });
  // Without a cached profile these states block the window, as on a first launch.
  if (forced === "remote-down" || forced === "offline" || forced === "connecting") useSocial.setState((s) => ({ me: { ...s.me, id: "" } }));
}

/** Desktop pages that need an account show this instead when there's no session. */
export function AccountGate({ icon, what, children }: { icon: ReactNode; what: string; children: ReactNode }) {
  const status = useAccount((s) => s.status);
  if (!native || status === "signed-in" || status === "preview") return <>{children}</>;
  const down = status === "offline" || status === "remote-down" || status === "connecting";
  return (
    <Empty
      className="h-full"
      icon={icon}
      title={down ? `Can't reach CultForge` : `Sign in to see ${what}`}
      body={down ? "Your own builds still launch. This comes back when CultForge is reachable." : "Your own builds work without an account."}
      action={
        down ? (
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => void useAccount.getState().start()}>
            Try again
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => useAccount.getState().showSignIn()}>
            Sign in
          </Button>
        )
      }
    />
  );
}
