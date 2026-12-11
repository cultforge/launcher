import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Boxes, ChevronLeft, Clock3, Coffee, FileArchive, Hammer, Monitor, Search, Server as ServerIcon, Shield, Sparkles } from "lucide-react";
import { ChloeDock } from "@/components/chloe/ChloeDock";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Combobox, type Suggestion } from "@/components/ui/Combobox";
import { Chip, Input, Slider, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { Kbd } from "@/components/ui/Tooltip";
import type { Loader } from "@/data/types";
import { cn } from "@/lib/cn";
import { LOADER_LABEL } from "@/lib/format";
import { javaFor, useLoaderVersion, useMcVersions } from "@/lib/mcVersions";
import { useApp } from "@/stores/app";
import { useGuilds } from "@/stores/guilds";
import { go, startDeepLinks } from "@/stores/nav";
import { useServers } from "@/stores/servers";
import { startAccountManage } from "@/stores/accountManage";
import { startChloe } from "@/stores/chloe";
import { startGlobalChat } from "@/stores/globalChat";
import { startLauncherUpdates } from "@/stores/launcherUpdate";
import { startCfNews } from "@/stores/news";
import { startStanding } from "@/stores/standing";
import { toast, useUi } from "@/stores/ui";
import { native } from "@/backend/tauri";

/* ----------------------------------------------------------------- new build */

const LOADERS: { id: Loader; blurb: string }[] = [
  { id: "fabric", blurb: "Lightweight, fast updates" },
  { id: "neoforge", blurb: "Big modpacks, 1.20.2+" },
  { id: "forge", blurb: "Classic, huge catalog" },
  { id: "quilt", blurb: "Fabric-compatible" },
  { id: "vanilla", blurb: "No mods" },
];

function StartOption({ icon, title, body, onClick }: { icon: ReactNode; title: string; body: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-4 rounded-xl border border-line bg-ink-2/60 p-4 text-left transition-colors hover:border-accent/40 hover:bg-ink-2"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-2 bg-ink-3 text-fg-2 transition-colors group-hover:text-accent">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{title}</span>
        <span className="block text-[12.5px] text-fg-3">{body}</span>
      </span>
      <ArrowRight className="size-4 text-fg-4 transition-transform group-hover:translate-x-0.5 group-hover:text-fg-2" />
    </button>
  );
}

function NewBuildModal() {
  const open = useUi((s) => s.modal === "new-build");
  const close = useUi((s) => s.closeModal);
  const defaultMem = useUi((s) => s.prefs.defaultMemoryMB);
  const createBuild = useApp((s) => s.createBuild);
  const [step, setStep] = useState<"start" | "configure">("start");
  const mcList = useMcVersions();
  const [picked, setMc] = useState("");
  // Until you pick one, the newest release.
  const mc = picked || mcList.releases[0] || "";
  const [loader, setLoader] = useState<Loader>("fabric");
  const [name, setName] = useState("");
  const [snapshots, setSnapshots] = useState(false);
  const [q, setQ] = useState("");
  const [mem, setMem] = useState(defaultMem);
  const lv = useLoaderVersion(loader, mc);
  const java = mc ? javaFor(mc) : null;
  const versions = useMemo(() => (snapshots ? [...mcList.snapshots, ...mcList.releases] : mcList.releases).filter((v) => v.includes(q.trim())), [snapshots, q, mcList.releases, mcList.snapshots]);
  const lvText = loader === "vanilla" ? "—" : lv.status === "loading" ? "Checking…" : lv.status === "error" ? "Couldn't check" : (lv.pick ?? "None yet");
  // A loader with no release for this Minecraft version can't be installed.
  const blocked = !mc || (loader !== "vanilla" && lv.status === "ready" && !lv.pick);
  const autoName = `${LOADER_LABEL[loader]} ${mc}`;

  const reset = () => {
    setStep("start");
    setName("");
    setQ("");
  };
  const onClose = () => {
    close();
    window.setTimeout(reset, 200);
  };
  const create = () => {
    if (blocked) return;
    const id = createBuild({ name: name.trim() || autoName, mc, loader, loaderVersion: lv.pick ?? "", memoryMB: mem });
    onClose();
    go({ to: "build", id });
  };

  return (
    <Modal open={open} onClose={onClose} label="New build" className="max-w-[680px]">
      <AnimatePresence mode="wait" initial={false}>
        {step === "start" ? (
          <motion.div key="start" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
            <ModalHeader title="New build" sub="A build is one Minecraft setup: a version, a loader and everything you add to it." onClose={onClose} />
            <div className="grid gap-2 px-6 pb-6 pt-3">
              <StartOption icon={<Hammer className="size-5" />} title="Start from scratch" body="Pick a Minecraft version and a mod loader." onClick={() => setStep("configure")} />
              <StartOption
                icon={<Boxes className="size-5" />}
                title="Install a modpack"
                body="Browse modpacks in the Store. Each one becomes its own build."
                onClick={() => {
                  onClose();
                  go({ to: "store", kind: "modpack" });
                }}
              />
              <StartOption
                icon={<FileArchive className="size-5" />}
                title="Import"
                body="A .mrpack, a CultForge export, or an existing instance folder."
                onClick={() => {
                  if (native) {
                    // No importer in the desktop backend yet: don't create a stand-in build.
                    toast({ title: "Importing packs isn't available yet", body: "Install modpacks from the Store, or start from scratch.", tone: "warn" });
                    return;
                  }
                  const id = createBuild({ name: "Imported pack", mc: "1.21.1", loader: "fabric", loaderVersion: "0.16.10", memoryMB: mem, sizeMB: 600 });
                  onClose();
                  go({ to: "build", id });
                }}
              />
            </div>
          </motion.div>
        ) : (
          <motion.div key="configure" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.16 }}>
            <div className="flex items-center gap-2 px-4 pt-4">
              <Button size="sm" variant="ghost" icon={<ChevronLeft className="size-4" />} onClick={() => setStep("start")}>
                Back
              </Button>
            </div>
            <div className="grid grid-cols-[1fr_260px] gap-0">
              <div className="space-y-5 px-6 pb-6 pt-2">
                <div>
                  <div className="mb-2 text-[12px] font-medium text-fg-2">Mod loader</div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {LOADERS.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLoader(l.id)}
                        className={cn(
                          "rounded-xl border p-2.5 text-left transition-colors",
                          loader === l.id ? "border-accent/60 bg-accent/10" : "border-line bg-ink-2/60 hover:border-line-2",
                        )}
                      >
                        <span className="block text-[12.5px] font-semibold">{LOADER_LABEL[l.id]}</span>
                        <span className="mt-0.5 block text-[10.5px] leading-tight text-fg-3">{l.blurb}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[12px] font-medium text-fg-2">Minecraft version</span>
                    <label className="flex items-center gap-2 text-[11.5px] text-fg-3">
                      Snapshots <Switch checked={snapshots} onChange={setSnapshots} label="Show snapshots" />
                    </label>
                  </div>
                  <Input icon={<Search className="size-3.5" />} placeholder="Filter versions" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="mb-2 h-8" />
                  {mcList.status !== "ready" && (
                    <div className="mb-2 flex items-center gap-2 rounded-lg border border-line bg-ink-2/60 px-3 py-2 text-[12px] text-fg-3">
                      {mcList.status === "loading" ? "Loading versions from Mojang…" : `Couldn't load versions: ${mcList.error ?? "unknown error"}`}
                      {mcList.status === "error" && (
                        <Button size="xs" variant="ghost" className="ml-auto" onClick={mcList.retry}>
                          Retry
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="grid max-h-[148px] grid-cols-5 gap-1.5 overflow-y-auto pr-1">
                    {versions.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setMc(v)}
                        className={cn(
                          "h-8 rounded-lg border font-mono text-[12px] transition-colors",
                          mc === v ? "border-accent/60 bg-accent/10 text-fg" : "border-line bg-ink-2/60 text-fg-2 hover:border-line-2",
                        )}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between text-[12px]">
                    <span className="font-medium text-fg-2">Memory</span>
                    <span className="font-medium text-fg tabular">{mem / 1024} GB</span>
                  </div>
                  <Slider value={mem} min={2048} max={16384} step={512} band={[4096, 8192]} onChange={setMem} marks={[2048, 8192, 16384]} format={(v) => `${v / 1024} GB`} />
                </div>
              </div>
              <div className="flex flex-col border-l border-line bg-ink-2/40 p-5">
                <Cover hues={[(mc.length * 47 + loader.length * 31) % 360, (loader.length * 71) % 360]} seed={`${mc}-${loader}`} className="h-28 rounded-xl" />
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={autoName}
                  onKeyDown={(e) => e.key === "Enter" && create()}
                  className="mt-4 w-full bg-transparent text-[17px] font-semibold tracking-tight outline-none placeholder:text-fg-2"
                  aria-label="Build name"
                />
                <div className="mt-3 space-y-2 text-[12px]">
                  <div className="flex justify-between">
                    <span className="text-fg-3">Minecraft</span>
                    <span className="font-mono">{mc}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-3">{LOADER_LABEL[loader]}</span>
                    <span className="font-mono" title={lv.error}>{lvText}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1.5 text-fg-3">
                      <Coffee className="size-3" /> Java
                    </span>
                    <span>{java ? `${java} · managed` : "—"}</span>
                  </div>
                </div>
                <div className="flex-1" />
                {blocked && mc && <div className="mt-3 text-[11.5px] text-warn">{LOADER_LABEL[loader]} has no release for Minecraft {mc} yet.</div>}
                <Button variant="primary" size="lg" className="mt-5 w-full" disabled={blocked} onClick={create} iconRight={<Kbd className="border-black/20 bg-black/10 text-accent-ink/70">↵</Kbd>}>
                  Create build
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}

/* ---------------------------------------------------------------- join guild */

function JoinGuildModal() {
  const open = useUi((s) => s.modal === "join-guild");
  const close = useUi((s) => s.closeModal);
  const join = useGuilds((s) => s.joinWithCode);
  const [code, setCode] = useState("");
  // Desktop takes codes as pasted (they may be case-sensitive); the preview uses the sample format.
  const clean = native ? code.trim() : code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  const formatted = native ? clean : clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
  const ready = native ? clean.length >= 4 : clean.length === 8;
  const onClose = () => {
    close();
    setCode("");
  };
  return (
    <Modal open={open} onClose={onClose} label="Join a guild" className="max-w-[460px]">
      <ModalHeader title="Join a guild" sub="Paste an invite code or link from a guild officer." onClose={onClose} />
      <div className="space-y-4 px-6 pb-6 pt-3">
        <input
          autoFocus
          value={formatted}
          onChange={(e) => setCode(e.target.value.replace(/^.*invite\.cultforge\.com\//i, ""))}
          placeholder={native ? "Invite code or link" : "XXXX-XXXX"}
          className={cn("h-14 w-full rounded-xl border border-line bg-ink-2 text-center font-mono outline-none placeholder:text-fg-4 focus:border-accent/60", native ? "text-[16px] tracking-normal" : "text-[24px] tracking-[0.3em]")}
          aria-label="Invite code"
        />
        <AnimatePresence>
          {ready && !native && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/60 p-3">
                <Cover hues={[45, 300]} seed="lumen" className="size-12 rounded-xl" markClassName="h-[95%] right-[-6%]" fade={false} />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold">Lumen Collective</div>
                  <div className="text-[12px] text-fg-3">64 members · 11 online · Level 9</div>
                </div>
                <Chip tone="ok">Valid</Chip>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          disabled={!ready}
          icon={<Shield className="size-4" />}
          onClick={() => {
            if (join(formatted)) {
              onClose();
              go({ to: "guilds" });
            }
          }}
        >
          Join guild
        </Button>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- add server */

const RECENT_KEY = "cf-gen3-recent-addresses";
const recentAddresses = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const rememberAddress = (a: string) => localStorage.setItem(RECENT_KEY, JSON.stringify([a, ...recentAddresses().filter((x) => x !== a)].slice(0, 8)));

/** host, host:port, [v6]:port. Returns an error message or null. */
function addressProblem(raw: string): string | null {
  const a = raw.trim();
  if (!a) return null;
  if (/\s/.test(a)) return "Addresses can't contain spaces.";
  const m = a.match(/^(\[[0-9a-f:]+]|[^:]+)(?::(\d+))?$/i);
  if (!m) return "Use host or host:port, e.g. play.example.net:25565";
  if (m[2] && (Number(m[2]) < 1 || Number(m[2]) > 65535)) return "Ports go from 1 to 65535.";
  if (!/^[a-z0-9.\-[\]:]+$/i.test(m[1])) return "That host name has characters servers can't use.";
  return null;
}

function AddServerModal() {
  const open = useUi((s) => s.modal === "add-server");
  const close = useUi((s) => s.closeModal);
  const add = useServers((s) => s.add);
  const known = useServers((s) => s.servers);
  const builds = useApp((s) => s.builds);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [buildId, setBuildId] = useState<string>("");
  const [buildQ, setBuildQ] = useState("");
  const onClose = () => {
    close();
    setName("");
    setAddress("");
    setBuildId("");
    setBuildQ("");
  };
  const problem = addressProblem(address);
  const ok = address.trim().length > 3 && !problem;
  const suggestions: Suggestion[] = useMemo(() => {
    const seen = new Set<string>();
    const out: Suggestion[] = [];
    for (const a of recentAddresses()) if (!seen.has(a)) seen.add(a) && out.push({ value: a, group: "Recent", icon: <Clock3 /> });
    for (const s of known) if (!seen.has(s.address)) seen.add(s.address) && out.push({ value: s.address, label: s.address, hint: s.name, group: "Your servers", icon: <ServerIcon /> });
    for (const a of ["localhost:25565", "127.0.0.1:25565"]) if (!seen.has(a)) seen.add(a) && out.push({ value: a, hint: "This PC", group: "Local", icon: <Monitor /> });
    return out;
  }, [known]);
  const picked = builds.find((b) => b.id === buildId);
  const shownBuilds = builds.filter((b) => !buildQ || b.name.toLowerCase().includes(buildQ.toLowerCase()));

  return (
    <Modal open={open} onClose={onClose} label="Add a server" className="max-w-[500px]">
      <ModalHeader title="Add a server" sub="Saved servers show up in Servers and in each build's Multiplayer list." onClose={onClose} />
      <form
        className="space-y-5 px-6 pb-6 pt-3"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          rememberAddress(address.trim());
          add({ name: name.trim() || address.trim(), address: address.trim(), buildId: buildId || undefined });
          onClose();
          go({ to: "servers" });
        }}
      >
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Address</span>
          <Combobox
            autoFocus
            ariaLabel="Server address"
            placeholder="play.example.net or 192.168.1.20:25565"
            value={address}
            onChange={setAddress}
            suggestions={suggestions}
            inputClassName="font-mono"
            className={cn(problem && "border-bad/50 focus-within:border-bad/60")}
          />
          <div className={cn("mt-1.5 min-h-[16px] text-[11.5px]", problem ? "text-bad" : "text-fg-4")}>{problem ?? "Port 25565 is used when you leave it out."}</div>
        </div>
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Name</span>
          <Input placeholder="Optional" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="text-[12px] font-medium text-fg-2">Play it with</span>
            <span className="truncate text-[11.5px] text-fg-3">{picked ? picked.name : "Any build"}</span>
          </div>
          {builds.length > 6 && <Input icon={<Search className="size-3.5" />} placeholder="Find a build" value={buildQ} onChange={(e) => setBuildQ(e.target.value)} wrapClassName="mb-2 h-8" />}
          <div className="grid max-h-[176px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
            {shownBuilds.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBuildId(b.id === buildId ? "" : b.id)}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-lg border p-1.5 text-left text-[12px] transition-colors",
                  buildId === b.id ? "border-accent/60 bg-accent/10 text-fg" : "border-line bg-ink-2/60 text-fg-2 hover:border-line-2",
                )}
              >
                <Cover hues={b.hues} seed={b.id} className="size-7 shrink-0 rounded-md" mark={false} fade={false} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.name}</span>
                  <span className="block truncate text-[10.5px] text-fg-3">
                    {LOADER_LABEL[b.loader]} {b.mc}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!ok}>
          Add server
        </Button>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ shortcuts */

export const SHORTCUTS: [string, string][] = [
  ["Ctrl K", "Search and run anything"],
  ["Ctrl 1 … 6", "Home, Play, Store, Guilds, Servers, Friends"],
  ["Ctrl ,", "Settings"],
  ["Ctrl ↵", "Play the selected build"],
  ["Ctrl N", "New build"],
  ["Ctrl J", "Activity"],
  ["Ctrl M", "Messages"],
  ["Alt ←", "Back"],
  ["/", "Focus search on the current page"],
  ["?", "This list"],
  ["Esc", "Close panels and dialogs"],
];

function ShortcutsModal() {
  const open = useUi((s) => s.modal === "shortcuts");
  const close = useUi((s) => s.closeModal);
  const me = useApp((s) => s.builds.length);
  return (
    <Modal open={open} onClose={close} label="Keyboard shortcuts" className="max-w-[460px]">
      <ModalHeader title="Keyboard shortcuts" sub="Everything in CultForge works from the keyboard." onClose={close} />
      <div className="px-6 pb-6 pt-2">
        {SHORTCUTS.map(([k, d]) => (
          <div key={k} className="flex items-center justify-between border-b border-line py-2.5 text-[13px] last:border-0">
            <span className="text-fg-2">{d}</span>
            <span className="flex gap-1">
              {k.split(" ").map((p, i) => (
                <Kbd key={p + i}>{p}</Kbd>
              ))}
            </span>
          </div>
        ))}
        <div className="mt-4 flex items-center gap-2 text-[11.5px] text-fg-4">
          <Sparkles className="size-3.5" /> {me} builds ready. Try Ctrl K, then type a build name.
        </div>
      </div>
    </Modal>
  );
}

/**
 * Starts the RX01 server wiring (standing, news, Chloe, global chat, account
 * links, update check). Child effects run before App's, so these register
 * their session handlers before the account check starts.
 */
function ServerWiring() {
  useEffect(() => {
    startStanding();
    startCfNews();
    startChloe();
    startGlobalChat();
    startAccountManage();
    startLauncherUpdates();
    void startDeepLinks();
  }, []);
  return null;
}

export function GlobalModals() {
  return (
    <>
      <ServerWiring />
      <ChloeDock />
      <NewBuildModal />
      <JoinGuildModal />
      <AddServerModal />
      <ShortcutsModal />
    </>
  );
}
