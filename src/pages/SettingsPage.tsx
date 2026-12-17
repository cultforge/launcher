import { lazy, Suspense, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Accessibility, Bell, Box, CloudUpload, Gamepad2, HardDrive, Info, Keyboard, Layers, MousePointerClick, Palette, Search, Shield, SlidersHorizontal, User, Wrench } from "lucide-react";
import { AdvancedTools, SoundTest, StorageCard } from "@/components/settings/options/Custom";
import { Group, GroupRows, keysOf, SearchResults } from "@/components/settings/options/PrefRows";
import { GameDefaultsEditor, PlayProfiles, Presets } from "@/components/settings/options/Profiles";
import { DiscordWidget } from "@/components/discord/DiscordWidget";
import { CloudBackup } from "@/components/settings/CloudBackup";
import { PasswordSection, ProfileIdentity, SessionSection, SignInMethods } from "@/components/settings/AccountManage";
import { UpdateCard } from "@/components/settings/UpdateCard";
import { LICENSES_ONLINE } from "@/components/settings/licensesLink";
import { openLink } from "@/components/guilds/RichText";

const Licenses = lazy(() => import("@/components/settings/Licenses"));
import { useProfileLink } from "@/components/friends/FindPeople";
import { RankingsCard, StandingCard } from "@/components/standing/Standing";
import { useProfile } from "@/stores/profile";
import { RankBadge, RankLadder } from "@/components/ui/Rank";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import { useAchievements, useMyRank } from "@/stores/achievements";
import { AchievementsPanel } from "@/components/achievements/Achievements";
import { SHORTCUTS } from "@/components/shell/GlobalModals";
import { Cover } from "@/components/ui/Art";
import { Button } from "@/components/ui/Button";
import { Avatar, Card, Chip, Row, Switch } from "@/components/ui/kit";
import { Kbd } from "@/components/ui/Tooltip";
import { native } from "@/backend/tauri";
import { copy } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { gameName } from "@/lib/gameName";
import { useNav, type Route, type SettingsSection } from "@/stores/nav";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

type SettingsRoute = Extract<Route, { to: "settings" }>;

type Shown = Exclude<SettingsSection, "java" | "storage">;
const SECTIONS: { id: Shown; label: string; icon: ReactNode }[] = [
  { id: "appearance", label: "Appearance", icon: <Palette className="size-4" /> },
  { id: "behaviour", label: "Behaviour", icon: <MousePointerClick className="size-4" /> },
  { id: "game", label: "Game", icon: <Gamepad2 className="size-4" /> },
  { id: "profiles", label: "Play profiles", icon: <SlidersHorizontal className="size-4" /> },
  { id: "downloads", label: "Downloads & storage", icon: <HardDrive className="size-4" /> },
  { id: "notifications", label: "Notifications", icon: <Bell className="size-4" /> },
  { id: "privacy", label: "Privacy", icon: <Shield className="size-4" /> },
  { id: "accessibility", label: "Accessibility", icon: <Accessibility className="size-4" /> },
  { id: "advanced", label: "Advanced", icon: <Wrench className="size-4" /> },
  { id: "account", label: "Account", icon: <User className="size-4" /> },
  { id: "backup", label: "Backup", icon: <CloudUpload className="size-4" /> },
  { id: "shortcuts", label: "Shortcuts", icon: <Keyboard className="size-4" /> },
  { id: "about", label: "About", icon: <Info className="size-4" /> },
];

/** Old links: Java now lives in Game, Storage in Downloads. */
const ALIAS: Partial<Record<SettingsSection, Shown>> = { java: "game", storage: "downloads" };

function Appearance() {
  return (
    <Group title="Appearance" hint="Theme, colour, size and what's behind every page." keys={keysOf("appearance")}>
      <GroupRows group="appearance" />
    </Group>
  );
}

function Behaviour() {
  return (
    <Group title="Behaviour" hint="Starting, closing, and what CultForge does while you play." keys={keysOf("behaviour")}>
      <GroupRows group="behaviour" />
    </Group>
  );
}

function Game() {
  return (
    <>
      <Group title="Java and memory" hint="Used for new builds and every launch. Each build can override these on its own page." keys={["defaultMemoryMB", "autoJava", "javaPath", "defaultJvmArgs", "wrapper"]}>
        <GroupRows group="game" only={["defaultMemoryMB", "autoJava", "javaPath", "defaultJvmArgs", "wrapper"]} />
      </Group>
      <Group title="Window" hint="For new builds." keys={["defaultResolution", "defaultFullscreen"]}>
        <GroupRows group="game" only={["defaultResolution", "defaultFullscreen"]} />
      </Group>
      <Group title="After the game closes" keys={["crashOpenLog", "crashSafeMode", "screenshotNotice"]}>
        <GroupRows group="game" only={["crashOpenLog", "crashSafeMode", "screenshotNotice"]} />
      </Group>
      <Presets />
      <GameDefaultsEditor />
    </>
  );
}

function Downloads() {
  return (
    <>
      <Group title="Downloads" hint="Applies to Minecraft, Java, loaders, mods and guild files." keys={keysOf("downloads")}>
        <GroupRows group="downloads" />
      </Group>
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Storage</h2>
        <p className="mt-1 text-[13px] text-fg-3">Measured from the folders on this PC.</p>
        <Card className="mt-4 px-5 py-1">
          <StorageCard />
        </Card>
      </section>
    </>
  );
}

function Notifications() {
  return (
    <Group title="Notifications" hint="Pick what reaches you, when, and how it sounds." keys={keysOf("notifications")}>
      <GroupRows group="notifications" />
      <SoundTest />
    </Group>
  );
}

function Privacy() {
  return (
    <Group title="Privacy" hint="What others see of you, and who reaches you." keys={keysOf("privacy")}>
      <GroupRows group="privacy" />
    </Group>
  );
}

function Access() {
  return (
    <Group title="Accessibility" hint="Contrast, text, focus and sound. Motion and interface size are in Appearance." keys={keysOf("accessibility")}>
      <GroupRows group="accessibility" />
    </Group>
  );
}

function Advanced() {
  return (
    <>
      <Group title="Advanced" keys={["consoleLevel"]}>
        <GroupRows group="advanced" />
        <AdvancedTools />
      </Group>
    </>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-[13px] text-fg-3">{hint}</p>}
      <Card className="mt-4 px-5 py-1">{children}</Card>
    </section>
  );
}

function Account() {
  const me = useSocial((s) => s.me);
  const rank = useMyRank();
  const prefs = useUi((s) => s.prefs);
  const set = useUi((s) => s.setPref);
  const [ladder, setLadder] = useState(false);
  const link = useProfileLink();
  const card = useProfile((s) => s.card);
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
              <div className="text-[12.5px] text-fg-3">@{me.handle} · in-game name {gameName(me.handle, me.name) || "not set"}{me.email ? ` · ${me.email}` : ""}</div>
            </div>
            {link && (
              <Button size="sm" variant="secondary" onClick={() => copy(link, "Profile link copied")}>
                Copy profile link
              </Button>
            )}
            <Button size="sm" variant="primary" icon={<Box className="size-3.5" />} onClick={() => useNav.getState().go({ to: "space" })}>
              Enter your space
            </Button>
          </div>
        </Card>
      </section>
      <ProfileIdentity />
      {(card || !native) && (
        <section className="mb-8">
          <h2 className="text-[20px] font-semibold tracking-tight">CultForge standing</h2>
          <p className="mt-1 text-[13px] text-fg-3">Your score, worldwide rank and tier, from verified play on CultForge servers. Pick your title and featured achievements in your space.</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {card && <StandingCard card={card} mine />}
            <RankingsCard limit={6} />
          </div>
        </section>
      )}
      <section className="mb-8">
        <h2 className="text-[20px] font-semibold tracking-tight">Launcher rank</h2>
        <p className="mt-1 text-[13px] text-fg-3">Kept by this launcher on this PC. XP comes from playtime, sessions, builds, achievement points and your CultForge score. 100 levels in ten tiers.</p>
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
        <h2 className="text-[20px] font-semibold tracking-tight">Launcher medals &amp; titles</h2>
        <p className="mt-1 text-[13px] text-fg-3">Medals from Bronze to Diamond for what you do in the launcher on this PC. Equip a title and pin up to three medals; they show in your space and on your nameplate. CultForge titles and achievements are in your space.</p>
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
      <SignInMethods />
      <PasswordSection />
      <SessionSection />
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
  const [legal, setLegal] = useState(false);
  return (
    <>
      <section className="mb-8">
        <UpdateCard />
      </section>
      <Section title="Updates and privacy">
        <Row title="Check for updates" hint="A minute after CultForge opens and every few hours after, it checks for a new release. Each new version shows one toast; Later keeps it quiet until the next one. Installing is up to you.">
          <Switch checked={prefs.autoUpdate} onChange={(v) => set("autoUpdate", v)} />
        </Row>
        <Row title="Licenses and legal" hint="End user license, terms, privacy policy and open-source notices for this build.">
          <Button size="sm" variant="ghost" onClick={() => setLegal(true)}>
            View
          </Button>
        </Row>
      </Section>
      <Modal open={legal} onClose={() => setLegal(false)} label="Licenses and legal" className="flex max-h-[min(820px,calc(100vh-64px))] w-[min(860px,calc(100vw-48px))] flex-col">
        <ModalHeader
          title="Licenses and legal"
          sub={
            <>
              The copy that ships with this build.{" "}
              <button type="button" className="text-accent hover:underline" onClick={() => openLink(LICENSES_ONLINE)}>
                Latest version on GitHub
              </button>
            </>
          }
          onClose={() => setLegal(false)}
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<p className="px-6 py-8 text-[13px] text-fg-3">Loading…</p>}>{legal && <Licenses />}</Suspense>
        </div>
      </Modal>
    </>
  );
}

function AchToastSwitch() {
  const on = useAchievements((s) => s.toasts);
  return <Switch checked={on} onChange={(v) => useAchievements.getState().setToasts(v)} label="Unlock pop-ups" />;
}

export function SettingsPage({ route }: { route: SettingsRoute }) {
  const replace = useNav((s) => s.replace);
  const section: Shown = ALIAS[route.section ?? "appearance"] ?? (route.section as Shown) ?? "appearance";
  const [q, setQ] = useState("");
  const searching = q.trim().length > 0;
  return (
    <div className="mx-auto flex max-w-[1100px] gap-10 px-8 pb-36 pt-7">
      <nav className="sticky top-7 h-fit w-[200px] shrink-0">
        <h1 className="mb-4 px-2 text-[26px] font-semibold tracking-[-0.02em]">Settings</h1>
        <label className="mb-3 flex h-9 items-center gap-2 rounded-lg border border-line bg-ink-2 px-2.5 focus-within:border-line-2">
          <Search className="size-3.5 text-fg-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")} placeholder="Search options" aria-label="Search options" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg-4" />
        </label>
        <div className="space-y-0.5">
          {SECTIONS.map((s) => {
            const on = !searching && s.id === section;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setQ("");
                  replace({ to: "settings", section: s.id });
                }}
                className={cn("relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors", on ? "text-fg" : "text-fg-3 hover:text-fg-2")}
              >
                {on && <motion.span layoutId="settings-active" className="absolute inset-0 rounded-lg bg-white/[0.06]" transition={{ duration: 0.2, ease: "easeOut" }} />}
                <span className="relative">{s.icon}</span>
                <span className="relative">{s.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={searching ? "search" : section} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
            {searching && (
              <SearchResults
                q={q}
                onOpen={(g) => {
                  setQ("");
                  replace({ to: "settings", section: g });
                }}
              />
            )}
            {!searching && section === "appearance" && <Appearance />}
            {!searching && section === "behaviour" && <Behaviour />}
            {!searching && section === "game" && <Game />}
            {!searching && section === "profiles" && <PlayProfiles />}
            {!searching && section === "downloads" && <Downloads />}
            {!searching && section === "notifications" && <Notifications />}
            {!searching && section === "privacy" && <Privacy />}
            {!searching && section === "accessibility" && <Access />}
            {!searching && section === "advanced" && <Advanced />}
            {!searching && section === "account" && <Account />}
            {!searching && section === "backup" && <CloudBackup />}
            {!searching && section === "shortcuts" && <Shortcuts />}
            {!searching && section === "about" && <About />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
