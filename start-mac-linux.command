#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -d "dist" ] && [ -f "package.json" ]; then
  if [ ! -d "node_modules" ]; then
    npm install --no-audit --no-fund
  fi
  npm run build
fi
node bin/openimageeditor.mjs open .
