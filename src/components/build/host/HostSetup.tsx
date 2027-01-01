import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, ExternalLink, Search, TriangleExclamationPoint } from "lucide-react";
import type { HostMod } from "@/backend/host";
import { openExternal } from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { Button, Spinner } from "@/components/ui/Button";
import { Chip, Input, Row, Segmented, Slider, Switch } from "@/components/ui/kit";
import type { Build, World } from "@/data/types";
import { cn } from "@/lib/cn";
import { checkJvmArgs, splitArgs } from "@/lib/options/args";
import { LOADER_LABEL, plural } from "@/lib/format";
import { useApp } from "@/stores/app";
import { defaultSettings, findFreePort, hostMods, useHost, type HostSettings } from "@/stores/host";

const EULA_URL = "https://aka.ms/MinecraftEULA";

function openLink(url: string) {
  if (native) void openExternal(url).catch(() => window.open(url, "_blank", "noopener"));
  else window.open(url, "_blank", "noopener");
}

export function CheckBox({ checked, onChange, children, className }: { checked: boolean; onChange: (v: boolean) => void; children?: ReactNode; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} className={cn("flex min-w-0 items-center gap-2.5 text-left", className)}>
      <span
        className={cn(
          "grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors",
          checked ? "border-accent bg-accent text-accent-ink" : "border-line-2 bg-ink-2 text-transparent",
        )}
      >
        <Check className="size-3" strokeWidth={3} />
      </span>
      {children}
    </button>
  );
}

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block text-[12px] font-medium text-fg-2">{label}</span>
      {children}
    </label>
  );
}

export function HostSetup({
  build,
  world,
  busyWith,
  onStarted,
  onCancel,
}: {
  build: Build;
  world: World;
  /** Another world of this build is being hosted. */
  busyWith: string | null;
  onStarted: () => void;
  onCancel: () => void;
}) {
  const saved = useHost((s) => s.saved[build.id]);
  const start = useHost((s) => s.start);
  const [s, setS] = useState<HostSettings>(() => ({ ...defaultSettings(build, world), ...saved }));
  const set = (p: Partial<HostSettings>) => setS((x) => ({ ...x, ...p }));
  const [eula, setEula] = useState(false);
  const [mods, setMods] = useState<HostMod[] | null>(build.loader === "vanilla" ? [] : null);
  const [modError, setModError] = useState<string | null>(null);
  const [modQuery, setModQuery] = useState("");
  const [finding, setFinding] = useState(false);

  const content = useApp((st) => st.content);
  const previewMods = useMemo(
    () =>
      content
        .filter((c) => c.buildId === build.id && c.kind === "mod" && c.enabled)
        .map((c) => ({ fileName: c.fileName ?? `${c.name.toLowerCase().replace(/\s+/g, "-")}-${c.version}.jar`, name: c.name })),
    [content, build.id],
  );

  const modded = build.loader !== "vanilla";
  const quilt = build.loader === "quilt";
  useEffect(() => {
    if (!modded || quilt) return;
    let alive = true;
    hostMods(build, previewMods)
      .then((list) => {
        if (!alive) return;
        setMods(list);
        // First time for this build: keep client-only mods off the server.
        if (!saved) setS((x) => ({ ...x, exclude: list.filter((m) => m.clientOnly).map((m) => m.fileName) }));
      })
      .catch((e) => alive && setModError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [build, previewMods, modded, quilt, saved]);

  const excluded = new Set(s.exclude);
  const going = mods ? mods.filter((m) => !excluded.has(m.fileName)).length : 0;
  const shownMods = (mods ?? []).filter((m) => !modQuery || m.name.toLowerCase().includes(modQuery.toLowerCase()) || m.fileName.toLowerCase().includes(modQuery.toLowerCase()));
  const toggleMod = (file: string, on: boolean) => set({ exclude: on ? s.exclude.filter((f) => f !== file) : [...s.exclude, file] });

  const portOk = Number.isInteger(s.port) && s.port >= 1024 && s.port <= 65535;
  const blocked = quilt ? "Quilt servers aren't supported yet." : busyWith ? `This build is already hosting ${busyWith}. Stop it first.` : null;
  const jvmBad = checkJvmArgs(splitArgs(s.jvmArgs)).refused[0];
  const canStart = eula && portOk && !jvmBad && !blocked && (!modded || mods !== null);

  const go = () => {
    if (!canStart) return;
    void start(build, world, s);
    onStarted();
  };

  return (
    <div>
      <div className="max-h-[62vh] space-y-5 overflow-y-auto px-6 pb-5 pt-3">
        {blocked && (
          <div className="flex items-center gap-2 rounded-xl border border-warn/25 bg-warn/10 px-3 py-2 text-[12.5px] text-warn">
            <TriangleExclamationPoint className="size-3.5 shrink-0" />
            {blocked}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Field label="Port" className="col-span-2 md:col-span-1">
            <Input
              type="number"
              min={1024}
              max={65535}
              value={Number.isFinite(s.port) ? s.port : ""}
              onChange={(e) => set({ port: Number(e.target.value) })}
              wrapClassName={cn(!portOk && "border-bad/60")}
              className="tabular"
            />
          </Field>
          <div className="col-span-2 flex items-end md:col-span-1">
            <Button
              size="md"
              variant="ghost"
              loading={finding}
              icon={<Search className="size-3.5" />}
              onClick={async () => {
                setFinding(true);
                try {
                  set({ port: await findFreePort(portOk ? s.port : 25565) });
                } finally {
                  setFinding(false);
                }
              }}
            >
              Find free port
            </Button>
          </div>
          <Field label="Max players" className="col-span-2">
            <Input type="number" min={1} max={100} value={s.maxPlayers} onChange={(e) => set({ maxPlayers: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} className="tabular" />
          </Field>
          <Field label="Message of the day" className="col-span-2 md:col-span-4">
            <Input value={s.motd} maxLength={59} onChange={(e) => set({ motd: e.target.value })} placeholder="Shown in the server list" />
          </Field>
          <Field label="Game mode for new players" className="col-span-2">
            <Segmented
              size="sm"
              value={s.gamemode}
              onChange={(v) => set({ gamemode: v })}
              options={[
                { value: "survival", label: "Survival" },
                { value: "creative", label: "Creative" },
                { value: "adventure", label: "Adventure" },
              ]}
            />
          </Field>
          <Field label="Difficulty" className="col-span-2">
            <Segmented
              size="sm"
              value={s.difficulty}
              onChange={(v) => set({ difficulty: v })}
              options={[
                { value: "peaceful", label: "Peaceful" },
                { value: "easy", label: "Easy" },
                { value: "normal", label: "Normal" },
                { value: "hard", label: "Hard" },
              ]}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-line px-4 py-0.5">
          <Row className="py-3" title="Online mode" hint={s.onlineMode ? "Only players with a Minecraft account can join, checked with Mojang. Safest." : "Anyone can join with any name, including friends without an account. Anyone who can reach this port could also join as you, so keep it to your LAN or Tailscale and turn on the whitelist."}>
            <Switch checked={s.onlineMode} onChange={(v) => set({ onlineMode: v })} label="Online mode" />
          </Row>
          <Row className="py-3" title="PvP">
            <Switch checked={s.pvp} onChange={(v) => set({ pvp: v })} label="PvP" />
          </Row>
          <Row className="py-3" title="Whitelist" hint="Only players you add can join. Add them from the console once it's running.">
            <Switch checked={s.whiteList} onChange={(v) => set({ whiteList: v })} label="Whitelist" />
          </Row>
          <Row className="py-3" title="Make me an operator" hint="So you can use commands in game.">
            <Switch checked={s.opMe} onChange={(v) => set({ opMe: v })} label="Make me an operator" />
          </Row>
          <Row className="py-3" title="Run without a window (nogui)" hint={s.gui ? "Minecraft's own server window opens too. You can still control it from here." : "Lighter. Control it from the console here."}>
            <Switch checked={!s.gui} onChange={(v) => set({ gui: !v })} label="Run without a window (nogui)" />
          </Row>
          <Row className="py-3" title="Allow flight" hint="Stops the server kicking players who fly with mods, elytra or jetpacks.">
            <Switch checked={s.allowFlight} onChange={(v) => set({ allowFlight: v })} label="Allow flight" />
          </Row>
          <Row className="py-3" title="Command blocks">
            <Switch checked={s.commandBlocks} onChange={(v) => set({ commandBlocks: v })} label="Command blocks" />
          </Row>
          <Row className="py-3" title="View distance" hint="How far players see, in chunks. Lower it if the server lags.">
            <div className="w-[260px]">
              <div className="mb-1 text-right text-[13px] font-semibold tabular">{s.viewDistance} chunks</div>
              <Slider value={s.viewDistance} min={3} max={32} step={1} onChange={(v) => set({ viewDistance: v })} />
            </div>
          </Row>
          <Row className="py-3" title="Simulation distance" hint="How far mobs, crops and machines keep running (Minecraft 1.18+).">
            <div className="w-[260px]">
              <div className="mb-1 text-right text-[13px] font-semibold tabular">{s.simulationDistance} chunks</div>
              <Slider value={s.simulationDistance} min={3} max={32} step={1} onChange={(v) => set({ simulationDistance: v })} />
            </div>
          </Row>
          <Row className="py-3" title="Server launch arguments" hint={jvmBad ? `${jvmBad.arg} ${jvmBad.reason}` : "Extra JVM flags for this server. Leave empty if unsure."}>
            <Input wrapClassName={cn("w-[260px]", jvmBad && "border-bad/60")} value={s.jvmArgs} onChange={(e) => set({ jvmArgs: e.target.value })} placeholder="-XX:+UseG1GC" spellCheck={false} className="font-mono text-[12px]" />
          </Row>
          <Row className="py-3" title="Memory" hint={modded ? "Modded servers usually want 4 to 8 GB." : "2 to 4 GB is plenty for a few friends."}>
            <div className="w-[260px]">
              <div className="mb-1 text-right text-[13px] font-semibold tabular">{s.memoryMb / 1024} GB</div>
              <Slider value={s.memoryMb} min={1024} max={16384} step={512} onChange={(v) => set({ memoryMb: v })} marks={[1024, 4096, 8192, 16384]} format={(v) => `${v / 1024}G`} />
            </div>
          </Row>
        </div>

        {modded && !quilt && (
          <div>
            <div className="mb-2 flex items-end justify-between gap-4">
              <div>
                <div className="text-[13px] font-medium">Mods on the server</div>
                <div className="text-[12px] text-fg-3">
                  {mods ? `${going} of ${plural(mods.length, "mod")} go in. Client-only mods (shaders, minimaps, menus) stay off.` : `Reading ${LOADER_LABEL[build.loader]} mods…`}
                </div>
              </div>
              {mods && mods.length > 8 && (
                <Input wrapClassName="h-7.5 w-48" icon={<Search className="size-3.5" />} placeholder="Filter" value={modQuery} onChange={(e) => setModQuery(e.target.value)} />
              )}
            </div>
            <div className="max-h-[220px] overflow-y-auto rounded-xl border border-line p-1">
              {modError ? (
                <div className="px-3 py-3 text-[12.5px] text-bad">{modError}</div>
              ) : !mods ? (
                <div className="flex items-center gap-2 px-3 py-3 text-[12.5px] text-fg-3">
                  <Spinner className="size-3.5" /> Reading mods
                </div>
              ) : !mods.length ? (
                <div className="px-3 py-3 text-[12.5px] text-fg-3">This build has no mods turned on.</div>
              ) : (
                shownMods.map((m) => (
                  <div key={m.fileName} className="flex items-center gap-3 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.03]">
                    <CheckBox checked={!excluded.has(m.fileName)} onChange={(on) => toggleMod(m.fileName, on)} className="flex-1">
                      <span className="min-w-0">
                        <span className={cn("block truncate text-[12.5px]", excluded.has(m.fileName) ? "text-fg-3" : "text-fg")}>{m.name}</span>
                        <span className="block truncate font-mono text-[10.5px] text-fg-4">{m.fileName}</span>
                      </span>
                    </CheckBox>
                    {m.clientOnly && <Chip className="h-5 text-[10.5px]">{m.reason ?? "Client-only"}</Chip>}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-line px-6 py-4">
        <CheckBox checked={eula} onChange={setEula}>
          <span className="text-[12.5px] text-fg-2">
            I accept the{" "}
            <span
              role="link"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                openLink(EULA_URL);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  openLink(EULA_URL);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-0.5 text-fg underline decoration-line-2 underline-offset-2 hover:decoration-fg-3"
            >
              Minecraft EULA <ExternalLink className="size-3" />
            </span>
          </span>
        </CheckBox>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canStart} onClick={go} title={!eula ? "Accept the EULA first" : undefined}>
            Start server
          </Button>
        </div>
      </div>
    </div>
  );
}
