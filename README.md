# OpenImageEditor

OpenImageEditor is an offline-first, zero-server-cost AI image studio inspired by **Google Pics** and **OpenFilm**.

## Features
- **Google Pics Minimalist Canvas**: Centered stage, floating pill toolbar (`Undo`, `Redo`, `Zoom`, `Fit`, `Crop`, `Adjust`, `Compare`), floating contextual `"Describe changes... | Add"` popover, and bottom prompt bar.
- **Minimal Markup & Selection Tools**: Freehand pencil circling, rectangular box select, magic object selection, and text layers (`Select`, `Pencil`, `Box`, `Magic Object`, `Text`). Generates both a binary edit mask and a visual annotated guide for vision models.
- **`@image1`, `@image2` Smart Attachment Workflow**: Drag-and-drop or attach PNG/JPEG/WebP/HEIC/PSD/TIFF/SVG/AVIF/GIF/BMP/ICO images. They appear directly on the canvas with a dim highlight border to position & resize, auto-tagged `@image1`, `@image2`... in the bottom attachments bar with `@` autocomplete in prompts.
- **BYOK & External Coding Agents**: Connect **Google Gemini**, **OpenAI**, **Anthropic Claude**, or **Your own key** (any custom/OpenAI-compatible endpoint) — plus **Claude Code**, **OpenCode**, **Codex**, and **Antigravity** via local CLI + live WebSocket sync.
- **Cross-Platform (Windows, macOS, Linux, Android, iOS)**:
  - **Windows / macOS / Linux**: Double-click `start-windows.bat` or `start-mac-linux.command` (or run `npm start`).
  - **Android / iOS**: Install as an offline PWA via *Add to Home Screen* OR run `node bin/openimageeditor.mjs open --lan` on your PC and connect securely from your phone using the generated 6-digit PIN.

## Security Model
- Zero OpenImageEditor cloud servers (`$0` server cost).
- Keys stay in `~/.openimageeditor/vault.json` (`0600`), sealed with AES-256-GCM (optional custom passphrase lock), and are **never echoed back to the browser UI** or placed inside project workspaces.
- Server listens strictly on `127.0.0.1` by default and validates `Host` headers against DNS rebinding.
