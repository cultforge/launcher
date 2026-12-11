import { useEffect } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { ConfirmRoot } from "@/components/adminkit/confirm";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import { GlobalModals } from "@/components/shell/GlobalModals";
import { OfflineBanner } from "@/components/shell/OfflineBanner";
import { Panels } from "@/components/shell/Panels";
import { Rail } from "@/components/shell/Rail";
import { previewSignIn, SignInScreen } from "@/components/shell/SignIn";
import { SessionDock } from "@/components/shell/SessionDock";
import { Splash } from "@/components/shell/Splash";
import { autoBackupOnStart } from "@/components/settings/CloudBackup";
import { StatusTray } from "@/components/shell/StatusTray";
import { TitleBar } from "@/components/shell/TitleBar";
import { Toaster } from "@/components/shell/Toaster";
import { useGlobalHotkeys } from "@/lib/useGlobalHotkeys";
import { isLinux, isMac } from "@/lib/platform";
import { BuildPage } from "@/pages/BuildPage";
import { FriendsPage } from "@/pages/FriendsPage";
import { GuildsPage } from "@/pages/GuildsPage";
import { HomePage } from "@/pages/HomePage";
import { SpacePage } from "@/pages/SpacePage";
import { PlayPage } from "@/pages/PlayPage";
import { ServersPage } from "@/pages/ServersPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { StorePage } from "@/pages/StorePage";
import { useApp } from "@/stores/app";
import { startEngine } from "@/stores/engine";
import { startAccount } from "@/stores/account";
import { startAdmin, useAdmin } from "@/stores/admin";
import { startNative } from "@/stores/native";
import { startGuildsLive } from "@/stores/guildsLive";
import { startSocialLive } from "@/stores/socialLive";
import { startAchievements, startLobbyFace } from "@/stores/achievements";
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
  const accent = useUi((s) => s.prefs.accent);
  const surface = useUi((s) => s.prefs.surface);
  const motionPref = useUi((s) => s.prefs.motion);
  const adminOpen = useAdmin((s) => s.isAdmin === true && s.open);

  useEffect(() => {
    const el = document.documentElement;
    el.dataset.accent = accent;
    el.dataset.surface = surface;
    el.dataset.motion = motionPref;
    el.dataset.platform = isMac ? "mac" : isLinux ? "linux" : "windows";
  }, [accent, surface, motionPref]);

  useEffect(() => startEngine(), []);
  useEffect(() => {
    startNative();
    startSocialLive();
    startGuildsLive();
    startAccount();
    startAdmin();
    startProfile();
    startAchievements();
    startLobbyFace();
    window.setTimeout(() => void autoBackupOnStart(), 20_000);
    previewSignIn();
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
    <MotionConfig reducedMotion={motionPref === "reduced" ? "always" : "user"}>
      <div className="flex h-full flex-col">
        <TitleBar />
        <OfflineBanner />
        <div className="relative flex min-h-0 flex-1">
          <SignInScreen />
          <Rail />
          <main className="relative min-w-0 flex-1">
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
        <StatusTray />
        <Toaster />
        <Splash />
      </div>
    </MotionConfig>
  );
}
