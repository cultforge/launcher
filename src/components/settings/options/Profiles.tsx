/**
 * Game defaults, play profiles (offline / online), per-server overrides,
 * key bind profiles and performance presets.
 */
import { useState } from "react";
import { ClipboardPaste, Copy, Gauge, Keyboard, Plus, Server, Trash2, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, Chip, Row, Segmented, Slider, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { Select, TextField } from "@/components/build/settings/controls";
import { instanceFiles } from "@/backend/instanceFiles";
import { native } from "@/backend/tauri";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { PRESETS, presetDiff, type PresetId } from "@/lib/options/gameOptions";
import { keyBinds, mergeOptions } from "@/lib/options/optionsTxt";
import { cleanKeyProfile } from "@/lib/options/prefsSchema";
import { DEFAULT_GAME, DEFAULT_SERVER, serverKey, type KeyProfile, type PackPolicy, type PlayProfile, type ServerOverride } from "@/lib/options/profiles";
import { useApp } from "@/stores/app";
import { useServers } from "@/stores/servers";
import { toast, useUi } from "@/stores/ui";
import { GameValuesEditor } from "./GameValuesEditor";

const capLabel = (n: number) => (n ? `${n} chunks` : "No cap");
const PACKS: { value: PackPolicy; label: string }[] = [
  { value: "accept", label: "Accept" },
  { value: "ask", label: "Ask" },
  { value: "decline", label: "Decline" },
];

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
          {hint && <p className="mt-1 max-w-[680px] text-[13px] text-fg-3">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function useKeyProfileOptions() {
  const list = useUi((s) => s.prefs.game.keyProfiles);
  return [{ value: "", label: "Keep the build's binds" }, ...list.map((k) => ({ value: k.id, label: k.name }))];
}

/* ------------------------------------------------------------ defaults */

export function GameDefaultsEditor() {
  const defaults = useUi((s) => s.prefs.game.defaults);
  const setGame = useUi((s) => s.setGame);
  return (
    <Section
      title="Game options for every build"
      hint="Written into each build's options.txt before the game starts. Only the options listed here; everything else stays as the game saved it. Profiles and a build's own overrides can change them."
      action={
        <Button size="sm" variant="ghost" disabled={!Object.keys(defaults).length} onClick={() => setGame((g) => ({ ...g, defaults: {} }))}>
          Reset to defaults
        </Button>
      }
    >
      <Card className="px-5 py-1">
        <GameValuesEditor values={defaults} onChange={(v) => setGame((g) => ({ ...g, defaults: v }))} />
      </Card>
    </Section>
  );
}

/* -------------------------------------------------------------- presets */

export function Presets() {
  const [open, setOpen] = useState<PresetId | null>(null);
  const defaults = useUi((s) => s.prefs.game.defaults);
  const mem = useUi((s) => s.prefs.defaultMemoryMB);
  const jvm = useUi((s) => s.prefs.defaultJvmArgs);
  const preset = PRESETS.find((p) => p.id === open);
  const diff = preset ? presetDiff(defaults, preset.values) : [];
  const apply = () => {
    if (!preset) return;
    const ui = useUi.getState();
    ui.setGame((g) => ({ ...g, defaults: { ...g.defaults, ...preset.values } }));
    ui.setPref("defaultMemoryMB", preset.memoryMB);
    ui.setPref("defaultJvmArgs", preset.jvm);
    toast({ title: `${preset.label} preset applied`, body: "Game options for every build, and memory and JVM arguments for new builds.", tone: "ok" });
    setOpen(null);
  };
  return (
    <Section title="Performance presets" hint="Set many options at once. You see every change before it's applied.">
      <div className="grid grid-cols-3 gap-3">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" onClick={() => setOpen(p.id)} className="rounded-2xl border border-line bg-ink-1 p-4 text-left transition-colors hover:border-line-2">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <Gauge className="size-4 text-accent" />
              {p.label}
            </div>
            <div className="mt-1 text-[12px] leading-relaxed text-fg-3">{p.hint}</div>
            <div className="mt-3 text-[11.5px] text-fg-4">
              {Object.keys(p.values).length} game options · {p.memoryMB / 1024} GB
            </div>
          </button>
        ))}
      </div>
      <Modal open={!!preset} onClose={() => setOpen(null)} label="Preset preview" className="w-[min(620px,calc(100vw-48px))]">
        {preset && (
          <>
            <ModalHeader title={`${preset.label} preset`} sub="What changes in your game options for every build:" onClose={() => setOpen(null)} />
            <div className="max-h-[56vh] overflow-y-auto px-6">
              {diff.length === 0 && <p className="py-3 text-[13px] text-fg-3">Your game options already match.</p>}
              {diff.map((d) => (
                <div key={d.key} className="flex items-center justify-between border-b border-line py-2 text-[12.5px]">
                  <span>{d.label}</span>
                  <span className="tabular text-fg-3">
                    {d.from} <span className="text-fg-4">→</span> <span className="font-medium text-fg">{d.to}</span>
                  </span>
                </div>
              ))}
              <div className="mt-3 text-[12px] text-fg-3">For new builds:</div>
              {[
                ["Memory", `${mem / 1024} GB`, `${preset.memoryMB / 1024} GB`],
                ["JVM arguments", jvm === preset.jvm ? "same" : "your current", jvm === preset.jvm ? "same" : preset.jvm],
              ].map(([l, a, b]) => (
                <div key={l} className="flex items-center justify-between gap-6 border-b border-line py-2 text-[12.5px]">
                  <span>{l}</span>
                  <span className="truncate text-right tabular text-fg-3">
                    {a} <span className="text-fg-4">→</span> <span className="font-mono text-[11px] text-fg">{b}</span>
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 px-6 py-4">
              <Button variant="ghost" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={apply}>
                Apply {preset.label}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </Section>
  );
}

/* ------------------------------------------------------------- profiles */

function ProfileCard({ id }: { id: "offline" | "online" }) {
  const p = useUi((s) => s.prefs.game[id]);
  const setGame = useUi((s) => s.setGame);
  const keyOpts = useKeyProfileOptions();
  const servers = useServers((s) => s.servers);
  const put = (patch: Partial<PlayProfile>) => setGame((g) => ({ ...g, [id]: { ...g[id], ...patch } }));
  const offline = id === "offline";
  return (
    <Card className={cn("px-5 py-1", !p.enabled && "opacity-80")}>
      <div className="flex items-center justify-between gap-4 border-b border-line py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-white/[0.05]">{offline ? <WifiOff className="size-4" /> : <Wifi className="size-4" />}</span>
          <div>
            <div className="text-[14px] font-semibold">{offline ? "Offline and singleplayer" : "Online: servers"}</div>
            <div className="text-[12px] text-fg-3">{offline ? "Play without signing in, or play a world on your own." : "Joining a guild server or any other server, from CultForge."}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="xs" variant="ghost" onClick={() => put({ ...DEFAULT_GAME[id] })}>
            Reset
          </Button>
          <Switch checked={p.enabled} onChange={(v) => put({ enabled: v })} label={`${offline ? "Offline" : "Online"} profile`} />
        </div>
      </div>
      {p.enabled && (
        <>
          <div className="border-b border-line py-2">
            <div className="pt-2 text-[12px] font-medium text-fg-2">Game options</div>
            <GameValuesEditor values={p.values} onChange={(v) => put({ values: v })} />
          </div>
          <Row title="Render distance cap" hint="Never more than this, whatever else is set.">
            <span className="w-20 text-right text-[12px] text-fg-2 tabular">{capLabel(p.renderCap)}</span>
            <div className="w-[200px]">
              <Slider value={p.renderCap} min={0} max={32} step={1} format={capLabel} onChange={(v) => put({ renderCap: v })} />
            </div>
          </Row>
          <Row title="Key binds" hint="A key bind profile to apply when this profile is used.">
            <Select value={p.keyProfile} options={keyOpts} onChange={(v) => put({ keyProfile: v })} ariaLabel="Key bind profile" />
          </Row>
          {offline ? (
            <>
              <Row title="Back up worlds before playing" hint="A worlds-only backup each time you start offline or singleplayer.">
                <Switch checked={p.backupBeforePlay} onChange={(v) => put({ backupBeforePlay: v })} label="Back up worlds before playing" />
              </Row>
              <Row title="Open my last world" hint="Skips the menus and loads the world you played last. Minecraft 1.20 and newer.">
                <Switch checked={p.openLastWorld} onChange={(v) => put({ openLastWorld: v })} label="Open my last world" />
              </Row>
            </>
          ) : (
            <>
              <Row title="Lite mode" hint="For busy servers: minimal particles, no clouds or shadows, nearer entities, render distance at most 8.">
                <Switch checked={p.lite} onChange={(v) => put({ lite: v })} label="Lite mode" />
              </Row>
              <Row title="Server resource packs" hint="What the game does when a server offers its pack.">
                <Segmented size="sm" value={p.resourcePacks} onChange={(v) => put({ resourcePacks: v })} options={PACKS} />
              </Row>
              <Row title="Guild recommended options" hint="Guild builds can ship the options their server is tuned for. They apply after this profile and before a server's override and the build's own. Builds without them are left alone.">
                <Switch checked={p.syncGuild} onChange={(v) => put({ syncGuild: v })} label="Guild recommended options" />
              </Row>
              <Row title="Connect on Play" hint="Pressing Play joins this server straight away (Quick Play on 1.20+, --server before).">
                <Select
                  value={p.autoConnect}
                  ariaLabel="Server to join on Play"
                  options={[{ value: "", label: "Off" }, ...servers.map((s) => ({ value: s.address, label: `${s.name} · ${s.address}` }))]}
                  onChange={(v) => put({ autoConnect: v })}
                />
              </Row>
            </>
          )}
        </>
      )}
    </Card>
  );
}

function ServerOverrides() {
  const map = useUi((s) => s.prefs.game.servers);
  const setGame = useUi((s) => s.setGame);
  const servers = useServers((s) => s.servers);
  const [addr, setAddr] = useState("");
  const keys = Object.keys(map);
  const name = (k: string) => servers.find((s) => serverKey(s.address) === k)?.name ?? k;
  const put = (k: string, patch: Partial<ServerOverride> | null) =>
    setGame((g) => {
      const next = { ...g.servers };
      if (patch === null) delete next[k];
      else next[k] = { ...(next[k] ?? DEFAULT_SERVER), ...patch };
      return { ...g, servers: next };
    });
  const free = servers.filter((s) => !map[serverKey(s.address)]);
  return (
    <Section title="Per-server overrides" hint="Win over the online profile for one server.">
      <Card className="px-5 py-1">
        {keys.length === 0 && <div className="py-4 text-[12.5px] text-fg-3">No server has its own settings yet.</div>}
        {keys.map((k) => {
          const o = map[k];
          return (
            <div key={k} className="border-b border-line py-3 last:border-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13px] font-medium">
                  <Server className="size-3.5 text-fg-3" /> {name(k)}
                  <span className="font-mono text-[11px] text-fg-4">{k}</span>
                </div>
                <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} onClick={() => put(k, null)}>
                  Remove
                </Button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] text-fg-3">
                <label className="flex items-center justify-between gap-3">
                  Render cap
                  <span className="flex items-center gap-2">
                    <span className="w-16 text-right tabular">{capLabel(o.renderCap)}</span>
                    <span className="w-[140px]">
                      <Slider value={o.renderCap} min={0} max={32} step={1} format={capLabel} onChange={(v) => put(k, { renderCap: v })} />
                    </span>
                  </span>
                </label>
                <label className="flex items-center justify-between gap-3">
                  Resource packs
                  <Select value={o.resourcePacks} ariaLabel="Resource packs" options={[{ value: "default", label: "Like the profile" }, ...PACKS]} onChange={(v) => put(k, { resourcePacks: v as ServerOverride["resourcePacks"] })} />
                </label>
                <label className="flex items-center justify-between gap-3">
                  Chat
                  <Select
                    value={o.chat}
                    ariaLabel="Chat"
                    options={[
                      { value: "default", label: "Like the profile" },
                      { value: "0", label: "Shown" },
                      { value: "1", label: "Commands only" },
                      { value: "2", label: "Hidden" },
                    ]}
                    onChange={(v) => put(k, { chat: v as ServerOverride["chat"] })}
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  Lite mode
                  <Select
                    value={o.lite}
                    ariaLabel="Lite mode"
                    options={[
                      { value: "default", label: "Like the profile" },
                      { value: "on", label: "On" },
                      { value: "off", label: "Off" },
                    ]}
                    onChange={(v) => put(k, { lite: v as ServerOverride["lite"] })}
                  />
                </label>
              </div>
            </div>
          );
        })}
        <div className="flex items-center gap-2 py-3">
          <Plus className="size-3.5 text-fg-3" />
          {free.length > 0 && (
            <Select value="" ariaLabel="Add a server" options={[{ value: "", label: "Add one of your servers…" }, ...free.map((s) => ({ value: serverKey(s.address), label: s.name }))]} onChange={(k) => k && put(k, {})} />
          )}
          <TextField value={addr} placeholder="or type an address" className="w-[220px]" ariaLabel="Server address" validate={(v) => /^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/.test(v.trim())} onCommit={(v) => { put(serverKey(v), {}); setAddr(""); }} />
        </div>
      </Card>
    </Section>
  );
}

export function PlayProfiles() {
  return (
    <>
      <Section
        title="Play profiles"
        hint="CultForge picks a profile from how the game starts: Offline (not signed in or no connection) and Singleplayer use the offline profile; a guild server or any other server uses the online one. The Build page shows which applies before you press Play. Order: defaults, then the profile, lite mode, the guild's recommended options, the server's override, then the build's own overrides."
      >
        <div className="space-y-4">
          <ProfileCard id="offline" />
          <ProfileCard id="online" />
        </div>
      </Section>
      <ServerOverrides />
      <KeyProfiles />
    </>
  );
}

/* ---------------------------------------------------------- key profiles */

function KeyProfiles() {
  const list = useUi((s) => s.prefs.game.keyProfiles);
  const setGame = useUi((s) => s.setGame);
  const builds = useApp((s) => s.builds);
  const [from, setFrom] = useState("");
  const [name, setName] = useState("");
  const [paste, setPaste] = useState("");
  const save = (k: KeyProfile) => setGame((g) => ({ ...g, keyProfiles: [...g.keyProfiles.filter((x) => x.id !== k.id), k] }));

  const saveFromBuild = async () => {
    const b = builds.find((x) => x.id === from);
    if (!b) return;
    try {
      const r = await instanceFiles.read(b.id, "options.txt");
      const binds = keyBinds(r.text);
      if (!Object.keys(binds).length) throw new Error("This build has no key binds yet. Play it once first.");
      const n = name.trim() || `${b.name} keys`;
      const k = cleanKeyProfile({ id: `kp-${Date.now().toString(36)}`, name: n, binds });
      if (!k) throw new Error("Couldn't read those key binds.");
      save(k);
      setName("");
      toast({ title: `Saved “${k.name}”`, body: `${Object.keys(k.binds).length} key binds`, tone: "ok" });
    } catch (e) {
      toast({ title: "Couldn't save key binds", body: e instanceof Error ? e.message : String(e), tone: "bad" });
    }
  };

  const applyTo = async (k: KeyProfile, buildId: string) => {
    const b = builds.find((x) => x.id === buildId);
    if (!b) return;
    try {
      const r = await instanceFiles.read(b.id, "options.txt");
      const m = mergeOptions(r.exists ? r.text : null, k.binds, b.mc);
      if (m.skipped.length) throw new Error(m.skipped[0].reason);
      await instanceFiles.write(b.id, "options.txt", m.text);
      toast({ title: `“${k.name}” applied to ${b.name}`, body: `${m.changed.length} key binds changed`, tone: "ok" });
    } catch (e) {
      toast({ title: "Couldn't apply key binds", body: e instanceof Error ? e.message : String(e), tone: "bad" });
    }
  };

  const importText = () => {
    try {
      const k = cleanKeyProfile({ ...JSON.parse(paste), id: `kp-${Date.now().toString(36)}` });
      if (!k) throw new Error("That isn't a key bind profile.");
      save(k);
      setPaste("");
      toast({ title: `Imported “${k.name}”`, tone: "ok" });
    } catch (e) {
      toast({ title: "Couldn't import", body: e instanceof Error ? e.message : String(e), tone: "bad" });
    }
  };

  return (
    <Section title="Key bind profiles" hint="Save a build's key binds under a name, apply them to other builds or a play profile, and share them as text.">
      <Card className="px-5 py-1">
        {list.length === 0 && <div className="py-4 text-[12.5px] text-fg-3">No key bind profiles yet.</div>}
        {list.map((k) => (
          <div key={k.id} className="flex items-center justify-between gap-4 border-b border-line py-3">
            <div className="flex min-w-0 items-center gap-2 text-[13px]">
              <Keyboard className="size-4 text-fg-3" />
              <TextField value={k.name} ariaLabel="Profile name" className="w-[200px]" validate={(v) => !!v.trim()} onCommit={(v) => save({ ...k, name: v.trim().slice(0, 48) })} />
              <Chip className="h-5">{Object.keys(k.binds).length} binds</Chip>
            </div>
            <div className="flex items-center gap-1.5">
              {native && builds.length > 0 && (
                <Select value="" ariaLabel="Apply to a build" options={[{ value: "", label: "Apply to a build…" }, ...builds.map((b) => ({ value: b.id, label: b.name }))]} onChange={(id) => id && void applyTo(k, id)} />
              )}
              <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => copy(JSON.stringify({ kind: "cultforge.keybinds", name: k.name, binds: k.binds }), "Key binds copied: paste them in another CultForge")}>
                Share
              </Button>
              <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} onClick={() => setGame((g) => ({ ...g, keyProfiles: g.keyProfiles.filter((x) => x.id !== k.id) }))}>
                Delete
              </Button>
            </div>
          </div>
        ))}
        {native && (
          <Row title="Save from a build" hint="Takes every key bind in the build's options.txt.">
            <Select value={from} ariaLabel="Build" options={[{ value: "", label: "Pick a build…" }, ...builds.map((b) => ({ value: b.id, label: b.name }))]} onChange={setFrom} />
            <TextField value={name} placeholder="Name" ariaLabel="Profile name" className="w-[140px]" onCommit={setName} />
            <Button size="sm" variant="secondary" disabled={!from} onClick={() => void saveFromBuild()}>
              Save
            </Button>
          </Row>
        )}
        <Row title="Import shared binds" hint="Paste what someone copied with Share.">
          <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"kind":"cultforge.keybinds",…}' aria-label="Shared key binds" className="h-8 w-[260px] rounded-lg border border-line bg-ink-2 px-2.5 font-mono text-[11.5px] outline-none focus:border-line-2" />
          <Button size="sm" variant="secondary" icon={<ClipboardPaste className="size-3.5" />} disabled={!paste.trim()} onClick={importText}>
            Import
          </Button>
        </Row>
      </Card>
    </Section>
  );
}
