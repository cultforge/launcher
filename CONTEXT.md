# CultForge Gen3 — Context

UI-first rewrite of the CultForge launcher. Sibling of
`G:\CultForge\library\Launcher\cultforge` (v2) and `cultforge -a01`.

## Intent

- **Target:** the complete launcher. Pages never call backends directly;
  stores do.
- **Live now:** the Store (Modrinth, in browser and desktop). In the desktop
  app, everything else too: builds, content, worlds, backups, Java, installs
  and launching (Rust backend ported from v2), plus sign-in, friends, DMs,
  notifications, guilds, guild build sync and servers (`client.py` helper).
- **The browser preview** (`npm run dev`) has no backend and no sample data:
  pages show their empty states, account pages say to sign in in the desktop
  app, and actions say they work in the desktop app (`desktopOnly` in
  `lib/instanceActions.ts`). Only the Store is live (Modrinth).
- **Visual rule:** Gen3 is a full overhaul. Do **not** port `cultkit.css`, v2
  themes, HeroUI skins, Phosphor icons or v2 `frags/**` layouts. Borrow v2
  **logic and API contracts** only.

## Stack

| Layer | Choice |
|-------|--------|
| App | React 19 + TypeScript (strict) + Vite 8 |
| Style | Tailwind 4, tokens in `src/index.css` (`@theme` + runtime CSS vars) |
| Motion | `motion` (`motion/react`), `MotionConfig` honours the Motion setting |
| State | Zustand 5, one store per domain |
| Icons | lucide-react |
| Type | Geist + Geist Mono (fontsource, bundled) |
| Desktop | Tauri 2, frameless window (`src-tauri`). Ships as CultForge 3.0.0 with v2's identity (`com.cultforge.app`) |

Run: `npm run desktop` (Tauri window) · `npm run dev` (browser only, http://127.0.0.1:8892) ·
`npm run build` · `npm run lint`.

## Design decisions (locked)

- **Theme:** OLED first. `html[data-surface="oled"]` is true `#000`; `dim` is the
  softer option. Accent is swappable (`data-accent`: ember, volt, ion, bloom,
  aurum) and only marks things you can act on, progress and live state.
- **Navigation:** five areas in a slim rail — Play, Store, Guilds, Servers,
  Friends — plus Settings at the bottom. Mods/content live inside a build, not
  as a top-level area. Back (Alt+←) and breadcrumbs in the title bar.
- **Builds are the main object** (v2 "instances"). A build page has five tabs:
  Overview, Content, Worlds, Settings, Backups. Guild-managed builds lock their
  content and offer "Make a personal copy".
- **One place for background work:** the Activity panel (Ctrl+J) shows every
  download, install, sync, backup and Java job with retry/cancel.
  The title-bar ring shows overall progress.
- **Running game = Session dock:** launch steps, timer, RAM/FPS, live log
  console with level filter, **Hold to stop**.
- **Safety:** destructive actions are hold-to-confirm or undoable via toast
  (delete build, remove content, restore backup, clear cache). Store installs
  show the full dependency plan and are hash-checked; incompatible results are
  hidden by default ("Only what fits <build>").
- **Keyboard first:** Ctrl+K palette (builds, actions, pages, friends, servers,
  mods, theme), Ctrl+1–5 areas, Ctrl+N new build, Ctrl+Enter play, `/` search,
  `?` shortcut sheet.
- **Offline:** banner plus per-page empty states; local play keeps working.
- **Left out for now:** Chloe assistant, remote PCs/agents, guild
  forums, party lobby.

## Layout

```
src/
  index.css                 tokens, accents, surfaces, base styles
  App.tsx                   shell layout + page switch (+ ?open= deep links)
  data/types.ts             domain types
  stores/
    nav.ts                  Route union, go/replace/back, #/hash initial route
    ui.ts                   prefs (persisted), palette, panels, modals, toasts
    app.ts                  builds, content, worlds, backups, sessions
    jobs.ts                 Activity jobs (tick, effects, retry)
    session.ts              launch → running → stop, logs, stats
    social.ts guilds.ts servers.ts
    catalog.ts              Store projects cache, details, install plans
    native.ts               desktop mode: hydrate from disk, progress events,
                            installs, backups, launch/stop/logs/playtime,
                            guild build sync
    local.ts                Gen3-only build names, colours, favourites
    account.ts              sign-in state machine (helper → session → me)
    socialLive.ts           friends, requests, DMs, notifications, presence
    guildsLive.ts           guilds, chat, events/RSVP, invites, guild builds,
                            guild + personal servers, mping pings
  backend/
    tauri.ts                native detection, call(), on()
    sidecar.ts              client.py: locate + loopback secret, send/mutate,
                            /auth routes, realtime socket, avatar/media URLs
    native.ts               typed Rust commands + mappers to Gen3 types
    modrinth.ts             Modrinth API v2 client
  lib/                      format, compat (fits build?), hooks, actions, hotkeys
  components/
    ui/                     Button/HoldButton, kit (Card, Chip, Switch, Tabs,
                            Segmented, Slider…), Overlay (Modal, Drawer, Menu),
                            Charts (Sparkline, Bars, Ring, PingBars), Art (Cover)
    shell/                  TitleBar, Rail, SessionDock, Panels, CommandPalette,
                            GlobalModals, Toaster, OfflineBanner
    build/ servers/         shared domain pieces (PlayButton, ServerRow)
    build/GameSettings      game settings centre (launcher, JVM args, options.txt,
      build/settings/       shaders, mod configs; reset to default; export/import)
    build/HostWorld         host a world (LAN in-game or headless server) + console
    guilds/                 ChatRoom, RichText (markdown, mentions, inline media),
                            Pickers (emoji, Tenor GIF)
    discord/                DiscordWidget (public widget.json: online, playing, voice)
    home/                   Home widgets (week, friends, events, updates, system)
    settings/CloudBackup    settings backups to OneDrive/iCloud/Dropbox/Drive/local
    shell/Splash, StatusTray  boot splash; always-on bottom-right status tray
    ui/Float, Combobox      portal positioning (menus, tooltips, suggestions)
    ui/fx, Rank             motion widgets (CountUp, Spotlight, Tilt, Aurora,
                            Embers…); rank emblem/badge/ladder
  pages/                    Home, Play, Build, Store, Guilds, Servers, Friends,
                            Settings, Space (immersive profile room)
```

## MX01 patch notes

- Floating UI (Menu, Tooltip, Combobox, pickers) renders in a portal via
  `useFloating`: never put a popover inside an `overflow-hidden` card again.
- Chat scrolls its own list (`scrollTop`), never `scrollIntoView`, which
  scrolled the whole window off-screen ("black screen"). Pages sit in an
  ErrorBoundary keyed by route.
- Guild build updates: `lib/guildBuild.ts` compares the installed release
  (`Build.releaseVersion`) with the guild's latest and folds in the background
  file check (`check_guild_manifest_sync` → `Build.guildSync`, every 10 min).
  Anything `needed` swaps Play for Update everywhere (PlayButton).
- Ranks: see MX02 (now 100 levels).
- Settings backups: `lib/settingsBundle.ts` collects registered parts (prefs,
  space, local lists, every build's game settings); Rust `settings_backup.rs`
  writes them to a detected cloud-synced folder. The Tenor key is never backed up.
- Hosting: Rust `world_host.rs` runs a dedicated server on the build's world;
  `stop_all_hosts()` runs on exit. Launch can auto-join (`joinServer`, Quick
  Play on 1.20+, `--server/--port` before).
- Cross-platform: `tauri.{macos,linux,windows}.conf.json` (macOS keeps native
  traffic lights, Apple silicon, min 11.0; Linux deb + AppImage), `lib/platform.ts`
  for labels, `.github/workflows/desktop.yml` builds all three, each with its own
  frozen helper (see Release).
- Discord: set a server in Settings → Account (Home + tray) or `discord.source`
  in a guild manifest. The server must enable its widget.

## MX02 patch notes

- Ranks are 100 levels in ten tiers named after materials (Wood → Mythforged),
  `lib/ranks.ts`. Each tier has its own emblem shape, colours, a subtle SVG
  effect (grain, patina, sheen, sparkles, runes, glint, prism, embers, astral)
  and perks. `components/ui/Rank.tsx` draws them; effects stop with reduced motion.
- Achievements and titles: `lib/achievements.ts` (definitions, Bronze →
  Diamond medals, rarity titles), `stores/achievements.ts` (live summary,
  unlock toasts, equipped title, pinned medals, `useMyRank`). Achievement
  points add 10 XP each. UI in `components/achievements/Achievements.tsx`
  (Nameplate, MedalIcon, AchievementsPanel, PinnedMedals).
- Player head: `lib/skin.ts` (designed heads rendered to a real 64×64 skin,
  Java usernames via mc-heads.net, uploaded skins), `components/head/McHead.tsx`
  (CSS 3D head, intro then a calm idle loop), `HeadEditor.tsx`, `Eyes.tsx`
  (the watching eyes). `profile.skin` is persisted and backed up.
- Space: head on a lit plinth, nameplate, tier card, showcase, achievements
  and titles tabs (`#/space/achievements`). No embers, no pointer camera.
  Viewers for the eyes come from `stores/spaceViews.ts` (LAN lobby on desktop).
- LAN lobby: Rust `lan_lobby.rs` (UDP beacons on the LAN, one probe with
  backoff when a peer goes quiet), `stores/lobby.ts`, `components/lobby/*`,
  in Servers and as a Home widget. Off until the user turns it on.
- Play: build groups (`stores/buildGroups.ts`): your own groups with drag and
  drop, or automatic by loader, version or source; sort, grid or list. A
  build-insights column appears on wide windows.
- Wide windows add a widget rail instead of stretching (Home, Play, Guild Hall)
  from 1700 px.
- Guilds: Guild Hall layout (banner header with switcher and build CTA, tabs,
  channels only inside Chat). Join with a code and Discover only show when
  you're in no guild; joining another is in the switcher menu.
- Splash: true black, accent coloured; a hairline wakes, the mark opens out
  of it, the line becomes the boot progress rail.
- Glass: use the `glass` utility (blur on a pseudo-element that inherits the
  radius) for floating overlays, never `backdrop-blur` on rounded cards:
  Chromium/WebView2 paints those with square, sharp-edged shadows.
- zustand 5: never return a freshly filtered/mapped array from a selector
  (`useX((s) => s.list.filter(...))`): it re-renders forever (React #185).
  Select the array, filter in render.

## MX03 patch notes

Goals in `patch_nodes/MX03.md` (the user's file; never commit it).

- **Achievement spam fixed.** Earned medals and titles are kept for good in `useAchievements` (`medals` = highest step ever, `titles` = union); `progressOf(def, stats, earned)` never shows less than what was earned, so data loading in after start can't make old medals look new. The first 60 s after start record quietly, unlocks are batched into one toast at most every 90 s, and Settings → Achievements has an "Unlock pop-ups" switch (`toasts`). `unlockedAt` stamps unlocks after the first look (older ones show as "Earlier").
- **Weekly challenges** (`src/lib/challenges.ts`): six goals that reset Monday 00:00 local, measured from sessions and backups only. Each pays XP once per week (`challengeLog`, "w<weekStart>:<id>"), added to the rank in `useMyRank`.
- **LAN lobby size** (`useLobby.maxPlayers`, 2–16, persisted): `seatPeers()` seats reachable launchers first (hosts first, then earliest seen); the rest wait in a "Lobby full" row and move up when a seat frees. Purely local: nothing new in the beacon.
- **Admin console**: see the section below.
- **Gap-filling widgets** after the user's design references (inspiration only, kept outside the repo):
  - `src/components/home/Mx03Widgets.tsx`: ChallengesWidget/ChallengeStrip, RecentDownloadsWidget (jobs), QuickActions, PlaytimeDonut, RecentUnlocks, BuildSwitchStrip (Play hero).
  - `src/components/friends/FriendsRail.tsx`: now playing, friend activity, guild chat, people you may know (sends the member user id as the friend-request target).
  - `src/components/servers/ServersRail.tsx`: featured server with event countdown, top servers, recently played.
  - `src/components/lobby/LobbyExtras.tsx`: worlds on your network, recently met, network check.
  - Friends and Servers widen to a 340 px rail at ≥1700 px like Home and Play.

## MX04 patch notes (guild builds)

- **Install/repair contract** (Rust `downloads/guild_sync.rs`): `plan_manifest` puts every manifest entry either in the plan or in `rejected` with a reason (no hash, no https link, bad path, `_pack/` archive, listed twice with different bytes). The job hashes every file, downloads each distinct file once (grouped by hash + name, 3 attempts, cached copy re-verified), verifies every copy in the build, prunes extras case-insensitively, then stores a `GuildSyncReport` (`take_guild_sync_report`). A failed file no longer aborts the rest; any failure leaves `managed.json` as `partial` (Needs repair) and the job fails naming the files. A retry re-scans and fetches only what is still missing or wrong. One sync per build at a time. Paths may be any folder except `saves`, `.cultforge`, logs, screenshots, backups; SHA-256 is accepted when the server has no SHA-512; only `server`-only entries are skipped.
- **Frontend**: `guildsLive.fetchInstallManifest` (one `get_guild_build_install_manifest` call, 409 → "no file list yet"); entries go to Rust unfiltered. `native.installGuildBuild` shows the build and its Activity job at once (file list → checking 0–30 % → downloading 30–95 % → finishing) and ends with the report line ("3 files repaired, 1 added · 236 verified" / "Everything was already in place"). `Build.guildReport` drives the card/Build page result and the failed-file list. The release card shows size as a quiet label, not on the button.
- **Release studio** (`components/guilds/ReleaseStudio.tsx`, `stores/publish.ts`, `lib/releaseDiff.ts`): for `Guild.canPublish` (owner, `guild.edit`, `guild.builds.publish`/`guild.builds.manage`, or the manage module; since RX01 the server accepts `guild.builds.publish` for create/update/art/manifest/drafts, but delete and guild news stay owner/`guild.edit`; a refused changelog post shows in the studio's result). Source = a local build; each file is hashed and looked up on Modrinth (`/version_files`) because the server lists projects and can't host files; diff against the release's `required_mods`/`shaders`/`resource_packs`; version bump suggestion; changelog (posted as guild news "<name> <version>", which the card reads back); Guild/Draft and public catalog (`build.publish_public`); icon/banner upload. Publishes with `create_guild_build`/`update_guild_build`, `upload_or_set_build_icon`/`_cover_image`, `refresh_guild_build_install_manifest` as a `publish` job.
- **Images**: builds carry `icon_url` and `cover_url` (the banner). `ReleaseIcon`/`ReleaseBanner` (`components/guilds/ReleaseArt.tsx`) fall back to generated art on missing or broken images. Used on release cards, Hall list, Build page header (guild builds), the studio and toasts (`Toast.image`). Generated covers stay where they were.

## 3.1.1 patch notes (studio content, dependencies, notification sound)

- **Release studio is self-contained**: Start (target + start from the current release, one of your builds, or an empty list with MC version + loader picked in the studio) → Content (the working list: Store search filtered to the release's runtime, add/remove, per-row version pick, Added/Updated/Removed marks from `releaseDiff`, "Put back", sides table) → Details → Review. The list is what gets published. Adding goes through the Store resolver (`resolvePlan`), so required dependencies come along marked "Added as a dependency of X"; `completeDeps` (publish.ts) checks every entry's version for unmet requirements when the list loads or a version changes, and the Content/Review steps warn about anything still missing.
- **Dependency resolution** is one pure module, `lib/deps.ts` (`resolveDeps`, `versionFits`, `runsOn`, `missingDeps`; tests in `scripts/deps.test.mjs`): recursive, version-only deps (`"v:<id>"`, Modrinth's `project_id: null`) mapped to projects, `incompatible` refused, Quilt runs Fabric and NeoForge 1.20.1 runs Forge, every error names the mod that needed it. Modrinth calls retry 429/5xx/network (`retryDelay`). Store plans skip dependencies already in the build by hash (`knownProjectIds`: files hashed once, looked up on Modrinth), so renamed jars aren't downloaded twice.
- **Installs**: Rust `fetch::download_verified` (shared by Store installs and guild sync) retries transient errors and rate limits and re-fetches a bad cached copy; a Store install keeps going past a failed file and fails at the end with "X (needed by Y): why", Retry fetches the rest. Guild builds: the server only flags `missing_dependencies` in the install manifest; `fetchInstallManifest` now resolves those from Modrinth for the build's runtime and adds them to the file list (or lists them as unavailable).
- **Notifications**: sounds are on by default (prefs v3 turns them on once), the Web Audio context is resumed (WebView2 starts it suspended) and unlocked at the first click, WebView2 runs with `--autoplay-policy=no-user-gesture-required`. Chimes are synthesized bell phrases per kind (`lib/chimes.ts`, < 0.5 s, one per burst). OS toasts use the app's real AUMID (`com.cultforge.app`), are silent (the chime is the one sound) and no longer expand `$(...)` from message text in PowerShell.

## 3.1.3 patch notes (player stats, update toast, data packs, guildmates)

- **Player sheet** (`components/guilds/PlayerSheet.tsx`): click a player in a server's roster or the guild stats table. Shows only what the API gave this viewer: live state and `session_stats` from the live share (`lib/playerStats.ts`; coordinates/facing only with `visibility: "full"`, i.e. owner, `agent.view`/`agent.manage`/`guild.edit`), synced totals and unlock counts from `GET /v1/guilds/{gid}/game-stats` (needs `guild.stats.view` or `guild.edit`; 403 hides it), the player's unlocks from `/v1/profile/{id}/game-stats` (guildmates or public), and their game-log lines.
- **Stats refresh themselves** (`useLiveStats` in `stores/gameStats.ts`): every minute while visible, and at once when a live share shows the player joining or leaving a guild server. There's no realtime frame for stats batches. A failed refresh keeps the numbers; 401/403/404 hides them.
- **Launcher update toast**: `startLauncherUpdates` checks a minute after start and every 4 h (`skipWhileBusy`) while "Check for updates" is on; `announceUpdate` toasts each newer version once (`updateToastDue`, `cf-gen3-update-toasted`) with Update now / Later through `notify("updates")` (chime, quiet hours). `Toast.secondary` is the quiet second button.
- **Data packs in the Release studio**: fourth kind (Modrinth `project_type:datapack`, versions with loader `datapack` for the release's Minecraft: `ProjectVersion.datapack`, `versionFits`), local builds include `datapacks/`, and the hash scan files a data-pack-only Modrinth match or a `.zip` in `mods/` as a data pack (`localKind`; that is how Terralith got in twice). Published as ordinary `required_mods` entries with `kind: "datapack"` (API bundle 2026-12-15-datapacks: Modrinth loader `datapack`, shipped as `datapacks/<file>.zip`, deduped per project + kind). Studio sides default to client optional, server required. A server without that bundle drops `kind` on save: the studio says so (`PublishResult.datapacksDropped`) and the Rust guard below keeps the files out of mods/. Members get them in the instance's `datapacks/`; the Build page explains how worlds load them.
- **Terralith guard** (Rust `install::datapack_route`): a `.zip`/`.zip.jar` under `mods/` installs as `datapacks/<x>.zip`, in guild sync (the stale `mods/` copy is pruned) and Store installs; a datapack-only Modrinth version never fits a mod list.
- **Guildmates now** (`lib/guildmates.ts`, `components/guilds/GuildmatesNow.tsx`): your Space lists guildmates playing on a guild server (live share `cultforge_user_id`), in a guild lobby, or online (friend presence); a guildmate's Space shows their line. Only people sharing a guild, only activity from a shared guild. With "Share what you're playing" off it stays hidden (both ways).

## MX04 / RX01 patch notes (admin console, server wiring)

- **Admin console redesign** (`components/admin/`): navigation by job (Monitor: Command center, Health, Activity; Moderate: Triage, People, Throttles; Community: Guilds, Invites, Broadcasts; Platform: Sign-in, Chloe, Hotfix notices, Reports; You: Access). Ctrl+K command bar (`CommandBar.tsx`), "g + letter" jumps, Alt+← back, person/guild pages (`sections/UserPage`, `GuildPage`), one triage queue built client-side from existing endpoints (`triage.ts`), KPI tiles with sparklines sampled while open (`widgets.tsx`, `charts.tsx`). Confirmations: `Confirm.tsx` + `confirmStore.ts`; high-risk actions are hold-to-confirm. The gate in `stores/admin.ts` / `backend/admin.ts` is unchanged.
- **Server wiring (RX01)**: the server audit is `cult_core2/0.1.5/docs/RX01-endpoints.md` (route matrix with helper command ids). Desktop no longer sees mock data (builds, sessions, catalog samples, version lists, invented friend profiles, fake update check).
  - Guilds: `stores/guildsActivity.ts` (game log `agents/events`, live share + `live_share.join` frames, re-joined when the helper socket reopens), `stores/guildsManage.ts` (roles, settings, kick, channels, servers + art, news/events edits, invites, forms, hotfixes, member stats, discovery, server join via `join_guild_game_server_*`), UI in `components/guilds/{GameLog,GuildServers,MemberSheet,EventTools,FormsHotfixes,Discover,ManageConsole}.tsx`.
  - Servers: tabs Servers / Party / LAN lobby / Nodes. `stores/lobbiesOnline.ts` (online party lobbies, polled: the server sends no lobby frames), `stores/agentsLive.ts` (CultAgent nodes, commands, telemetry, console, pairing, device approve, bindings), `stores/personalServers.ts` (manage, ACL, kick, live share, discovery), `stores/guildAccess.ts`.
  - Profile/social: `stores/standing.ts` (server card, achievements/titles catalogs, active title, featured, rankings), `stores/globalChat.ts`, `stores/chloe.ts` + `components/chloe/ChloeDock.tsx`, `stores/accountManage.ts` (OAuth link/unlink, password, sign out everywhere, handle/avatar, delete account), `stores/launcherUpdate.ts` (signed Tauri updater: download with progress, install, relaunch; the API check gives release notes and is the fallback), `lib/mcVersions.ts`.
- **Command ids with "/"**: some server summaries contain a slash (e.g. `list_guild_hotfixes_/_hot_updates`). `sidecar.send/mutate` encode the command as one segment, and the helper (`sidecar/client.py`) routes `/send/{module}/{command:path}`. A helper older than that answers 404 for those ids.

## CultAgent controller (this PC) and remote node tools

- **This PC**: Rust `cultagent_local.rs` (`cultagent_local_probe`, permission set `cultagent-local`) reads `local.bind_port` from the agent's config.yaml (`CULTAGENT_CONFIG`, else platformdirs `%LOCALAPPDATA%\CultForge\CultAgent`, `~/Library/Application Support/CultAgent`, `~/.config/CultAgent`; default 8720) and checks `GET /health` (`service: "cultagent-local"`) then `/v1/status` for the version. It runs in Rust because the panel's LocalOriginGuard answers 403 to a foreign `Origin`. Store: `stores/localAgent.ts`; UI: `components/agents/LocalAgent.tsx` ("This PC" card on Nodes; `#/servers/agent` frames `http://127.0.0.1:<port>/panel/dashboard?embed=1&theme=dark` under a launcher strip). Start hint is the real CLI, `cf-agent run`; not installed links docs.cultforge.com/cultagent/install.
- **CSP**: `tauri.conf.json` now sets only `frame-src 'self' http://127.0.0.1:* http://localhost:* http://cfagent.localhost cfagent://localhost` (there was no CSP before; the last two are the relay scheme). `dangerousDisableAssetCspModification` stays on: otherwise Tauri adds `script-src`/`style-src` with the hash of index.html's inline style, which would block runtime-injected styles. No `connect-src`: the probe goes through IPC.
- **Remote controller (relay)**: every node (Nodes list icon + "Open controller" in its detail) opens `#/servers/agent/<node id>` (`components/agents/RemoteAgent.tsx`, `stores/remoteAgent.ts`): the node's own panel framed from the `cfagent` scheme, `http://cfagent.localhost/panel/dashboard?embed=1&remote=1&theme=dark&cf_agent=<id>` on Windows (`cfagent://localhost/...` on macOS/Linux). Rust `cultagent_relay.rs` turns each request into `POST /v1/agents/{id}/relay` through the helper (`/send/api/relay_agent_request`, special-cased in client.py so it works without a manifest entry). The panel uses absolute paths (`/v1`, `/static/spa`, router basename `/panel`), so the scheme serves one node at a time: `cultagent_relay_open` pins it (only called for a node in your list) and checks `GET /v1/remote/policy` for the level or the reason it can't open (remote control off, offline, old agent…); `cf_agent` must match the pin. Paths: `/v1/`, `/panel`, `/static/spa/`, `/assets/` only, no traversal or encoded separators; bodies ≤ 1 MiB, 6 relays in flight. Static files are cached per node + path (+ ETag), Reload clears them. Every response is `no-store` with a CSP limited to its own origin (no workers, frames or foreign connects; framed only by the launcher); foreign `Origin` headers get 403; the iframe sandbox has no popups or top navigation. Relay errors become an in-frame page (HTML) or JSON for the panel's fetches. Browser preview: "Desktop only" note.
- **Remote nodes** (cloud queue, LAUNCHER_V1_ALLOWLIST in cult_core2 `_agent_remote.py`): server menu adds status check, server.properties editor (`server.config.read/update`, hold to apply; the server checks keys), kick/ban (`server.player.kick/ban`), reinstall bound build (`builds.provision`); node menu adds node status, metrics and server list. Recent commands expand to show the node's result (`commandData`). Not allowed for the launcher by the cloud: backups, mods, playit/network, server.remove, files, logs beyond the console snapshot.

## Admin console

- Staff only. `stores/admin.ts` asks the helper `GET /admin/whoami`; the shield
  toggle in the title bar (and Ctrl+Shift+A) exists only while `isAdmin === true`
  from a successful check for the account signed in right now. Checked on
  sign-in, every 10 min and each time the console opens; a failed check,
  `admin: false`, sign-out, a status other than signed-in or a different
  `me.id` clears everything and closes the console. Nothing security-relevant
  is persisted (only the last section, `cf-gen3-admin-section`).
- Calls go through `POST /admin/request` (the helper checks its staff catalog,
  the server enforces admin). `adminMutate` refuses without a live step-up
  capability (`POST /admin/step-up`, needs a recent OAuth sign-in); a 401/403
  drops it. Every change goes through a confirm dialog naming the target;
  granting/revoking admin needs the handle typed.
- UI: `components/admin/` (AdminConsole covers the page area, the page stays
  mounted and inert; sections in `sections/`). Parsing of loose response
  shapes: `lib/adminParse.ts`; routes: `lib/adminApi.ts`; helper calls:
  `backend/admin.ts`.
- Browser preview: always a non-admin.

## Previewing

- Deep link a page: `http://127.0.0.1:8892/#/home`, `#/space`, `#/guilds/chat/general`, `#/build/<id>/content`,
  `#/store`, `#/store/p/<modrinth-slug>`, `#/guilds`, `#/friends/requests`,
  `#/settings/java`.
- Open an overlay on load: `?open=palette|activity|notifications|messages|
  new-build|join-guild|shortcuts|session|session-logs`.
- The command palette has "Preview offline mode" and theme switches.

## Backends

**Two modes.** `npm run dev` in a browser has no backend: stores stay empty.
Inside Tauri (`npm run desktop`), `backend/tauri.ts`
reports `native` and the stores load from disk instead. Every desktop branch
lives in `stores/native.ts`; app/session actions call it when `native` is true.

**Rust backend** (`src-tauri/src`) is v2's, with v2's plugins (updater,
`cultforge://` deep links, single instance). Dev builds run
`sidecar/client.py` with your Python (`pip install -r sidecar/requirements.txt`)
and find `scanner.exe`/`ctfgbroker.exe` in `src-tauri/resources/`
(`npm run companions:fetch`); release builds run the bundled frozen
`resources/client.exe`. Data lives in `%APPDATA%\CultForge` (or
`CULTFORGE_HOME`, which v2's installer sets), shared with v2.

How v2 models builds (Gen3 follows it):
- A build = a Minecraft version profile in `.minecraft/versions/{id}`; its
  instance folder is `%APPDATA%/CultForge/instances/{id}`; settings and
  playtime in `{instance}/cultforge/config.json`, notes in `notes.md`.
  Guild builds come from `list_managed_instances`.
- New builds run `install_mojang_version` / `install_loader_build`; the
  resulting version id is the build id. Gen3 keeps display names, colours and
  favourites in `stores/local.ts` (v2 has none).
- `download-progress` events drive Activity jobs. Modrinth jobs end with a
  job-level `done`, or a per-item `error`/`cancelled` (no job-level event).
- `stop_minecraft` emits no `minecraft-exit`, so Gen3 records playtime in its
  stop path (v2 doesn't, which loses playtime on manual stops).

Known gaps in desktop mode (each shows an honest toast):
- Delete build, duplicate build and remove content (no backend command yet;
  "Open folder" instead). Packs/shaders are toggled in-game.
- Restoring a worlds-only backup is blocked: `restore_build_backup` wipes the
  whole instance before extracting.
- Content shows file names; Modrinth metadata by hash (`content_hash_file`,
  `cache_get_meta`) and update checks aren't wired yet.
- RAM/FPS in the session dock are hidden (the game doesn't report them).
- v2 and Gen3 share one identity, so only one runs at a time (single
  instance); 3.0.0 replaces v2 when installed or updated over it.

**The `client.py` helper** is started by the Rust backend with a per-launch
loopback secret; `backend/sidecar.ts` finds it via `get_sidecar_info`. It
proxies CultForge's APIs as `/send/{module}/{command}` (GET params in the
query; POST/PATCH bodies as JSON; DELETE params in the query) and relays
realtime frames on one `/ws`. Images from CultForge's CDNs must go through
`/media/avatar/{id}` and `/media/guilds/{path}`.

- **Sign-in:** `auth/ct_oauth` → system browser → `/auth/callback` on the
  helper → `oauth_callback` frame or `/auth/oauth/pending` poll. New users
  pick a name (`/auth/create_account`). "Play offline" skips it per launch; a
  cached profile means an outage never blocks the window.
- **Guild builds** install as `g_{guild}_{build}` instances: the guild's
  file manifest → `check_guild_manifest_sync` → `start_guild_manifest_sync`
  (only missing/changed files) → `mark_guild_instance_synced`, then the
  matching Minecraft + loader if it isn't installed. "Sync" re-runs it.
  (MX04: the Rust job now does the check itself and writes managed.json; see below.)
- **Servers:** guild servers per guild + personal servers; live player counts
  and ping from the mping broker (`write_mping_servers`, then
  `127.0.0.1:{get_mping_port}/query`). Launch writes the build's servers
  into the game's Multiplayer list (`serverList`).

Known gaps on the account side:
- The API has no guild level/XP or guild member presence: the header hides
  level, and members show online only if they're your friends (or you).
- No notification delete (dismiss = mark read + hide), no DM pagination
  beyond the last 50, no invite preview before joining.
- Only posting new news/events is wired (no edit, pin or delete yet). Guild
  roles and kicks, creating guilds, discovery and personal-server ACLs
  aren't wired; Discover and Create say so instead of acting.
- Contracts not confirmed against the live API: cancelling an outgoing friend
  request (uses `reject_friend`), presence frame names, `dm.*` payloads.

## Release (3.0.0+)

Gen3 replaces v2: same `identifier` (`com.cultforge.app`), `productName`
(`CultForge`), `mainBinaryName` (`cultforge.exe`, v2's exe name), updater feed
and key, per-user NSIS/MSI (`windows/hooks.nsh`, `windows/main.wxs`,
`installer-scripts/`, copied from v2). So the MSI/NSIS upgrades a v2 install in
place, the WebView2 profile (localStorage) and `cultforge://` registration carry
over, and Gen3's keys (`cf-gen3-*`, `cultforge.gen3.*`) don't collide with v2's.
Bump the version in `package.json`, `src-tauri/Cargo.toml`,
`src-tauri/tauri.conf.json` and `APP_VERSION` in `sidecar/client.py`.

- **Helper** (`sidecar/`: `client.py`, `ctfgsdk/`, `requirements.txt`; Gen3's own
  copy, v2's stays as is). `python sidecar/test_client.py` checks the loopback
  gate; `python sidecar/bench.py <client.py|client.exe> [--prod]` measures
  start-up to `/health` and `/send` overhead against a local stub.
- **Freeze**: `npm run sidecar:freeze` = `python scripts/freeze-sidecar.py` with a
  Python 3.12 that has `sidecar/requirements.txt` + `nuitka ordered-set zstandard`
  (e.g. `py -3.12 -m venv .venv-sidecar`). Nuitka one-file, cached unpack in
  `%LOCALAPPDATA%\CultForge-helper`; writes `src-tauri/resources/client[.exe]`.
- **Companions**: `npm run companions:fetch` downloads the pinned scanner (+
  ctfgbroker on Windows), checks SHA-256 and patches Windows exes to the GUI
  subsystem. `src-tauri/resources/` is bundled as a folder; its binaries are
  git-ignored.
- **Local build**: freeze + fetch, then `npx tauri build` (no key needed:
  updater artifacts are off in `tauri.conf.json`). Signed:
  `npx tauri build --config src-tauri/tauri.updater.conf.json` with
  `TAURI_SIGNING_PRIVATE_KEY` (+ `_PASSWORD`) set.
- **CI** (`.github/workflows/desktop.yml`): on a `v*` tag each OS freezes the
  helper, fetches companions, builds signed (secrets `TAURI_SIGNING_PRIVATE_KEY`,
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; a tag without them fails), uploads the
  installers + `.sig` to the release, then `scripts/publish-latest-json.mjs`
  uploads `latest.json` to it (`windows-x86_64` = MSI like v2,
  `windows-x86_64-nsis` for NSIS installs). The app reads
  `https://api.cultforge.com/v1/launcher/updates/latest.json`, then
  `https://github.com/cultforge/launcher/releases/latest/download/latest.json`:
  release from `cultforge/launcher` (or point the API feed at the release).

## Known lint warnings

`npm run lint` reports 0 errors and some React Compiler hints (setState in
effects for route→local state sync, `Date.now()` in render for relative times).
They are harmless; clean them up when touching those files.
