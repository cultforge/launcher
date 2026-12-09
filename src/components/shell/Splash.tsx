import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BrandMark } from "@/components/ui/Art";
import { Embers } from "@/components/ui/fx";
import { useAccount } from "@/stores/account";
import { useApp } from "@/stores/app";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

const WORD = "CULTFORGE";
const MIN_MS = 1700;
const MAX_MS = 14_000;

type Phase = "prefs" | "services" | "signin" | "builds" | "welcome";

const LABEL: Record<Phase, string> = {
  prefs: "Restoring preferences",
  services: "Starting local services",
  signin: "Signing in",
  builds: "Reading your builds",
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
 * Boot splash: the controller mark is struck out of a ring of molten light,
 * the wordmark settles letter by letter, and a progress rail follows the real
 * boot steps (helper, sign-in, builds). It never blocks for long: after a few
 * seconds it says so, and it lets you in regardless.
 */
export function Splash() {
  const enabled = useUi((s) => s.prefs.splash);
  const motionPref = useUi((s) => s.prefs.motion);
  const phase = usePhase();
  const name = useSocial((s) => s.me.name);
  const signedIn = useAccount((s) => s.status === "signed-in" || s.status === "preview");
  const [shown, setShown] = useState(enabled);
  const [t, setT] = useState(0);
  const [start] = useState(() => performance.now());

  useEffect(() => {
    if (!shown) return;
    const id = window.setInterval(() => setT(performance.now() - start), 200);
    return () => window.clearInterval(id);
  }, [shown, start]);

  const ready = phase === "welcome" && t >= MIN_MS;
  // Separate from the ticker: a timer cleared on every tick would never fire.
  useEffect(() => {
    if (!shown || !ready) return;
    const id = window.setTimeout(() => setShown(false), 650);
    return () => window.clearTimeout(id);
  }, [ready, shown]);
  useEffect(() => {
    if (shown && t >= MAX_MS) setShown(false);
  }, [t, shown]);

  const steps: Phase[] = ["prefs", "services", "signin", "builds", "welcome"];
  const idx = t < 350 ? 0 : steps.indexOf(phase);
  const progress = ready ? 1 : Math.min(0.92, (idx + 0.5) / steps.length + Math.min(0.15, t / 40_000));
  const reduced = motionPref === "reduced";

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key="splash"
          className="fixed inset-0 z-[500] grid place-items-center overflow-hidden bg-[#050307]"
          exit={{ opacity: 0, scale: 1.04, filter: "blur(8px)" }}
          transition={{ duration: 0.55, ease: [0.4, 0, 0.2, 1] }}
          data-tauri-drag-region
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_45%,rgb(122_44_255/0.22),transparent_70%)]" />
          {!reduced && <Embers count={52} color="255,120,200" className="opacity-70" />}

          <div className="relative flex flex-col items-center">
            <div className="relative grid size-[168px] place-items-center">
              {/* molten ring */}
              <motion.div
                className="absolute inset-0 rounded-full"
                style={{
                  background: "conic-gradient(from 0deg, transparent 0deg, #7a2cff 70deg, #ff2bd6 150deg, #ffb36b 200deg, transparent 260deg)",
                  WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
                  mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
                }}
                initial={{ opacity: 0, rotate: -90 }}
                animate={{ opacity: 1, rotate: reduced ? 0 : 270 }}
                transition={{ opacity: { duration: 0.4 }, rotate: { duration: 2.4, ease: [0.3, 0, 0.2, 1], repeat: Infinity, repeatType: "loop" } }}
              />
              <motion.div
                className="absolute inset-3 rounded-full bg-[radial-gradient(circle,rgb(255_43_214/0.25),transparent_65%)]"
                animate={reduced ? undefined : { opacity: [0.4, 1, 0.4], scale: [0.95, 1.05, 0.95] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
              />
              <motion.div initial={{ scale: 0.4, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.45, duration: 0.9, delay: 0.15 }}>
                <BrandMark className="size-[84px] drop-shadow-[0_0_28px_rgb(255_43_214/0.6)]" />
              </motion.div>
              {/* strike flash */}
              {!reduced && (
                <motion.div
                  className="absolute inset-0 rounded-full bg-white"
                  initial={{ opacity: 0, scale: 0.3 }}
                  animate={{ opacity: [0, 0.7, 0], scale: [0.3, 1.1, 1.4] }}
                  transition={{ duration: 0.6, delay: 0.32, ease: "easeOut" }}
                  style={{ mixBlendMode: "overlay" }}
                />
              )}
            </div>

            <div className="mt-8 flex" aria-label="CultForge">
              {WORD.split("").map((c, i) => (
                <motion.span
                  key={i}
                  className="bg-gradient-to-b from-white to-white/55 bg-clip-text text-[26px] font-black text-transparent"
                  initial={{ opacity: 0, y: 14, letterSpacing: "0.9em", filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, letterSpacing: "0.42em", filter: "blur(0px)" }}
                  transition={{ delay: 0.45 + i * 0.05, duration: 0.6, ease: [0.2, 0.9, 0.1, 1] }}
                >
                  {c}
                </motion.span>
              ))}
            </div>

            <div className="mt-9 h-[3px] w-[260px] overflow-hidden rounded-full bg-white/[0.07]">
              <motion.div
                className="h-full rounded-full"
                style={{ background: "linear-gradient(90deg,#7a2cff,#ff2bd6,#ffb36b)", boxShadow: "0 0 12px #ff2bd6" }}
                initial={{ width: "0%" }}
                animate={{ width: `${progress * 100}%` }}
                transition={{ duration: 0.6, ease: [0.2, 0.9, 0.1, 1] }}
              />
            </div>
            <div className="mt-3 h-5 text-[12.5px] text-white/55">
              <AnimatePresence mode="wait">
                <motion.span key={ready ? "w" : steps[idx]} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }} className="block">
                  {ready ? (signedIn && name ? `Welcome, ${name.split(/\s+/)[0]}` : "Welcome") : `${LABEL[steps[idx]]}…`}
                </motion.span>
              </AnimatePresence>
            </div>
            <AnimatePresence>
              {t > 5000 && !ready && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-4 flex flex-col items-center gap-2 text-[11.5px] text-white/40">
                  Still working… the first start can take a little longer.
                  <button type="button" onClick={() => setShown(false)} className="rounded-full border border-white/15 px-3 py-1 text-white/70 transition-colors hover:border-white/30 hover:text-white">
                    Go in now
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
