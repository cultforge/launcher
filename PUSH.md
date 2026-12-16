# PUSH.md: CultForge launcher (Gen3)

For coding agents (Cursor, Claude, ...) and the maintainer. Read it before you commit, push or tag.
The cross-project index is `G:\CultForge\PUSH.md`; the deploy checklist is
`G:\CultForge\DEPLOY-2026-12-14.md` (section 5 has the version matrix and rollout order).

## What it is

The CultForge desktop launcher, Gen3 `3.1.4`: Tauri 2 (Rust, `src-tauri/`) + React/Vite (`src/`)
+ a Python helper frozen with Nuitka (`sidecar/` -> `src-tauri/resources/client[.exe]`).
It replaces v2 (`2.4.5`), which updates itself to 3.0.0 through the signed updater feed.

| | |
|---|---|
| Live repo on glitch | `G:\CultForge\library\Launcher\cultforge_gen3`, branch `main` (no remote yet) |
| GitHub | `https://github.com/cultforge/launcher.git`, branch `main` (today it holds v2, tags `v2.4.0`..`v2.4.5`) |
| v2 repo on glitch | `G:\CultForge\library\Launcher\cultforge` (`origin` = cultforge/launcher). Read only. |
| Version | `3.1.4`, in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` (all three) |

Work happens on branches merged into `main` of the live repo (for this release: `compat` with
this file and the workflow change). The release **must** come out of `cultforge/launcher`: the
updater feed, `api.cultforge.com/v1/launcher/latest`, the website and the app's releases page
all read that repo.

## First push of Gen3 onto cultforge/launcher (once)

Gen3's history is unrelated to v2's. Keep v2's history and don't force-push:

```powershell
cd G:\CultForge\library\Launcher\cultforge_gen3
git status --short                      # only `?? patch_nodes/` may show; never add it
git remote add origin https://github.com/cultforge/launcher.git
git fetch origin
git merge --allow-unrelated-histories -s ours origin/main -m "CultForge Gen3 3.0.0 replaces v2 on main"
git checkout origin/main -- licenses.md # CI and the website read licenses.md from main
git commit -m "Keep licenses.md from v2"
git push origin main
```

`-s ours` keeps Gen3's files exactly and drops v2's (including v2's workflows). The CI legal step
falls back to `public/licenses.md` if `licenses.md` is ever missing from `main`.

## Commit / never commit

Commit: `src/`, `src-tauri/` (except `target/`, `gen/`), `sidecar/` sources, `scripts/`,
`public/`, `.github/`, `package.json`, `package-lock.json`, `src-tauri/Cargo.lock`, docs.

Never commit:

- `patch_nodes/` (untracked on purpose), `mock/`, `_removed-mock-*`
- `node_modules/`, `dist/`, `dist-*/`, `dist-release/`, `src-tauri/target/`, `src-tauri/gen/`
- `.venv-sidecar/`, `dist-sidecar/`, `__pycache__/`
- the frozen helper and companions in `src-tauri/resources/` (`client.exe`, `ctfgbroker.exe`,
  `scanner.exe` and their non-Windows builds): CI builds/fetches them
- `.env`, `*.local`, any updater signing key (`*.key`), tokens

## Pre-push checks

```powershell
cd G:\CultForge\library\Launcher\cultforge_gen3
npm ci
npx tsc -b
npm run lint                            # oxlint: warnings OK, errors not
npm test                                # node --test scripts/*.test.mjs
npx vite build --outDir ../dist-check   # outside the repo
python sidecar/test_client.py           # if sidecar/ changed (CI runs it anyway)
git status --short                      # nothing from the never-commit list
```

## Version and tag

1. Set the same version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`
   (then `cargo update -p cultforge-gen3 --manifest-path src-tauri/Cargo.toml` or a build, so
   `Cargo.lock` follows). Commit.
2. Push `main`, then the tag:

```powershell
git push origin main
git tag -a v3.0.0 -m "CultForge 3.0.0"
git push origin v3.0.0
```

Never move or reuse a pushed tag; ship `v3.0.1` instead.

## What the tag triggers

`.github/workflows/desktop.yml` on `push: tags: v*`:

1. `check`: tag must equal `v` + the version in all three files; `npm ci`, `tsc -b`, oxlint,
   `npm test`, `sidecar/test_client.py`. Every build waits for it.
2. `build` on `windows-latest`, `macos-15` (Apple silicon), `ubuntu-22.04`: helper test + Nuitka
   freeze, companions, `tauri build --config src-tauri/tauri.updater.conf.json` (signed updater
   artifacts). A tag build without `TAURI_SIGNING_PRIVATE_KEY` fails.
3. Each build creates the GitHub release `vX.Y.Z` if missing (**marked Latest**) and uploads the
   installers and `.sig` files.
4. `latest-json`: builds `latest.json` from the signed assets and uploads it. It refuses without
   a signed Windows MSI. `windows-x86_64` = MSI (what v2's MSI installs update from),
   `windows-x86_64-nsis` = NSIS.

`workflow_dispatch` builds without publishing, unless given a `tag` (macOS-only, see "macOS" below).

**Secrets (repository, by name):** `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
(the same key as v2: the pubkey in `tauri.conf.json` must not change, or v2 can't update).
`GITHUB_TOKEN` is automatic. Optional: `SITE_DISPATCH_TOKEN` if you add the site rebuild step
from the site README.

After the run, on GitHub: **v3.0.0 must be the Latest release**. If a `broker-v*` or `client-v*`
release becomes Latest, the updater feed (`releases/latest/download/latest.json`) and
`/v1/launcher/latest` break.

## macOS

**Release without macOS.** GitHub sometimes never assigns a macOS runner and cancels the job
(3.1.1 and 3.1.3 shipped without it). Windows, Linux and `latest.json` still publish; the feed
just has no `darwin-aarch64`, so Macs stay on their version. Add macOS to that release later:

```powershell
gh workflow run desktop.yml -R cultforge/launcher -f tag=v3.1.5                    # macos-15
gh workflow run desktop.yml -R cultforge/launcher -f tag=v3.1.5 -f macos_runner=macos-14
```

It builds only macOS from the tag (with this branch's workflow), uploads `CultForge.app.tar.gz`
(+ `.sig`) and the `.dmg`, then rebuilds `latest.json` from all of the release's signed assets
(Windows/Linux stay) and uploads `install-macos.sh`. It never creates a release. Only Apple
silicon is built; Intel Macs are not supported.

**Signing today: ad-hoc.** `tauri.macos.conf.json` has `signingIdentity: "-"` and CI signs the
helper and scanner in `resources/` first, then checks the app with
`codesign --verify --deep --strict` (fails the job) and prints `spctl -a -vv` (rejected, expected).
What users see:

- Installed with the script: opens normally (curl downloads aren't quarantined).
  `curl -fsSL https://github.com/cultforge/launcher/releases/latest/download/install-macos.sh | bash`
- From the `.dmg` in a browser: macOS says Apple could not verify CultForge (not "damaged" any
  more). Fix once: System Settings > Privacy & Security > Open Anyway, or
  `xattr -cr /Applications/CultForge.app`.
- Updates through the app's updater are not quarantined.

**Proper Developer ID signing + notarization** (no prompt at all):

1. Join the Apple Developer Program (99 USD/year, Organization needs a D-U-N-S number).
2. Create a "Developer ID Application" certificate, export it with its key from Keychain
   Access as `.p12` with a password.
3. Create an app-specific password at account.apple.com for the Apple ID.
4. Repository secrets (all six; with only some set the mac build fails or isn't notarized):
   `APPLE_CERTIFICATE` (`base64 -i cert.p12`), `APPLE_CERTIFICATE_PASSWORD`,
   `APPLE_SIGNING_IDENTITY` (e.g. `Developer ID Application: CultForge Ltd (TEAMID)`),
   `APPLE_ID`, `APPLE_PASSWORD` (the app-specific password), `APPLE_TEAM_ID`.

The workflow then signs `resources/` binaries with that identity (hardened runtime + timestamp)
and Tauri signs, notarizes and staples the app. Not tried yet: check the first notarized build
on a Mac (`spctl -a -vv` should say `accepted, source=Notarized Developer ID`), and that the
helper still starts (it is a Nuitka onefile that unpacks itself).

## Rollout order

API bundles, then CultAgent 0.2.4, then this tag. Full order: `G:\CultForge\PUSH.md` and
`G:\CultForge\DEPLOY-2026-12-14.md` section 5.

Smoke: install v2.4.5, check for updates, it offers 3.0.0 and installs over it (same install,
not side by side).

## Rollback

- Mark `v2.4.5` Latest again and delete `latest.json` from the v3.0.0 release. v2 clients that
  haven't updated stay on v2; 3.0.0 installs stay until reinstalled (the updater never downgrades).
- Bad code on `main`: `git revert <commit>` and push. Never force-push `main`.
