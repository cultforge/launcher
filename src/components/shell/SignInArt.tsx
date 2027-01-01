import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import creeperStill from "@/assets/motion/creeper-film.webp?url";
import endermanFilm from "@/assets/motion/enderman.mp4?url";
import endermanPoster from "@/assets/motion/enderman-film.webp?url";
import overlookStill from "@/assets/motion/overlook-film.webp?url";
import pickaxeFilm from "@/assets/motion/pickaxe.mp4?url";
import pickaxePoster from "@/assets/motion/pickaxe-film.webp?url";
import villageFilm from "@/assets/motion/village.mp4?url";
import villagePoster from "@/assets/motion/village-film.webp?url";
import { useStill } from "@/components/head/useStill";
import { Cover, Logo } from "@/components/ui/Art";
import { cn } from "@/lib/cn";

const SCENES: { label: string; film?: string; poster?: string; at?: string }[] = [
  { label: "Classic" },
  { label: "Night overlook", poster: overlookStill, at: "72% 50%" },
  { label: "Enchanted pickaxe", film: pickaxeFilm, poster: pickaxePoster, at: "60% 50%" },
  { label: "Enderman at night", film: endermanFilm, poster: endermanPoster, at: "62% 50%" },
  { label: "Creeper in the woods", poster: creeperStill, at: "52% 50%" },
  { label: "Snowy village", film: villageFilm, poster: villagePoster, at: "50% 50%" },
];
const SCENE_MS = 14_000;

/** CULTFORGE typed out letter by letter, tall at the ends like in the old launcher. */
function Wordmark({ still }: { still: boolean }) {
  return (
    <div role="img" aria-label="CultForge" className="flex items-center gap-2 font-mono font-bold leading-none">
      {[..."CULTFORGE"].map((c, i) => (
        <motion.span
          key={i}
          style={{ fontSize: 38 + Math.abs(i - 4) * 5, color: `color-mix(in oklab, #a07bff, #ff5fe0 ${i * 12.5}%)` }}
          initial={still ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 + i * 0.07, duration: 0.3 }}
        >
          {c}
        </motion.span>
      ))}
    </div>
  );
}

/** Left half of the sign-in page. Only the picture changes, so nothing moves under the pointer. */
export function SignInArt({ children }: { children: ReactNode }) {
  const still = useStill();
  const [at, setAt] = useState(() => Math.floor(Math.random() * SCENES.length));
  useEffect(() => {
    if (still) return;
    const t = setTimeout(() => setAt((at + 1) % SCENES.length), SCENE_MS);
    return () => clearTimeout(t);
  }, [at, still]);
  const scene = SCENES[at];

  return (
    <div className="relative isolate h-full overflow-hidden bg-black">
      <AnimatePresence initial={false}>
        <motion.div key={at} className="absolute inset-0 -z-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
          {scene.poster ? (
            <>
              {/* The poster stays when the system can't play the film (Linux without H.264). */}
              {still || !scene.film ? (
                <img src={scene.poster} alt="" className={cn("size-full object-cover", !still && "animate-hue")} style={{ objectPosition: scene.at }} />
              ) : (
                <video src={scene.film} poster={scene.poster} autoPlay muted loop playsInline aria-hidden className="animate-hue size-full object-cover" style={{ objectPosition: scene.at }} />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/10" />
            </>
          ) : (
            <Cover hues={[22, 330]} seed="cultforge-gen3" className="h-full" markClassName="right-[12%] top-[30%] h-[38%]" />
          )}
        </motion.div>
      </AnimatePresence>

      <div className="flex h-full flex-col justify-end p-12">
        <div className="flex h-16 items-center gap-3">
          <Logo className="size-9" />
          {scene.poster ? <Wordmark key={at} still={still} /> : <span className="text-[15px] font-semibold tracking-tight">CultForge</span>}
        </div>
        {children}
        <div className="mt-8 flex gap-1">
          {SCENES.map((s, i) => (
            <button key={s.label} type="button" aria-label={`Show background: ${s.label}`} aria-pressed={i === at} onClick={() => setAt(i)} className="group py-2 pr-1">
              <span className={cn("block h-1 rounded-full transition-all", i === at ? "w-6 bg-white/80" : "w-3 bg-white/25 group-hover:bg-white/50")} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
