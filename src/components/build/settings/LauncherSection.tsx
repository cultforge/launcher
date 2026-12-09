import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, Chip, Empty, Segmented, Slider, Switch } from "@/components/ui/kit";
import { javaForMc } from "@/backend/native";
import type { Build } from "@/data/types";
import { plural } from "@/lib/format";
import { useApp } from "@/stores/app";
import { DEFAULT_EXTRAS, setExtras, type LauncherExtras } from "@/stores/gameSettings";
import { useUi } from "@/stores/ui";
import { Heading, SettingRow, TextField } from "./controls";
import { LAUNCHER_ROWS, launcherDefaults, matches, recommendedMemory, RESOLUTIONS, type LauncherRowId } from "./logic";

export function LauncherSection({ build, q, extras }: { build: Build; q: string; extras: LauncherExtras }) {
  const patch = useApp((s) => s.patchBuild);
  const javaRuntimes = useApp((s) => s.java);
  const afterPref = useUi((s) => s.prefs.afterLaunch);
  const mods = useApp((s) => s.content.filter((c) => c.buildId === build.id && c.kind === "mod").length);
  const set = (p: Partial<Build>) => patch(build.id, p);
  const recommended = recommendedMemory(mods);
  const def = launcherDefaults(build, mods, afterPref);
  const needJava = javaForMc(build.mc);
  const majors = [...new Set([...javaRuntimes.map((j) => j.major), build.java])].sort((a, b) => b - a);
  const resOptions = RESOLUTIONS.includes(build.resolution) ? RESOLUTIONS : [...RESOLUTIONS, build.resolution];
  const xmsValue = extras.memoryMinMB >= build.memoryMB ? "max" : String(extras.memoryMinMB);
  const show = (id: LauncherRowId) => {
    const r = LAUNCHER_ROWS.find((x) => x.id === id)!;
    return matches(q, r.title, r.hint);
  };
  const anyChanged =
    build.memoryMB !== def.memoryMB ||
    build.java !== def.java ||
    build.resolution !== def.resolution ||
    build.fullscreen !== def.fullscreen ||
    build.afterLaunch !== def.afterLaunch ||
    extras.dedicatedGpu !== DEFAULT_EXTRAS.dedicatedGpu ||
    extras.wrapper !== DEFAULT_EXTRAS.wrapper ||
    extras.cpuPin !== DEFAULT_EXTRAS.cpuPin ||
    extras.memoryMinMB !== DEFAULT_EXTRAS.memoryMinMB;
  const visible = LAUNCHER_ROWS.filter((r) => show(r.id)).length;

  return (
    <div>
      <Heading
        title="Launcher"
        hint="How CultForge starts this build."
        action={
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw className="size-3.5" />}
            disabled={!anyChanged}
            onClick={() => {
              set(def);
              setExtras(build.id, { ...DEFAULT_EXTRAS });
            }}
          >
            Reset all
          </Button>
        }
      />
      {visible === 0 ? (
        <Card>
          <Empty title="No launcher settings match" className="py-10" />
        </Card>
      ) : (
        <Card className="px-5 py-1">
          {show("memory") && (
            <SettingRow
              q={q}
              title="Memory"
              hint={`The green band is what we'd suggest for ${plural(mods, "mod")}.`}
              changed={build.memoryMB !== def.memoryMB}
              onReset={() => set({ memoryMB: def.memoryMB })}
              resetTitle={`Reset to ${def.memoryMB / 1024} GB`}
            >
              <div className="w-[320px]">
                <div className="mb-1 text-right text-[13px] font-semibold tabular">{build.memoryMB / 1024} GB</div>
                <Slider
                  value={build.memoryMB}
                  min={2048}
                  max={24576}
                  step={512}
                  band={recommended}
                  onChange={(v) => set({ memoryMB: v })}
                  marks={[2048, 8192, 16384, 24576]}
                  format={(v) => `${v / 1024}G`}
                />
              </div>
            </SettingRow>
          )}
          {show("xms") && (
            <SettingRow
              q={q}
              title="Start memory"
              hint="Reserved when the game starts. Same as max avoids resizing pauses but holds the RAM."
              changed={extras.memoryMinMB !== DEFAULT_EXTRAS.memoryMinMB}
              onReset={() => setExtras(build.id, { memoryMinMB: DEFAULT_EXTRAS.memoryMinMB })}
            >
              <Segmented
                size="sm"
                value={["1024", "2048", "4096", "max"].includes(xmsValue) ? xmsValue : "custom"}
                onChange={(v) => setExtras(build.id, { memoryMinMB: v === "max" ? build.memoryMB : v === "custom" ? extras.memoryMinMB : Number(v) })}
                options={[
                  { value: "1024", label: "1 GB" },
                  { value: "2048", label: "2 GB" },
                  { value: "4096", label: "4 GB", disabled: build.memoryMB < 4096 },
                  { value: "max", label: "Same as max" },
                  ...(["1024", "2048", "4096", "max"].includes(xmsValue) ? [] : [{ value: "custom", label: `${extras.memoryMinMB / 1024} GB` }]),
                ]}
              />
            </SettingRow>
          )}
          {show("java") && (
            <SettingRow
              q={q}
              title="Java"
              hint={
                build.java < needJava ? (
                  <span className="flex items-center gap-1 text-warn">
                    <TriangleAlert className="size-3" /> Minecraft {build.mc} needs Java {needJava} or newer.
                  </span>
                ) : (
                  "Managed runtimes are downloaded and updated for you."
                )
              }
              changed={build.java !== def.java}
              onReset={() => set({ java: def.java })}
              resetTitle={`Reset to Java ${def.java}`}
            >
              <Segmented size="sm" value={String(build.java)} onChange={(v) => set({ java: Number(v) })} options={majors.map((m) => ({ value: String(m), label: `Java ${m}` }))} />
            </SettingRow>
          )}
          {show("window") && (
            <SettingRow q={q} title="Window size" changed={build.resolution !== def.resolution} onReset={() => set({ resolution: def.resolution })}>
              <Segmented size="sm" value={build.resolution} onChange={(v) => set({ resolution: v })} options={resOptions.map((r) => ({ value: r, label: r.replace("x", "×") }))} />
              <TextField
                value=""
                placeholder="Custom"
                ariaLabel="Custom window size"
                className="w-24 font-mono text-[12px]"
                validate={(v) => /^\s*\d{3,5}\s*[x×*]\s*\d{3,5}\s*$/i.test(v)}
                onCommit={(v) => set({ resolution: v.replace(/\s/g, "").replace(/[×*X]/, "x") })}
              />
            </SettingRow>
          )}
          {show("fullscreen") && (
            <SettingRow q={q} title="Fullscreen" changed={build.fullscreen !== def.fullscreen} onReset={() => set({ fullscreen: def.fullscreen })}>
              <Switch checked={build.fullscreen} onChange={(v) => set({ fullscreen: v })} label="Fullscreen" />
            </SettingRow>
          )}
          {show("after") && (
            <SettingRow
              q={q}
              title="While you play"
              hint="What CultForge does after the game window opens."
              changed={build.afterLaunch !== def.afterLaunch}
              onReset={() => set({ afterLaunch: def.afterLaunch })}
            >
              <Segmented
                size="sm"
                value={build.afterLaunch}
                onChange={(v) => set({ afterLaunch: v })}
                options={[
                  { value: "hide", label: "Hide to tray" },
                  { value: "minimize", label: "Minimize" },
                  { value: "keep", label: "Stay open" },
                ]}
              />
            </SettingRow>
          )}
          {show("gpu") && (
            <SettingRow
              q={q}
              title="Use the dedicated GPU"
              hint="On laptops with two graphics chips, ask the system to run Java on the faster one."
              changed={extras.dedicatedGpu !== DEFAULT_EXTRAS.dedicatedGpu}
              onReset={() => setExtras(build.id, { dedicatedGpu: DEFAULT_EXTRAS.dedicatedGpu })}
            >
              <Switch checked={extras.dedicatedGpu} onChange={(v) => setExtras(build.id, { dedicatedGpu: v })} label="Use the dedicated GPU" />
            </SettingRow>
          )}
          {show("wrapper") && (
            <SettingRow
              q={q}
              title="Wrapper command"
              hint="Runs Java through another program, like gamemoderun, prime-run or mangohud."
              changed={extras.wrapper !== DEFAULT_EXTRAS.wrapper}
              onReset={() => setExtras(build.id, { wrapper: "" })}
            >
              <TextField value={extras.wrapper} onCommit={(v) => setExtras(build.id, { wrapper: v.trim() })} mono placeholder="None" className="w-56" ariaLabel="Wrapper command" />
            </SettingRow>
          )}
          {show("cpu") && (
            <SettingRow
              q={q}
              title={"Pin to a CPU core"}
              hint={
                <span className="flex items-center gap-1.5">
                  <Chip className="h-5 px-1.5 text-[10.5px]">Experimental</Chip> Gives the game a core of its own and high priority.
                </span>
              }
              changed={extras.cpuPin !== DEFAULT_EXTRAS.cpuPin}
              onReset={() => setExtras(build.id, { cpuPin: false })}
            >
              <Switch checked={extras.cpuPin} onChange={(v) => setExtras(build.id, { cpuPin: v })} label="Pin to a CPU core" />
            </SettingRow>
          )}
        </Card>
      )}
    </div>
  );
}
