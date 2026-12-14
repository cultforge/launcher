# CultForge Gen3

Ground-up redesign of the CultForge launcher: an OLED-black, keyboard-first
desktop UI built on React, Tailwind and Tauri. The full interface runs today on
mock data; the native sidecar and APIs from v2 (`../cultforge`) get wired in
behind the stores later.

## Quick start

```bash
npm install
npm run desktop
```

Opens the **Tauri desktop window** (Vite is started automatically for HMR).

```bash
npm run dev           # browser-only Vite on http://127.0.0.1:8892
npm run build         # type-check + production bundle
npm run build:desktop # Tauri installer / binary
npm run lint
```

## Find your way around

- **Play** — your builds, the selected build's hero, and widgets (week,
  friends, next event, updates, guild pulse, system).
- **Build page** — Overview, Content, Worlds, Settings, Backups.
- **Store** — installs into a target build, hides what doesn't fit, shows
  the dependency plan first.
- **Guilds**, **Servers**, **Friends**, **Settings**.
- **Ctrl+K** does almost everything; press **?** for every shortcut.

## Working on the UI

1. Tokens, accents and surfaces: `src/index.css`
2. Shared pieces: `src/components/ui/`, app chrome: `src/components/shell/`
3. Pages: `src/pages/`; data and actions: `src/stores/` (mock data in
   `src/data/mock.ts`)
4. Open any page directly with a hash, e.g. `#/build/b-sky/content`

See [CONTEXT.md](./CONTEXT.md) for the design decisions and how Gen3 relates
to v2.
