import type { ReactNode } from "react";
import { Copy } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/kit";
import type { Build } from "@/data/types";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import type { LauncherExtras } from "@/stores/gameSettings";
import { tokenize } from "./jvm";

const MAIN_CLASS: Record<Build["loader"], string> = {
  vanilla: "net.minecraft.client.main.Main",
  fabric: "net.fabricmc.loader.impl.launch.knot.KnotClient",
  quilt: "org.quiltmc.loader.impl.launch.knot.KnotClient",
  forge: "cpw.mods.bootstraplauncher.BootstrapLauncher",
  neoforge: "cpw.mods.bootstraplauncher.BootstrapLauncher",
};

type Part = { text: string; tone: "you" | "auto" | "dim" };

/** The command the launcher will run, in launch order (src-tauri/src/launch.rs). */
function launchParts(build: Build, extras: LauncherExtras): Part[][] {
  const [w, h] = build.resolution.split("x");
  const xms = Math.min(extras.memoryMinMB, build.memoryMB);
  const lines: Part[][] = [];
  const first: Part[] = [];
  if (extras.wrapper.trim()) first.push({ text: extras.wrapper.trim(), tone: "you" });
  first.push({ text: `java${build.java}`, tone: "auto" }, { text: `-Xms${xms}M`, tone: "you" }, { text: `-Xmx${build.memoryMB}M`, tone: "you" });
  lines.push(first);
  lines.push([{ text: "-Djava.library.path=<natives> …", tone: "dim" }]);
  const user = tokenize(build.jvmArgs);
  if (user.length) lines.push(user.map((t) => ({ text: t, tone: "you" as const })));
  lines.push([{ text: build.loader === "forge" || build.loader === "neoforge" ? "<loader JVM args> -p <modules>" : "<profile JVM args> -cp <classpath>", tone: "dim" }]);
  lines.push([{ text: MAIN_CLASS[build.loader], tone: "auto" }]);
  const game: Part[] = [
    { text: "--username <you> --version", tone: "dim" },
    { text: build.loader === "vanilla" ? build.mc : `${build.mc}-${build.loader}${build.loaderVersion ? `-${build.loaderVersion}` : ""}`, tone: "auto" },
    { text: "--gameDir <instance>", tone: "dim" },
    { text: `--width ${w} --height ${h}`, tone: "you" },
  ];
  if (build.fullscreen) game.push({ text: "--fullscreen", tone: "you" });
  lines.push(game);
  return lines;
}

export function LaunchPreview({ build, extras, className, saved }: { build: Build; extras: LauncherExtras; className?: string; saved?: ReactNode }) {
  const lines = launchParts(build, extras);
  const plain = lines.map((l) => l.map((p) => p.text).join(" ")).join(" \\\n  ");
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">Launch preview</span>
        <div className="flex items-center gap-1">
          {saved}
          <IconButton size="sm" label="Copy command" onClick={() => copy(plain, "Command copied")}>
            <Copy className="size-3.5" />
          </IconButton>
        </div>
      </div>
      <pre className="selectable mt-3 whitespace-pre-wrap break-all rounded-lg border border-line bg-ink-2 p-3 font-mono text-[11px] leading-relaxed">
        {lines.map((l, i) => (
          <div key={i} className={cn(i > 0 && "pl-3")}>
            {l.map((p, j) => (
              <span key={j} className={p.tone === "you" ? "text-fg" : p.tone === "auto" ? "text-fg-2" : "text-fg-4"}>
                {j > 0 ? " " : ""}
                {p.text}
              </span>
            ))}
          </div>
        ))}
      </pre>
      <p className="mt-3 text-[12px] leading-relaxed text-fg-3">Bright parts come from these settings. Changes save as you make them and apply the next time you press Play.</p>
    </Card>
  );
}
