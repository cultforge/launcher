# CultForge Gen3 — Context

UI-first rewrite of the CultForge launcher. Sibling of
`G:\CultForge\library\Launcher\cultforge` (v2) and `cultforge -a01`.

## Intent

- **Target:** the complete launcher UI, running on mock data behind stores.
- **Not yet:** Python sidecar (`client.py`), Modrinth/install pipelines, auth,
  guild APIs, real downloads. Pages never call these directly; stores will.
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
| Desktop | Tauri 2, frameless window (`src-tauri`, id `com.cultforge.gen3`) |

Run: `npm run desktop` (Tauri window) · `npm run dev` (browser only, :1420) ·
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
  download, install, sync, backup and Java job with pause/resume/retry/cancel.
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
- **Left out for now:** admin tools, Chloe assistant, remote PCs/agents, guild
  forums, party lobby.

## Layout

```
src/
  index.css                 tokens, accents, surfaces, base styles
  App.tsx                   shell layout + page switch (+ ?open= deep links)
  data/types.ts, mock.ts    domain types and the mock world
  stores/
    nav.ts                  Route union, go/replace/back, #/hash initial route
    ui.ts                   prefs (persisted), palette, panels, modals, toasts
    app.ts                  builds, content, worlds, backups, sessions
    jobs.ts                 Activity jobs (tick, effects, retry)
    session.ts              launch → running → stop, logs, stats
    social.ts guilds.ts servers.ts
    engine.ts               simulated backend tick (swap for sidecar events)
  lib/                      format, compat (fits build?), hooks, actions, hotkeys
  components/
    ui/                     Button/HoldButton, kit (Card, Chip, Switch, Tabs,
                            Segmented, Slider…), Overlay (Modal, Drawer, Menu),
                            Charts (Sparkline, Bars, Ring, PingBars), Art (Cover)
    shell/                  TitleBar, Rail, SessionDock, Panels, CommandPalette,
                            GlobalModals, Toaster, OfflineBanner
    build/ servers/         shared domain pieces (PlayButton, ServerRow)
  pages/                    Play, Build, Store, Guilds, Servers, Friends, Settings
```

## Previewing

- Deep link a page: `http://localhost:1420/#/build/b-sky/content`,
  `#/store`, `#/guilds`, `#/friends/requests`, `#/settings/java`.
- Open an overlay on load: `?open=palette|activity|notifications|messages|
  new-build|join-guild|shortcuts|session|session-logs`.
- The command palette has "Preview offline mode" and theme switches.

## Wiring the backend later

Replace mock calls **inside stores** only. Contracts to borrow from v2:

- Sidecar + remote hosts: `cultforge/CONTEXT.md`
- Client bridge: `cultforge/src/lib/client.ts`
- Store / Modrinth: `cultforge/src/lib/modrinth.ts`
- `stores/engine.ts` becomes the sidecar event subscription (job progress,
  session logs/stats, server pings).

## Known lint warnings

`npm run lint` reports 0 errors and some React Compiler hints (setState in
effects for route→local state sync, `Date.now()` in render for mock times).
They are harmless with mock data; clean them up while wiring real data.
