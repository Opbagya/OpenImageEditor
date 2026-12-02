#!/usr/bin/env bash
set -euo pipefail

URL="https://openimageeditor.onkars.workers.dev/downloads/OpenImageEditor-mac-arm64.zip"
TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

echo "Downloading OpenImageEditor for Mac..."
curl -fsSL "$URL" -o "$TMP_DIR/oie.zip"

echo "Extracting..."
unzip -q "$TMP_DIR/oie.zip" -d "$TMP_DIR/extract"

DEST="/Applications"
if [ ! -w "$DEST" ]; then
  DEST="$HOME/Applications"
  mkdir -p "$DEST"
fi

# Remove any older copy in ~/Applications or /Applications so Spotlight/Finder shows the fresh app with its icon
rm -rf "$HOME/Applications/OpenImageEditor.app" 2>/dev/null || true
rm -rf "$DEST/OpenImageEditor.app"

echo "Installing to $DEST/OpenImageEditor.app..."
cp -R "$TMP_DIR/extract/OpenImageEditor.app" "$DEST/OpenImageEditor.app"
xattr -cr "$DEST/OpenImageEditor.app" 2>/dev/null || true
touch "$DEST/OpenImageEditor.app"

# Stop any older background OpenImageEditor server so the updated version launches cleanly
launchctl unload "$HOME/Library/LaunchAgents/org.openimageeditor.server.plist" >/dev/null 2>&1 || true
pkill -f "openimageeditor.mjs" 2>/dev/null || true

# Auto-connect local Coding Agents (Antigravity, Claude Code, Codex, OpenCode)
NODE_BIN="$(command -v node || true)"
if [ -n "$NODE_BIN" ]; then
  echo "Connecting local Coding Agents..."
  "$NODE_BIN" "$DEST/OpenImageEditor.app/Contents/Resources/bin/openimageeditor.mjs" install-skill >/dev/null 2>&1 || true
fi

# Register with macOS LaunchServices & Spotlight so it appears immediately in Finder, Launchpad, and Cmd+Space
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$DEST/OpenImageEditor.app" 2>/dev/null || true
mdimport "$DEST/OpenImageEditor.app" 2>/dev/null || true

echo "Launching OpenImageEditor..."
open "$DEST/OpenImageEditor.app"
echo "Done! OpenImageEditor is installed in $DEST and ready in Spotlight (Cmd+Space)."
