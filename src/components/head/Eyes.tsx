/**
 * "Someone is here": two cartoon eyes in a small pill that follow the cursor
 * and blink now and then, with the watcher count. Renders nothing (fading
 * out) when nobody is watching. Reduced motion keeps the pupils centred.
 */
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { useStill } from "./useStill";

/** "Mira, Bram +1": at most `max` names, the rest as a count. */
function namesLine(count: number, names: string[] | undefined, max: number): string {
  const shown = (names ?? []).slice(0, max);
  if (!shown.length) return "";
  const more = count - shown.length;
  return shown.join(", ") + (more > 0 ? ` +${more}` : "");
}

const EYE = 15; // sclera diameter, px
const PUPIL = 6.5;
const REACH = (EYE - PUPIL) / 2 - 1.2;

function EyesPair() {
  const still = useStill();
  const wrap = useRef<HTMLSpanElement>(null);
  const pupils = useRef<(HTMLSpanElement | null)[]>([]);
  const lids = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (still) return;
    let tx = 0, ty = 0, x = 0, y = 0;
    let last = performance.now();
    let nextBlink = last + 1800 + Math.random() * 2500;
    let blinkFrom = 0;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const r = wrap.current?.getBoundingClientRect();
      if (!r) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      // Pupils reach the rim for anything further than ~240 px away.
      const k = Math.min(1, d / 240) * REACH;
      tx = (dx / d) * k;
      ty = (dy / d) * k;
    };
    const onLeave = (e: MouseEvent) => {
      if (!e.relatedTarget) tx = ty = 0;
    };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const ease = 1 - Math.exp(-dt * 7);
      x += (tx - x) * ease;
      y += (ty - y) * ease;
      for (const p of pupils.current) if (p) p.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
      if (!blinkFrom && now >= nextBlink) blinkFrom = now;
      let lid = 0;
      if (blinkFrom) {
        // 180 ms: close, open. A soft triangle, no snap.
        const t = (now - blinkFrom) / 180;
        lid = t < 0.5 ? t * 2 : Math.max(0, 2 - t * 2);
        if (t >= 1) {
          blinkFrom = 0;
          nextBlink = now + 2800 + Math.random() * 4200;
          lid = 0;
        }
      }
      for (const l of lids.current) if (l) l.style.transform = `scaleY(${lid.toFixed(3)})`;
      raf = requestAnimationFrame(frame);
    };
    window.addEventListener("pointermove", onMove);
    document.addEventListener("mouseout", onLeave);
    raf = requestAnimationFrame(frame);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onLeave);
      cancelAnimationFrame(raf);
    };
  }, [still]);

  return (
    <span ref={wrap} className="flex items-center gap-[3px]" aria-hidden>
      {[0, 1].map((i) => (
        <span key={i} className="relative overflow-hidden rounded-full bg-[#f4f4f2] shadow-[inset_0_-2px_0_rgb(0_0_0/0.14)]" style={{ width: EYE, height: EYE }}>
          <span
            ref={(el) => {
              pupils.current[i] = el;
            }}
            className="absolute rounded-full bg-[#121216]"
            style={{ width: PUPIL, height: PUPIL, left: (EYE - PUPIL) / 2, top: (EYE - PUPIL) / 2 }}
          >
            <span className="absolute left-[22%] top-[18%] size-[1.8px] rounded-full bg-white/90" />
          </span>
          <span
            ref={(el) => {
              lids.current[i] = el;
            }}
            className="absolute inset-0 origin-top bg-ink-4"
            style={{ transform: "scaleY(0)" }}
          />
        </span>
      ))}
    </span>
  );
}

export function WatchingEyes({ count, names, className }: { count: number; names?: string[]; className?: string }) {
  const short = namesLine(count, names, 2);
  const full = namesLine(count, names, 12);
  const label = `${count} watching${full ? ` · ${full}` : ""}`;
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          key="eyes"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
          className={cn("absolute bottom-5 left-5 z-20", className)}
        >
          <Tooltip label={label} side="top">
            <div
              role="status"
              aria-label={label}
              className="flex h-9 items-center gap-2.5 rounded-full border border-line-2 bg-ink-2/80 pl-2 pr-3.5 shadow-[0_10px_40px_-12px_rgb(0_0_0/0.9)] backdrop-blur-md"
            >
              <EyesPair />
              <span className="max-w-[240px] truncate text-[12px] font-medium text-fg-2 tabular">
                {count} watching
                {short && <span className="font-normal text-fg-3"> · {short}</span>}
              </span>
            </div>
          </Tooltip>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
