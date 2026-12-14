/** The chosen background behind every page, and captions for sounds. Both are static: no motion. */
import { Volume2 } from "lucide-react";
import { useCaptions } from "@/lib/notify";
import { useUi } from "@/stores/ui";

export function AppBackground() {
  const bg = useUi((s) => s.prefs.background);
  const image = useUi((s) => s.prefs.backgroundImage);
  const blur = useUi((s) => s.prefs.backgroundBlur);
  const dim = useUi((s) => s.prefs.backgroundDim);
  if (bg === "none" || (bg === "image" && !image)) return null;
  const layer =
    bg === "image"
      ? { backgroundImage: `url("${image}")`, backgroundSize: "cover", backgroundPosition: "center" }
      : bg === "aurora"
        ? { background: "radial-gradient(60% 50% at 15% 0%, color-mix(in oklab, var(--color-accent) 22%, transparent), transparent 70%), radial-gradient(50% 45% at 100% 100%, color-mix(in oklab, var(--color-accent) 12%, transparent), transparent 70%)" }
        : {
            backgroundImage: "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(80% 70% at 50% 0%, black, transparent)",
          };
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -inset-8" style={{ ...layer, filter: blur ? `blur(${blur}px)` : undefined }} />
      {dim > 0 && <div className="absolute inset-0 bg-void" style={{ opacity: dim / 100 }} />}
    </div>
  );
}

/** "Sound captions": a short line naming each sound CultForge plays. */
export function Captions() {
  const text = useCaptions((s) => s.text);
  if (!text) return null;
  return (
    <div role="status" className="pointer-events-none fixed bottom-6 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-2 rounded-lg bg-black/80 px-3 py-1.5 text-[12.5px] text-white">
      <Volume2 className="size-3.5" />[{text}]
    </div>
  );
}
