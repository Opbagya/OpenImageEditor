# OpenImageEditor

A clean, free, offline-first photo editor that keeps your photos on your own device — with built-in offline tools, your own AI keys, or your local coding agent.

🌐 **Website & Live Web App:** https://openimageeditor.onkars.workers.dev

---

## Why OpenImageEditor? (The Problems It Solves)

### 1. "I just want to remove a background, blur a password, or shrink a photo under 500 KB without uploading it to 5 sketchy websites."
**How OpenImageEditor solves it:**
Click one **Tools** button and everything runs **100% offline inside your browser** (no internet, no API key, no server uploads):
- **Background Remover + Touch-up Brush** — 1-click subject cutout with Erase/Restore brush and size slider.
- **Privacy Blur & Pixelate** — drag boxes over faces, passwords, or license plates before sharing.
- **Resize & Shrink** — social/passport presets or compress automatically under `200 KB` / `500 KB` / `1 MB`.
- **Format Converter** — convert between PNG, JPEG, WebP, PDF, ICO, AVIF, TIFF, BMP, and SVG.
- **Strip GPS & Camera Info** — check if a phone photo hides your GPS location or camera model, and wipe it clean.
- **Remove Watermark** — brush over corner logos or text watermarks to erase them cleanly offline.

### 2. "Photoshop is overwhelming, and AI websites ruin the whole photo when I only wanted to fix one thing."
**How OpenImageEditor solves it:**
- **Circle what to change:** Draw with Pencil, Box, Circle, or Lasso around the exact area you want edited — the rest of your photo stays untouched.
- **Drop reference photos (`@image1`):** Drag a photo straight onto the canvas and mention `@image1` in your prompt.
- **Zero clutter:** Essentials like `Crop`, `Adjust`, `Compare`, `Text`, and `Tools` stay simple and out of your way.

### 3. "I don't want another monthly AI subscription."
**How OpenImageEditor solves it:**
- **Use a Coding Agent (no API key needed):** Run once locally and OpenImageEditor auto-detects **Antigravity**, **Claude Code**, **OpenCode**, or **Codex CLI** so you can type edits right inside the editor.
- **Or Bring Your Own Key (BYOK):** Plug in your own Gemini, OpenAI, Claude, or custom endpoint key. Keys stay on your own device (`~/.openimageeditor/vault.json` encrypted with AES-256-GCM when running locally).

---

## Quick Start

**Run locally (Mac, Windows, Linux):**
```bash
npx -y github:Opbagya/OpenImageEditor open .
```
Or download the ready-to-run app for **macOS**, **Windows**, or **Offline Web App** from [openimageeditor.onkars.workers.dev](https://openimageeditor.onkars.workers.dev/#downloads).
