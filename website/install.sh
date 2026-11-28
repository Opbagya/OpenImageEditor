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

echo "Installing to $DEST/OpenImageEditor.app..."
rm -rf "$DEST/OpenImageEditor.app"
cp -R "$TMP_DIR/extract/OpenImageEditor.app" "$DEST/OpenImageEditor.app"
xattr -cr "$DEST/OpenImageEditor.app" 2>/dev/null || true

echo "Launching OpenImageEditor..."
open "$DEST/OpenImageEditor.app"
echo "Done! OpenImageEditor is installed in $DEST."
