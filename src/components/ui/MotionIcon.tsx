import { useStill } from "@/components/head/useStill";
import { cn } from "@/lib/cn";

const FILES = import.meta.glob<string>("../../assets/motion/*.webp", { eager: true, query: "?url", import: "default" });

/** The animated icons of the first CultForge launcher. Stands still when motion is reduced. */
export function MotionIcon({ name, size = 48, className }: { name: "flame" | "pickaxe" | "swords" | "moon" | "dragon" | "comet"; size?: number; className?: string }) {
  const still = useStill();
  return <img src={FILES[`../../assets/motion/${name}${still ? "-still" : ""}.webp`]} width={size} height={size} alt="" draggable={false} className={cn("shrink-0", className)} />;
}
