# OpenImageEditor

**Stop prompting and praying. Circle what you want to change, drop `@image1` onto the canvas, and edit with any coding agent or AI key — free and open source.**

🌐 **[Try Live Web App](https://openimageeditor.onkars.workers.dev/studio/)** · **[Website & Downloads (Mac / Windows / Offline)](https://openimageeditor.onkars.workers.dev)**

![OpenImageEditor Studio](website/images/hero-studio.webp)

---

## Why OpenImageEditor?

### 1. ChatGPT & Gemini make you "type and pray." OpenImageEditor lets you target and edit.
When you upload a photo to ChatGPT or Gemini and type *"change the scarf"* or *"put these glasses on me"*, you have no way to point at the exact area — so the AI often regenerates the whole face, lighting, or background.

**How OpenImageEditor solves it:**
- **Circle, Box, or Lasso what to change:** Draw right over the exact spot on your photo. Everything outside your selection stays untouched.

![Circle anything with Pencil](website/images/feature-pencil.webp)

- **Drop reference photos right onto the canvas (`@image1`, `@image2`):** Drag any image onto your photo, position/resize it where it belongs, and type `@image1` in your prompt.

![Drop and position @image1](website/images/feature-attach.webp)

---

### 2. Use ANY coding agent or AI key — no lock-in
ChatGPT locks you into OpenAI. Gemini locks you into Google. Claude locks you into Anthropic.

**How OpenImageEditor solves it:**
- **Use your Coding Agent (no API key needed):** Run one command locally and OpenImageEditor auto-detects **Antigravity, Claude Code, OpenCode, or Codex CLI** so you can type edits right inside the editor.

![Connect Coding Agents](website/images/feature-agents.webp)

- **Or Bring Your Own Key (BYOK):** Plug in your own Gemini, OpenAI, Claude, or custom endpoint key. Keys stay on your own device (`~/.openimageeditor/vault.json`, AES-256-GCM encrypted locally).

![Bring Your Own AI Keys](website/images/feature-byok.webp)

---

### 3. Built-in Offline Tools (no internet or API key needed)
One clean **Tools** drawer on the left keeps everyday edits fast and private without cluttering your screen:
- **Remove Background** — 1-click subject cutout with an **Erase / Restore brush** directly on the zoomed canvas.
- **Privacy Blur & Pixelate** — drag boxes over faces, passwords, or license plates.
- **Resize & Shrink** — social/passport presets or compress under `200 KB`, `500 KB`, or `1 MB`.
- **Format Converter** — convert offline between PNG, JPEG, WebP, PDF, ICO, AVIF, TIFF, BMP, and SVG.
- **Strip GPS & Camera Info** — inspect and wipe hidden EXIF/GPS location tags before sharing.
- **Remove Watermark** — brush over corner logos or date stamps to erase them cleanly.

Built cleanly for both **desktop** and **mobile (iOS & Android)**:

![Mobile Layout](website/images/feature-mobile.webp)

---

## Quick Start

**Run locally (Mac, Windows, Linux):**
```bash
npx -y github:Opbagya/OpenImageEditor open .
```
Or download the ready-to-run app for **macOS**, **Windows**, or **Offline Web App** from [openimageeditor.onkars.workers.dev](https://openimageeditor.onkars.workers.dev/#downloads).
