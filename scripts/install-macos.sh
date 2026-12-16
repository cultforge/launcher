#!/bin/bash
# Install or update CultForge on a Mac without Gatekeeper's "can't be opened" / "is damaged"
# prompt. The app has no Apple Developer ID signature yet, and macOS blocks such apps when a
# browser downloaded them; curl downloads are not quarantined.
#
#   curl -fsSL https://github.com/cultforge/launcher/releases/latest/download/install-macos.sh | bash
#
# CULTFORGE_APP_URL overrides the download (e.g. a specific release's CultForge.app.tar.gz).
set -euo pipefail

URL="${CULTFORGE_APP_URL:-https://github.com/cultforge/launcher/releases/latest/download/CultForge.app.tar.gz}"
die() { echo "CultForge install: $*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || die "this installer is for macOS."
# uname -m says x86_64 under Rosetta; hw.optional.arm64 is the real chip.
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] ||
  die "CultForge for Mac needs Apple silicon (M1 or newer). Intel Macs are not supported yet."

dest=/Applications
if [ ! -w "$dest" ]; then
  dest="$HOME/Applications"
  mkdir -p "$dest"
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo "Downloading $URL"
curl -fL --progress-bar "$URL" -o "$tmp/CultForge.app.tar.gz" ||
  die "download failed. The latest release may not have a Mac build yet; see https://github.com/cultforge/launcher/releases"
tar -xzf "$tmp/CultForge.app.tar.gz" -C "$tmp"
[ -d "$tmp/CultForge.app" ] || die "the download has no CultForge.app."

# Quit a running copy before replacing it (it would keep the old files open).
if pgrep -xq cultforge; then
  osascript -e 'tell application id "com.cultforge.app" to quit' >/dev/null 2>&1 || true
  sleep 2
fi
rm -rf "$dest/CultForge.app"
mv "$tmp/CultForge.app" "$dest/CultForge.app"
xattr -dr com.apple.quarantine "$dest/CultForge.app" 2>/dev/null || true

echo "Installed $dest/CultForge.app"
open "$dest/CultForge.app"
