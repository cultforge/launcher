# CultForge Gen3 — Context

UI-first rewrite of the CultForge launcher. Sibling of
`G:\CultForge\library\Launcher\cultforge` (v2).

## Intent

- **Target:** launcher UI only for now (shell, pages, theme, icons, motion).
- **Not yet:** Tauri native shell, Python sidecar (`client.py`), Modrinth/install
  pipelines, auth, guild APIs, downloads.
- **Visual rule:** Gen3 is a full overhaul. Do **not** port `cultkit.css`, v2
  themes, HeroUI skins, or Phosphor icon sets. Tokens, type, and icons start
  fresh here.

## Stack (current)

| Layer | Choice |
|--------|--------|
| App | React 19 + TypeScript + Vite |
| Style | Tailwind 4 + `src/styles/tokens.css` |
| State | Zustand (nav only so far) |
| Icons | lucide-react via `src/nav.ts` (temporary; replace later) |
| Desktop | Tauri 2 (`src-tauri`, id `com.cultforge.gen3`) |

**Run desktop UI:** `npm run desktop` → Tauri window (Vite on :1420 under the hood)

Sidecar / native feature commands are still deferred; this is a thin window shell for UI work.

## Source of truth for later features

When wiring behavior, borrow **logic and API contracts** from v2, not layout:

- Sidecar + remote hosts: `cultforge/CONTEXT.md`
- Client bridge patterns: `cultforge/src/lib/client.ts`
- Store / Modrinth: `cultforge/src/lib/modrinth.ts`
- Nav domains (Home, Builds, Guilds, Store, Mods, Servers, Settings) match v2
  product areas so features can land without reshuffling routes.

## Where to work

```
src/
  styles/tokens.css     ← change the look here first
  components/shell/     ← chrome (title bar, sidenav)
  components/ui/        ← small reusable UI primitives
  pages/                ← one page per primary route (blank canvases)
  stores/navigation.ts  ← active route
  nav.ts                ← labels + temporary icons
```

## Out of scope until UI stabilizes

- `src-tauri/`, sidecar, `requirements.txt`
- Auth splash / lobby music / deep links
- Copying v2 `components/frags/**` layouts
