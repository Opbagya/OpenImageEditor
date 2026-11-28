# OpenImageEditor

**Circle anything. Edit with your own AI.**

OpenImageEditor is a local-first, open-source AI image studio. Circle the exact object you want to change, drop reference photos onto the canvas as `@image1`, and edit using your own API keys or local coding agents — with zero subscriptions.

[Open Web App](https://openimageeditor.onkars.workers.dev/studio/) · [Website & Installers](https://openimageeditor.onkars.workers.dev)

<img src="website/images/v2/demo-circle-sunglasses.jpg" alt="OpenImageEditor live demo — circle sunglasses to swap to Ray-Ban aviators" width="760" />

---

## Features

### 1. Circle-to-Edit & 100% Face Preservation
Draw a Circle, Rectangle, Lasso, or Pencil stroke around the exact region you want changed. OpenImageEditor enforces strict identity and facial-structure preservation so faces and unedited pixels stay untouched.

| Before (Circle & Prompt) | After (Ray-Ban Aviators, Face Preserved) |
| --- | --- |
| <img src="website/images/v2/demo-circle-sunglasses.jpg" alt="Circle sunglasses and prompt" width="380" /> | <img src="website/images/v2/demo-aviators-result.jpg" alt="Ray-Ban aviators result with preserved face" width="380" /> |

### 2. Smart Object Scan & One-Click Swap
Click **Smart Scan** on the left tool rail to detect people, glasses, cars, and objects automatically. Select any detected element to move, remove, or swap it cleanly.

| Smart Object Scan | Swapped Result |
| --- | --- |
| <img src="website/images/v2/demo-smart-scan.jpg" alt="Smart object scan detecting elements" width="380" /> | <img src="website/images/v2/demo-urus-result.jpg" alt="Detected car swapped into a black Lamborghini Urus" width="380" /> |

### 3. Drop `@image1` Layers & Live Web Inspiration
Open **Pinterest**, **Google Images**, or **Pexels** directly from the prompt bar, drag photos onto your canvas as `@image1` / `@image2`, or flatten them offline.

<img src="website/images/feature-attach.webp" alt="Drop @image1 onto canvas" width="680" />

### 4. Local Coding Agents & Sealed BYOK Vault
Use **Antigravity**, **Claude Code**, **OpenAI Codex CLI**, or **OpenCode** directly inside the editor — edits push live to your canvas via WebSocket. Or connect your own **Google Gemini**, **OpenAI**, **Anthropic**, or custom endpoint; keys stay encrypted with **AES-256-GCM** in `~/.openimageeditor/vault.json`.

<img src="website/images/feature-agents.webp" alt="Coding Agents panel" width="680" />
<img src="website/images/feature-byok.webp" alt="Encrypted BYOK Vault" width="680" />

### 5. Offline Tools & Mobile Home Screen App
Crop, rotate, adjust colors, add text layers, compare before/after, and export to PNG, JPEG, WebP, TIFF, BMP, SVG, and ICO up to 4K completely offline. Install on **iOS** or **Android** straight from the browser.

<img src="website/images/feature-mobile.webp" alt="Mobile PWA layout" width="260" />

---

## Install

### Mac (1-Line Terminal Install — Zero Gatekeeper Popups)
Installs `OpenImageEditor.app` into `/Applications`, registers it in Spotlight (`Cmd + Space`), and launches the studio:
```bash
curl -fsSL https://openimageeditor.onkars.workers.dev/install.sh | bash
```

### Windows (PowerShell)
Installs to `%LOCALAPPDATA%\OpenImageEditor`, adds a Desktop shortcut, and launches:
```powershell
irm https://openimageeditor.onkars.workers.dev/install.ps1 | iex
```

### Run via npx
```bash
npx -y github:Opbagya/OpenImageEditor open .
```
