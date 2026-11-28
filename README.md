# OpenImageEditor

**The agentic image editor — built for an agentic world.**

OpenImageEditor is a local-first, open-source agentic image studio. Circle the exact object you want to change, drop reference photos onto the canvas as `@image1`, and let coding agents (Antigravity, Claude Code, Codex, OpenCode) or your own AI keys edit live — with zero subscriptions and 100% face preservation.

[Open Web App](https://openimageeditor.onkars.workers.dev/studio/) · [Website & Installers](https://openimageeditor.onkars.workers.dev)

![OpenImageEditor live demo — circle sunglasses to swap to Ray-Ban aviators](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/v2/demo-circle-sunglasses.jpg)

---

## Features

### 1. Circle-to-Edit & 100% Face Preservation
Draw a Circle, Rectangle, Lasso, or Pencil stroke around the exact region you want changed. OpenImageEditor enforces strict identity and facial-structure preservation so faces and unedited pixels stay untouched.

| Before (Circle & Prompt) | After (Ray-Ban Aviators, Face Preserved) |
| --- | --- |
| ![Circle sunglasses and prompt](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/v2/demo-circle-sunglasses.jpg) | ![Ray-Ban aviators result with preserved face](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/v2/demo-aviators-result.jpg) |

### 2. Smart Object Scan & One-Click Swap
Click **Smart Scan** on the left tool rail to detect people, glasses, cars, and objects automatically. Select any detected element to move, remove, or swap it cleanly.

| Smart Object Scan | Swapped Result |
| --- | --- |
| ![Smart object scan detecting elements](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/v2/demo-smart-scan.jpg) | ![Detected car swapped into a black Lamborghini Urus](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/v2/demo-urus-result.jpg) |

### 3. Auto-numbered `@image1, @image2, @image3` & Live Web Inspiration
Drop as many reference images as you want from **Pinterest**, **Google Images**, or **Pexels** straight onto your canvas. OpenImageEditor automatically tags them serially as `@image1`, `@image2`, `@image3` — so you never have to describe an image from scratch. Just type `place @image1 on the jacket` or `match @image2`.

![Drop @image1 from Pinterest onto canvas](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/v2/demo-pinterest-attach.jpg)

### 4. Local Coding Agents & Sealed BYOK Vault
Use **Antigravity**, **Claude Code**, **OpenAI Codex CLI**, or **OpenCode** directly inside the editor — edits push live to your canvas via WebSocket. Or connect your own **Google Gemini**, **OpenAI**, **Anthropic**, or custom endpoint; keys stay encrypted with **AES-256-GCM** in `~/.openimageeditor/vault.json`.

![Coding Agents panel](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/feature-agents.webp)

![Encrypted BYOK Vault](https://raw.githubusercontent.com/Opbagya/OpenImageEditor/main/website/images/feature-byok.webp)

---

## Install

### macOS (Terminal)
Installs `OpenImageEditor.app` into `/Applications`, registers it in Spotlight (`Cmd + Space`), and launches the studio:
```bash
curl -fsSL https://openimageeditor.onkars.workers.dev/install.sh | bash
```

### Windows (Command Prompt or PowerShell)
Installs to `%LOCALAPPDATA%\OpenImageEditor`, adds a Desktop shortcut, and launches:
```bat
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://openimageeditor.onkars.workers.dev/install.ps1 | iex"
```

### Run via npx
```bash
npx -y github:Opbagya/OpenImageEditor open .
```
