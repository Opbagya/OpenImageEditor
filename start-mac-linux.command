#!/usr/bin/env bash
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls $HOME/.nvm/versions/node 2>/dev/null | tail -n 1)/bin:$PATH"
cd "$(dirname "$0")"

if command -v node >/dev/null 2>&1; then
  node bin/openimageeditor.mjs open .
elif [ -f "dist/index.html" ]; then
  open "dist/index.html"
elif [ -f "studio/index.html" ]; then
  open "studio/index.html"
else
  open "https://openimageeditor.onkars.workers.dev/studio/"
fi
