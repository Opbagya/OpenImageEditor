#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -d "node_modules" ]; then
  npm install --no-audit --no-fund
fi
if [ ! -d "dist" ]; then
  npm run build
fi
node bin/openimageeditor.mjs open .
