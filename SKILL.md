---
name: openimageeditor
description: Control OpenImageEditor Studio locally — inspect active images, @image1..N reference placements, circled pencil masks, edit queues, and push edits back live with zero exposed API keys.
---

# OpenImageEditor Skill

OpenImageEditor is a local-first, offline-capable image studio inspired by Google Pics and OpenFilm.

## Quick Commands
- `npx openimageeditor open [folder]` — starts Studio on `127.0.0.1` (`--lan` adds mobile Wi-Fi access with a 6-digit PIN).
- `npx openimageeditor status` — prints JSON of active image dimensions, `@image1..N` attachments with canvas coordinates, circled/highlighted regions, and edit queue.
- `npx openimageeditor look` — exports `.openimageeditor/exports/current-canvas.png` so you can inspect the image visually.
- `npx openimageeditor attach <file>` — attaches an image onto the canvas as `@imageN`.
- `npx openimageeditor push-image <file> --label "Agent Edit"` — commits a modified image into Studio's live canvas & history over WebSocket.
- `npx openimageeditor edit --prompt "<text>" [--provider google|openai|anthropic|fal|openrouter|local]` — executes an AI edit through the user's sealed local BYOK vault without exposing raw keys to the agent.
