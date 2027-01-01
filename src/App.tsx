import { useEffect } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { ConfirmRoot, confirmAction } from "@/components/adminkit/confirm";
import { AppBackground, Captions } from "@/components/shell/AppBackground";
import { opts } from "@/backend/options";
import { native } from "@/backend/tauri";
import { reducedMotion, startHiddenIfAsked, useApplyPrefs } from "@/lib/options/applyPrefs";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import { GlobalModals } from "@/components/shell/GlobalModals";
import { OfflineBanner } from "@/components/shell/OfflineBanner";
import { Panels } from "@/components/shell/Panels";
import { PetRunner } from "@/components/shell/PetRunner";
import { Rail } from "@/components/shell/Rail";
import { SignInScreen } from "@/components/shell/SignIn";
import { SessionDock } from "@/components/shell/SessionDock";
import { Splash } from "@/components/shell/Splash";
import { autoBackupOnStart } from "@/components/settings/CloudBackup";
import { StatusTray } from "@/components/shell/StatusTray";
import { TitleBar } from "@/components/shell/TitleBar";
import { Toaster } from "@/components/shell/Toaster";
import { useGlobalHotkeys } from "@/lib/useGlobalHotkeys";
import { isLinux, isMac } from "@/lib/platform";
import { BuildPage } from "@/pages/BuildPage";
import { CultStorePage } from "@/pages/CultStorePage";
import { FriendsPage } from "@/pages/FriendsPage";
import { GuildsPage } from "@/pages/GuildsPage";
import { HomePage } from "@/pages/HomePage";
import { SpacePage } from "@/pages/SpacePage";
import { PlayPage } from "@/pages/PlayPage";
import { ServersPage } from "@/pages/ServersPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { StorePage } from "@/pages/StorePage";
import { StudioPage } from "@/pages/StudioPage";
import { startCultStore } from "@/stores/cultstore";
import { useApp } from "@/stores/app";
import { startAccount } from "@/stores/account";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { startAdmin, useAdmin } from "@/stores/admin";
import { startAnalytics } from "@/stores/analytics";
import { startNative } from "@/stores/native";
import { startGuildsLive } from "@/stores/guildsLive";
import { startSocialLive } from "@/stores/socialLive";
import { startAchievements, startLobbyFace } from "@/stores/achievements";
import { startPets } from "@/stores/pets";
import { startProfile } from "@/stores/profile";
import { launch, useSession } from "@/stores/session";
import { routeKey, useNav, type Route } from "@/stores/nav";
import { useUi } from "@/stores/ui";

function Page({ route }: { route: Route }) {
  switch (route.to) {
    case "home":
      return <HomePage />;
    case "space":
      return <SpacePage route={route} />;
    case "play":
      return <PlayPage />;
    case "build":
      return <BuildPage route={route} />;
    case "store":
      return <StorePage route={route} />;
    case "cultstore":
      return <CultStorePage route={route} />;
    case "studio":
      return <StudioPage />;
    case "analytics":
      return <AnalyticsPage />;
    case "guilds":
      return <GuildsPage route={route} />;
    case "servers":
      return <ServersPage route={route} />;
    case "friends":
      return <FriendsPage route={route} />;
    case "settings":
      return <SettingsPage route={route} />;
  }
}

export default function App() {
  const route = useNav((s) => s.route);
  const motionPref = useUi((s) => s.prefs.motion);
  const adminOpen = useAdmin((s) => s.isAdmin === true && s.open);

  useApplyPrefs();
  useEffect(() => {
    document.documentElement.dataset.platform = isMac ? "mac" : isLinux ? "linux" : "windows";
    void startHiddenIfAsked();
    if (!native) return;
    // Closing the window while Minecraft runs, with "Ask before quitting" on.
    const off = opts.onQuitRequested(() =>
      confirmAction({
        title: "Quit CultForge?",
        target: "Minecraft is still running",
        effects: ["Minecraft closes too; save your world first", "Playtime for this session isn't recorded"],
        confirmLabel: "Quit",
        run: () => void opts.quitNow(),
      }),
    );
    return () => void off.then((f) => f());
  }, []);

  useEffect(() => {
    startNative();
    startSocialLive();
    startGuildsLive();
    startAccount();
    startAdmin();
    startAnalytics();
    startProfile();
    startPets();
    startCultStore();
    startAchievements();
    startLobbyFace();
    window.setTimeout(() => void autoBackupOnStart(), 20_000);
  }, []);
  useGlobalHotkeys();

  // ?open=palette|activity|notifications|messages|new-build|join-guild|shortcuts|session
  // lets deep links and previews land with an overlay already open.
  useEffect(() => {
    const open = new URLSearchParams(window.location.search).get("open");
    const ui = useUi.getState();
    if (open === "palette") ui.setPalette(true);
    else if (open === "activity" || open === "notifications" || open === "messages") ui.openPanel(open);
    else if (open === "new-build" || open === "join-guild" || open === "shortcuts") ui.openModal(open);
    else if (open === "session" || open === "session-logs") {
      launch(useApp.getState().selectedId);
      if (open === "session-logs") useSession.getState().toggleLogs();
    }
  }, []);

  return (
    <MotionConfig reducedMotion={reducedMotion(motionPref)}>
      <div className="flex h-full flex-col">
        <TitleBar />
        <OfflineBanner />
        <div id="shell-row" className="relative flex min-h-0 flex-1">
          <SignInScreen />
          <Rail />
          <main className="relative min-w-0 flex-1">
            <AppBackground />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={routeKey(route)}
                id="page-scroll"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.2, 0.9, 0.1, 1] }}
                className="absolute inset-0 overflow-y-auto"
                // The admin console covers the page; the page stays mounted (scroll, state) but inert.
                inert={adminOpen}
                aria-hidden={adminOpen || undefined}
              >
                <ErrorBoundary resetKey={routeKey(route)} label={route.to}>
                  <Page route={route} />
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
            <AdminConsole />
            <SessionDock />
          </main>
        </div>
        <Panels />
        <CommandPalette />
        <GlobalModals />
        <ConfirmRoot />
        {!adminOpen && <PetRunner />}
        <StatusTray />
        <Toaster />
        <Captions />
        <Splash />
      </div>
    </MotionConfig>
  );
}
