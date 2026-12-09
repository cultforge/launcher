# CultForge Gen3

Fresh UI rewrite of the CultForge launcher. This repo starts **UI-only** —
new theme, shell, and pages. Native shell + sidecar features come later from
the v2 codebase at `../cultforge`.

## Quick start

```bash
npm install
npm run desktop
```

Opens the **Tauri desktop window** (Vite is started automatically for HMR).

```bash
npm run dev:web       # browser-only Vite (optional)
npm run build         # frontend production bundle
npm run build:desktop # Tauri installer / binary
npm run lint
```

## Working on the UI

1. Tune the look in `src/styles/tokens.css`
2. Build chrome in `src/components/shell/`
3. Fill pages under `src/pages/` (each has a placeholder canvas)
4. Keep icons centralized in `src/nav.ts` until the new icon set lands

See [CONTEXT.md](./CONTEXT.md) for how Gen3 relates to v2.
