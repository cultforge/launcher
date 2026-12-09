import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Box, CloudUpload, Coffee, FolderOpen, Gamepad2, HardDrive, Info, Keyboard, Layers, LogOut, Palette, Sparkles, Trash, User } from "lucide-react";
import { DiscordWidget } from "@/components/discord/DiscordWidget";
import { CloudBackup } from "@/components/settings/CloudBackup";
import { RankBadge, RankLadder } from "@/components/ui/Rank";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { dataDirLabel, platformName } from "@/lib/platform";
import { useAchievements, useMyRank } from "@/stores/achievements";
import { AchievementsPanel } from "@/components/achievements/Achievements";
import { SHORTCUTS } from "@/components/shell/GlobalModals";
import { Cover, Logo } from "@/components/ui/Art";
import { Button, HoldButton } from "@/components/ui/Button";
import { Avatar, Card, Chip, Row, Segmented, Slider, Switch } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import { native } from "@/backend/tauri";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { useApp } from "@/stores/app";
import { useJobs } from "@/stores/jobs";
import { installJava } from "@/stores/native";
import { useNav, type Route, type SettingsSection } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { ACCENTS, toast, useUi } from "@/stores/ui";
import { useAccount } from "@/stores/account";

type SettingsRoute = Extract<Route, { to: "settings" }>;

const SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: "appearance", label: "Appearance", icon: <Palette className="size-4" /> },
  { id: "game", label: "Game defaults", icon: <Gamepad2 className="size-4" /> },
  { id: "java", label: "Java", icon: <Coffee className="size-4" /> },
  { id: "storage", label: "Storage", icon: <HardDrive className="size-4" /> },
  { id: "notifications", label: "Notifications", icon: <Bell className="size-4" /> },
  { id: "account", label: "Account", icon: <User className="size-4" /> },
  { id: "backup", label: "Backup", icon: <CloudUpload className="size-4" /> },
  { id: "shortcuts", label: "Shortcuts", icon: <Keyboard className="size-4" /> },
  { id: "about", label: "About", icon: <Info className="size-4" /> },
];

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-[13px] text-fg-3">{hint}</p>}
      <Card className="mt-4 px-5 py-1">{children}</Card>
    </section>
  );
}

function Appearance() {
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  return (
    <>
      <Section title="Appearance" hint="CultForge is built for dark rooms and OLED screens.">
        <div className="border-b border-line py-5">
          <div className="text-[13px] font-medium">Accent</div>
          <div className="mt-0.5 text-[12px] text-fg-3">Used for Play, progress and anything you can act on.</div>
          <div className="mt-4 flex gap-3">
            {ACCENTS.map((a) => {
              const on = prefs.accent === a.id;
              return (
                <button key={a.id} type="button" onClick={() => set("accent", a.id)} className="group flex flex-col items-center gap-2">
                  <span
                    className={cn("relative grid size-12 place-items-center rounded-2xl transition-transform group-hover:scale-105", on && "ring-2 ring-offset-4 ring-offset-ink-1")}
                    style={{ background: `radial-gradient(120% 120% at 30% 20%, ${a.hex}, color-mix(in oklab, ${a.hex} 40%, black))`, ...(on ? { ["--tw-ring-color" as string]: a.hex } : {}) }}
                  >
                    {on && <motion.span layoutId="accent-dot" className="size-2 rounded-full bg-black/70" />}
                  </span>
                  <span className={cn("text-[11.5px]", on ? "font-semibold text-fg" : "text-fg-3")}>{a.name}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="border-b border-line py-5">
          <div className="text-[13px] font-medium">Surfaces</div>
          <div className="mt-0.5 text-[12px] text-fg-3">Pure black turns pixels fully off on OLED displays.</div>
          <div className="mt-4 grid max-w-[520px] grid-cols-2 gap-3">
            {(
              [
                ["oled", "Pure black", "#000000", "#0c0c0f"],
                ["dim", "Dim", "#0b0b0e", "#17171c"],
              ] as const
            ).map(([id, label, bg, card]) => (
              <button
                key={id}
                type="button"
                onClick={() => set("surface", id)}
                className={cn("overflow-hidden rounded-xl border text-left transition-colors", prefs.surface === id ? "border-accent" : "border-line-2 hover:border-fg-4")}
              >
                <div className="h-20 p-3" style={{ background: bg }}>
                  <div className="h-3 w-16 rounded" style={{ background: card }} />
                  <div className="mt-2 h-8 rounded-lg" style={{ background: card }} />
                </div>
                <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12.5px]">
                  {label}
                  {prefs.surface === id && <Chip tone="accent" className="h-5">On</Chip>}
                </div>
              </button>
            ))}
          </div>
        </div>
        <Row title="Motion" hint="Reduced keeps fades and drops slides, springs and parallax.">
          <Segmented
            size="sm"
            value={prefs.motion}
            onChange={(v) => set("motion", v)}
            options={[
              { value: "full", label: "Full" },
              { value: "reduced", label: "Reduced" },
            ]}
          />
        </Row>
        <Row title="Lobby music" hint="Plays quietly in the launcher, stops when the game starts.">
          <Switch checked={prefs.music} onChange={(v) => set("music", v)} />
        </Row>
        <Row title="Splash screen" hint="The CultForge intro while the launcher starts its services.">
          <Switch checked={prefs.splash} onChange={(v) => set("splash", v)} />
        </Row>
        <Row title="Status tray" hint="The small always-on bar at the bottom right: connection, downloads, friends, Discord, memory.">
          <Switch checked={prefs.tray} onChange={(v) => set("tray", v)} />
        </Row>
      </Section>
    </>
  );
}

function GameDefaults() {
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  return (
    <Section title="Game defaults" hint="Used for new builds. Each build can override these.">
      <Row title="Memory for new builds">
        <div className="w-[300px]">
          <div className="mb-1 text-right text-[13px] font-semibold tabular">{prefs.defaultMemoryMB / 1024} GB</div>
          <Slider value={prefs.defaultMemoryMB} min={2048} max={16384} step={512} band={[4096, 8192]} onChange={(v) => set("defaultMemoryMB", v)} />
        </div>
      </Row>
      <Row title="While you play" hint="What CultForge does after the game window opens.">
        <Segmented
          size="sm"
          value={prefs.afterLaunch}
          onChange={(v) => set("afterLaunch", v)}
          options={[
            { value: "hide", label: "Hide to tray" },
            { value: "minimize", label: "Minimize" },
            { value: "keep", label: "Stay open" },
          ]}
        />
      </Row>
      <Row title="Parallel downloads" hint="More is faster on good connections.">
        <Segmented size="sm" value={String(prefs.concurrentDownloads)} onChange={(v) => set("concurrentDownloads", Number(v))} options={["1", "2", "3", "4"].map((n) => ({ value: n, label: n }))} />
      </Row>
      <Row title="Weekly world backups" hint="Keeps the last 5 per build.">
        <Switch checked={prefs.weeklyBackups} onChange={(v) => set("weeklyBackups", v)} />
      </Row>
      <Row title="Start with Windows">
        <Switch checked={prefs.startOnBoot} onChange={(v) => set("startOnBoot", v)} />
      </Row>
    </Section>
  );
}

function Java() {
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  const enqueue = useJobs((s) => s.enqueue);
  const runtimes = useApp((s) => s.java);
  const missing = [21, 17, 8].filter((m) => !runtimes.some((j) => j.major === m));
  const getJava = (major: number) =>
    native
      ? void installJava(major)
      : enqueue({ kind: "java", title: `Java ${major} runtime`, detail: "Eclipse Temurin · managed", totalMB: 190, rate: 0.2, doneMsg: `Java ${major} installed` });
  return (
    <Section title="Java" hint="Minecraft needs Java. CultForge picks the right version for each build.">
      <Row title="Download Java when a build needs it" hint="Installs Temurin runtimes into CultForge's own folder.">
        <Switch checked={prefs.autoJava} onChange={(v) => set("autoJava", v)} />
      </Row>
      <Row title="Default runtime">
        <Segmented
          size="sm"
          value={prefs.defaultJava}
          onChange={(v) => set("defaultJava", v)}
          options={[
            { value: "auto", label: "Match the version" },
            { value: "17", label: "Java 17" },
            { value: "21", label: "Java 21" },
          ]}
        />
      </Row>
      <div className="py-4">
        <div className="mb-2 text-[13px] font-medium">Installed runtimes</div>
        <div className="divide-y divide-line rounded-xl border border-line">
          {runtimes.map((j) => (
            <div key={j.path} className="flex items-center gap-3 px-3 py-2.5 text-[12.5px]">
              <Coffee className="size-4 text-fg-3" />
              <span className="w-20 font-medium">Java {j.major}</span>
              <span className="font-mono text-fg-3">{j.version}</span>
              <span className="flex-1 truncate font-mono text-[11px] text-fg-4">{j.path}</span>
              <Chip className="h-5" tone={j.managed ? "ok" : "neutral"}>
                {j.managed ? "Managed" : "System"}
              </Chip>
            </div>
          ))}
        </div>
        {!runtimes.length && <div className="rounded-xl border border-line px-3 py-4 text-[12.5px] text-fg-3">No Java found yet. CultForge downloads one the first time you play.</div>}
        {missing.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {missing.map((m) => (
              <Button key={m} size="sm" variant="secondary" onClick={() => getJava(m)}>
                Get Java {m}
              </Button>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}

function Storage() {
  return (
    <Section title="Storage" hint="Where builds and downloads live.">
      {[
        ["Builds", `${dataDirLabel}/instances`, "9.8 GB"],
        ["Shared cache", `${dataDirLabel}/cache`, "2.1 GB"],
        ["Java runtimes", `${dataDirLabel}/runtimes`, "640 MB"],
      ].map(([label, path, used]) => (
        <Row key={label} title={label} hint={<span className="font-mono text-[11.5px]">{path}</span>}>
          <span className="text-[12.5px] text-fg-3 tabular">{used}</span>
          <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => copy(path, "Path copied")}>
            Open
          </Button>
        </Row>
      ))}
      <Row title="Clear download cache" hint="Files are re-downloaded and re-verified when needed. Your builds aren't touched.">
        <HoldButton size="sm" icon={<Trash className="size-3.5" />} onConfirm={() => toast({ title: "Cleared 2.1 GB of cache", tone: "ok" })}>
          Hold to clear
        </HoldButton>
      </Row>
    </Section>
  );
}

function Notifications() {
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  return (
    <Section title="Notifications">
      <Row title="Build and mod updates" hint="When a guild publishes a release or your mods have new versions.">
        <Switch checked={prefs.notifyUpdates} onChange={(v) => set("notifyUpdates", v)} />
      </Row>
      <Row title="Friends" hint="Requests, and friends starting a game you can join.">
        <Switch checked={prefs.notifyFriends} onChange={(v) => set("notifyFriends", v)} />
      </Row>
      <Row title="Guild news and events" hint="Pinned posts and event reminders.">
        <Switch checked={prefs.notifyGuild} onChange={(v) => set("notifyGuild", v)} />
      </Row>
      <Row title={`${platformName} notifications`} hint="Show them even while CultForge is in the tray.">
        <Switch checked={prefs.osNotifications} onChange={(v) => set("osNotifications", v)} />
      </Row>
    </Section>
  );
}

function Account() {
  const me = useSocial((s) => s.me);
  const rank = useMyRank();
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  const [ladder, setLadder] = useState(false);
  const providers: [string, boolean][] = [
    ["Google", true],
    ["GitHub", true],
    ["Discord", false],
    ["Microsoft", false],
  ];
  return (
    <>
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Account</h2>
        <Card className="mt-4 overflow-hidden">
          <Cover hues={[me.hue, (me.hue + 60) % 360]} seed={me.handle} className="h-24" markClassName="h-[120%] right-[4%]" />
          <div className="flex items-end gap-4 px-5 pb-5">
            <Avatar name={me.name} hue={me.hue} src={me.avatar} size={72} className="-mt-9 ring-4 ring-ink-1" />
            <div className="min-w-0 flex-1 pb-1">
              <div className="text-[18px] font-semibold">{me.name}</div>
              <div className="text-[12.5px] text-fg-3">@{me.handle} · in-game name {me.name}{me.email ? ` · ${me.email}` : ""}</div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => copy(`cultforge.com/u/${me.handle}`, "Profile link copied")}>
              Copy profile link
            </Button>
            <Button size="sm" variant="primary" icon={<Box className="size-3.5" />} onClick={() => useNav.getState().go({ to: "space" })}>
              Enter your space
            </Button>
          </div>
        </Card>
      </section>
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Rank</h2>
        <p className="mt-1 text-[13px] text-fg-3">XP comes from playtime, sessions, builds, achievement points and your CultForge score. 100 levels in ten tiers.</p>
        <Card className="mt-4 flex items-center gap-4 p-5">
          <RankBadge p={rank} />
          <div className="flex-1" />
          <Button size="sm" variant="secondary" icon={<Layers className="size-3.5" />} onClick={() => setLadder(true)}>
            All ranks
          </Button>
        </Card>
        <Modal open={ladder} onClose={() => setLadder(false)} label="Ranks" className="w-[min(760px,calc(100vw-48px))]">
          <ModalHeader title="Ranks" sub="100 levels in ten tiers, Wood to Mythforged. Each tier has its own emblem, effects and unlocks." onClose={() => setLadder(false)} />
          <div className="max-h-[70vh] overflow-y-auto px-6 pb-6">
            <RankLadder current={rank.rank.level} />
          </div>
        </Modal>
      </section>
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Achievements &amp; titles</h2>
        <p className="mt-1 text-[13px] text-fg-3">Medals from Bronze to Diamond for what you do in the launcher. Equip a title and pin up to three medals; they show in your space and on your nameplate.</p>
        <div className="mt-4 rounded-2xl border border-line bg-ink-1 px-4">
          <Row title="Unlock pop-ups" hint="One short note when you earn something. Several unlocks share one pop-up, at most every 90 seconds.">
            <AchToastSwitch />
          </Row>
        </div>
        <div className="mt-4">
          <AchievementsPanel />
        </div>
      </section>
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Discord</h2>
        <p className="mt-1 text-[13px] text-fg-3">
          Show a Discord server on Home and in the status tray: who's online, who's playing, who's in voice. Paste the server ID or its widget link. The server needs Server Settings → Widget → Enable Server Widget.
        </p>
        <DiscordWidget className="mt-4" source={prefs.discordSource} onSource={(v) => set("discordSource", v)} title="Your Discord" />
        {prefs.discordSource && (
          <Button className="mt-2" size="sm" variant="ghost" onClick={() => set("discordSource", "")}>
            Disconnect
          </Button>
        )}
      </section>
      <Section title="Chat" hint="GIF search in guild chat uses Tenor. Pasted GIF and image links always show inline.">
        <Row title="Tenor API key" hint={prefs.tenorKey ? "GIF search is on. The key stays on this PC and is left out of backups." : "Add a free key from the GIF button in any guild chat."}>
          {prefs.tenorKey ? (
            <Button size="sm" variant="ghost" onClick={() => set("tenorKey", "")}>
              Remove key
            </Button>
          ) : (
            <Chip>Off</Chip>
          )}
        </Row>
      </Section>
      {!native && <Section title="Sign-in methods" hint="Use any linked account to sign in.">
        {providers.map(([p, linked]) => (
          <Row key={p} title={p} hint={linked ? "Linked" : "Not linked"}>
            <Button size="sm" variant={linked ? "ghost" : "secondary"} onClick={() => toast({ title: linked ? `${p} unlinked` : `Finish linking ${p} in your browser` })}>
              {linked ? "Unlink" : "Link"}
            </Button>
          </Row>
        ))}
      </Section>}
      <Section title="Session">
        <Row title="Sign out" hint="Local builds stay on this PC.">
          <Button
            size="sm"
            variant="secondary"
            icon={<LogOut className="size-3.5" />}
            onClick={() => (native ? void useAccount.getState().signOut() : toast({ title: "Signed out" }))}
          >
            Sign out
          </Button>
        </Row>
        {!native && <Row title="Delete account" hint="Removes your profile, friends and guild memberships. Builds on this PC are not deleted.">
          <HoldButton size="sm" duration={1600} icon={<Trash className="size-3.5" />} onConfirm={() => toast({ title: "Account deletion requested", body: "Check your email to confirm.", tone: "warn" })}>
            Hold to delete
          </HoldButton>
        </Row>}
      </Section>
    </>
  );
}

function Shortcuts() {
  return (
    <Section title="Shortcuts" hint="Press ? anywhere to see these.">
      {SHORTCUTS.map(([k, d]) => (
        <Row key={k} title={d}>
          {k.split(" ").map((p, i) => (
            <Kbd key={p + i}>{p}</Kbd>
          ))}
        </Row>
      ))}
    </Section>
  );
}

function About() {
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  const enqueue = useJobs((s) => s.enqueue);
  return (
    <>
      <section className="mb-8">
        <Card className="flex items-center gap-5 p-6">
          <Logo className="size-14" />
          <div className="flex-1">
            <div className="text-[20px] font-semibold tracking-tight">CultForge</div>
            <div className="text-[12.5px] text-fg-3">
              Gen3 preview · 0.1.0 · {native ? `${platformName} · reading builds from ${dataDirLabel}` : "browser preview with sample builds"}
            </div>
          </div>
          <Button
            variant="secondary"
            icon={<Sparkles className="size-4" />}
            onClick={() => enqueue({ kind: "launcher", title: "Checking for updates", detail: "Stable channel", totalMB: 1, rate: 0.9, doneMsg: "You're on the latest version" })}
          >
            Check for updates
          </Button>
        </Card>
      </section>
      <Section title="Updates and privacy">
        <Row title="Update CultForge automatically" hint="Downloads in the background and installs on next start.">
          <Switch checked={prefs.autoUpdate} onChange={(v) => set("autoUpdate", v)} />
        </Row>
        <Row title="Share anonymous usage data" hint="Crash counts and which pages are used. Never your worlds or files.">
          <Switch checked={prefs.telemetry} onChange={(v) => set("telemetry", v)} />
        </Row>
        <Row title="Open-source licenses">
          <Button size="sm" variant="ghost" onClick={() => toast({ title: "Licenses", body: "React, Tauri, Motion, Lucide, Geist and more." })}>
            View
          </Button>
        </Row>
      </Section>
    </>
  );
}

function AchToastSwitch() {
  const on = useAchievements((s) => s.toasts);
  return <Switch checked={on} onChange={(v) => useAchievements.getState().setToasts(v)} label="Unlock pop-ups" />;
}

export function SettingsPage({ route }: { route: SettingsRoute }) {
  const replace = useNav((s) => s.replace);
  const section = route.section ?? "appearance";
  return (
    <div className="mx-auto flex max-w-[1100px] gap-10 px-8 pb-36 pt-7">
      <nav className="sticky top-7 h-fit w-[200px] shrink-0">
        <h1 className="mb-4 px-2 text-[26px] font-semibold tracking-[-0.02em]">Settings</h1>
        <div className="space-y-0.5">
          {SECTIONS.map((s) => {
            const on = s.id === section;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => replace({ to: "settings", section: s.id })}
                className={cn("relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors", on ? "text-fg" : "text-fg-3 hover:text-fg-2")}
              >
                {on && <motion.span layoutId="settings-active" className="absolute inset-0 rounded-lg bg-white/[0.06]" transition={{ type: "spring", bounce: 0.15, duration: 0.35 }} />}
                <span className="relative">{s.icon}</span>
                <span className="relative">{s.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={section} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {section === "appearance" && <Appearance />}
            {section === "game" && <GameDefaults />}
            {section === "java" && <Java />}
            {section === "storage" && <Storage />}
            {section === "notifications" && <Notifications />}
            {section === "account" && <Account />}
            {section === "backup" && <CloudBackup />}
            {section === "shortcuts" && <Shortcuts />}
            {section === "about" && <About />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
