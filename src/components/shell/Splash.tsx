import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MyHeadFace } from "@/components/head/MyHead";
import { BrandMark } from "@/components/ui/Art";
import { useAccount } from "@/stores/account";
import { useApp } from "@/stores/app";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

const MIN_MS = 1500;
const MAX_MS = 14_000;
const EASE = [0.22, 0.8, 0.2, 1] as const;

type Phase = "prefs" | "services" | "signin" | "builds" | "welcome";
const STEPS: Phase[] = ["prefs", "services", "signin", "builds", "welcome"];
const LABEL: Record<Phase, string> = {
  prefs: "Preferences",
  services: "Local services",
  signin: "Account",
  builds: "Builds",
  welcome: "Ready",
};

function usePhase(): Phase {
  const auth = useAccount((s) => s.status);
  const loading = useApp((s) => s.loading);
  if (auth === "connecting") return "services";
  if (auth === "waiting") return "signin";
  if (loading) return "builds";
  return "welcome";
}

/**
 * Boot splash, "lights out → ignite", made for OLED: true black with only the
 * lit pixels on, in the user's accent colour. A hairline of light wakes in the
 * middle of the screen, the mark opens out of it, and the line becomes the
 * progress rail with the real boot steps beneath. It leaves with a plain
 * fade, and never blocks for long: after a few seconds it offers a way in.
 */
export function Splash() {
  const enabled = useUi((s) => s.prefs.splash);
  const motionPref = useUi((s) => s.prefs.motion);
  const phase = usePhase();
  const name = useSocial((s) => s.me.name);
  const signedIn = useAccount((s) => s.status === "signed-in");
  const [shown, setShown] = useState(enabled);
  const [t, setT] = useState(0);
  const [start] = useState(() => performance.now());

  useEffect(() => {
    if (!shown) return;
    const id = window.setInterval(() => setT(performance.now() - start), 150);
    return () => window.clearInterval(id);
  }, [shown, start]);

  const ready = phase === "welcome" && t >= MIN_MS;
  useEffect(() => {
    if (!shown || !ready) return;
    const id = window.setTimeout(() => setShown(false), 700);
    return () => window.clearTimeout(id);
  }, [ready, shown]);
  useEffect(() => {
    if (shown && t >= MAX_MS) setShown(false);
  }, [t, shown]);

  const idx = ready ? STEPS.length - 1 : t < 300 ? 0 : Math.min(STEPS.indexOf(phase), STEPS.length - 2);
  const progress = ready ? 1 : Math.min(0.9, (idx + 0.6) / STEPS.length + Math.min(0.1, t / 50_000));
  const reduced = motionPref === "reduced" || (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const d = (s: number) => (reduced ? 0 : s);

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key="splash"
          className="fixed inset-0 z-[500] grid place-items-center bg-black"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          data-tauri-drag-region
          role="status"
          aria-label={ready ? "CultForge is ready" : `Starting CultForge: ${LABEL[STEPS[idx]]}`}
        >
          {/* 88 px per step: the longest label ("Local services") stays on one line. */}
          <div className="relative flex w-[440px] flex-col items-center">
            {/* The mark opens out of the hairline, like a panel waking up. */}
            <div className="relative grid h-[96px] w-full place-items-center">
              <motion.div
                initial={{ clipPath: "inset(50% 0 50% 0)", opacity: 0.6 }}
                animate={{ clipPath: "inset(0% 0 0% 0)", opacity: 1 }}
                transition={{ delay: d(0.55), duration: d(0.7), ease: EASE }}
              >
                <BrandMark tone="accent" className="size-[78px]" />
              </motion.div>
              <motion.span
                className="absolute left-1/2 top-1/2 h-px -translate-x-1/2 -translate-y-1/2 bg-accent"
                style={{ boxShadow: "0 0 10px var(--a)" }}
                initial={{ width: 0, opacity: 1 }}
                animate={{ width: [0, 180, 180], opacity: [1, 1, 0] }}
                transition={{ delay: d(0.1), duration: d(1.1), times: [0, 0.45, 1], ease: EASE }}
              />
            </div>

            <motion.div
              className="mt-7 text-[13px] font-black uppercase tracking-[0.55em] text-white"
              initial={{ opacity: 0, letterSpacing: "0.8em" }}
              animate={{ opacity: 1, letterSpacing: "0.55em" }}
              transition={{ delay: d(0.95), duration: d(0.8), ease: EASE }}
              aria-hidden
            >
              CultForge
            </motion.div>

            {/* Progress rail: the same hairline, now filling with the real boot steps. */}
            <motion.div className="mt-10 w-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(1.1), duration: d(0.4) }}>
              <div className="relative h-px w-full bg-white/[0.08]">
                <motion.div
                  className="absolute inset-y-0 left-0 bg-accent"
                  style={{ boxShadow: "0 0 8px var(--a)" }}
                  animate={{ width: `${progress * 100}%` }}
                  transition={{ duration: d(0.6), ease: EASE }}
                />
              </div>
              <div className="mt-3 grid grid-cols-5">
                {STEPS.map((s, i) => (
                  <span key={s} className="flex flex-col items-center gap-1.5">
                    <span className={i < idx || ready ? "size-1 rounded-full bg-accent" : i === idx ? "size-1 animate-pulse rounded-full bg-white" : "size-1 rounded-full bg-white/15"} />
                    <span className={i === idx && !ready ? "whitespace-nowrap text-[10px] tracking-wide text-white/70" : "whitespace-nowrap text-[10px] tracking-wide text-white/25"}>{LABEL[s]}</span>
                  </span>
                ))}
              </div>
            </motion.div>

            <div className="mt-7 h-8">
              <AnimatePresence>
                {ready && (
                  <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: d(0.3) }} className="flex items-center gap-2.5 text-[13px] text-white/80">
                    {signedIn && <MyHeadFace size={24} />}
                    {signedIn && name ? `Welcome back, ${name.split(/\s+/)[0]}` : "Welcome"}
                  </motion.div>
                )}
                {t > 5000 && !ready && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3 text-[11.5px] text-white/40">
                    The first start can take a little longer.
                    <button type="button" onClick={() => setShown(false)} className="rounded-full border border-white/15 px-3 py-1 text-white/70 transition-colors hover:border-white/30 hover:text-white">
                      Go in now
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
