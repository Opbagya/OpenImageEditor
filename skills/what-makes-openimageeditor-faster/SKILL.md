---
name: what-makes-openimageeditor-faster
description: Performance architecture & optimization guide for OpenImageEditor — why each image payload exists, API vs CLI bottlenecks, and how to keep edits fast without losing quality.
---

# What Makes OpenImageEditor Faster

Use this skill whenever optimizing, debugging latency, or modifying image payloads in **OpenImageEditor** (both API mode and local Coding Agent / CLI mode).

## 1. The 3 Canvas Images (What Each One Does)

| Image | What it is | Who needs it |
|---|---|---|
| **`baseImageDataUrl`** | Clean, untouched original canvas photo. | **Everyone.** Preserves exact facial structure, lighting, and background pixels. |
| **`annotatedDataUrl`** | Original photo with the translucent blue circle / `@image1` overlay drawn on top. | **Multimodal vision+image models** (Gemini, OpenAI Responses, Claude). Shows *visually* where the user circled without guessing coordinates. |
| **`maskDataUrl`** | Pure black (`#000`) & white (`#FFF`) stencil PNG (`white` = edit, `black` = keep). | **Pixel-mask inpainting APIs only** (e.g., Stable Diffusion / classic inpainting). **Redundant for Gemini**, because Gemini reads the visual `annotatedDataUrl` + text `%` bounds rather than applying a hard pixel stencil. |

## 2. Why Diffusion / Inpainting Models Use Black & White Masks

- **Pixel/Latent Math (Stable Diffusion, Flux Fill, OpenAI Edits):** During denoising, the sampler multiplies the noise/latent tensor by the binary mask at every step (`output = mask * generated + (1 - mask) * original_latent`). Black pixels (`0`) are mathematically frozen—they literally cannot change. That guarantees 100% untouched background pixels, not because the model is "smarter," but because the math locks those pixels.
- **Multimodal Models (Gemini Image Gen):** Gemini sees the image as vision tokens and regenerates the whole image in one pass. Sending a 3rd black-and-white mask PNG gives **zero** pixel-locking benefit and only adds upload size + extra vision tokens.

## 3. API-Mode Speed Rules

1. **Never send `maskDataUrl` to Gemini:** `base` + `annotated` + text bounds (`x, y, w, h %`) is all Gemini needs.
2. **Compress `@image` attachments too:** Never send raw 4K/12MP `dataUrl` attachments. Downscale attachments to `1024px` JPEG (`0.85` quality) before sending, matching `base` (`1280px` JPEG) and `annotated` (`896px` JPEG — visual pointer only).
3. **Skip `annotatedDataUrl` when there are no regions/overlays:** Prompt-only edits (e.g. *"Add a car behind me"*) should send **1 image** (`baseImageDataUrl` only).
4. **Model tiering:** Use `gemini-3.1-flash-lite-image` / `gemini-2.5-flash-image` for fast iteration; reserve `gemini-3-pro-image` for heavy final renders.
5. **Regional crop-and-composite (advanced):** For small circled edits, cropping a padded box around the region, editing just that crop, and feather-compositing back onto the full-res canvas keeps 4K sharpness outside the edit while cutting API payload size.

## 4. Coding Agent / CLI Mode Speed Rules (`server/server.mjs`)

1. **Persistent Warm Agent (`agy` `stream-json`):** `server/server.mjs` pre-warms a single `agy --dangerously-skip-permissions --disable-slash-commands --effort low --input-format stream-json --output-format stream-json -p ""` worker on server boot. Prompts are sent over `stdin` as NDJSON (`{"event":"user","message":{"role":"user","content":"..."}}`) with zero cold-start delay, auto-respawns on crash, recycles cleanly every 8 turns to avoid context bloat, and falls back to one-shot `spawn()` if busy/unavailable.
2. **Live Push (Zero Goodbye Wait):** `POST /api/agent/run` uses `liveEvents` (`EventEmitter`). The millisecond `POST /api/project/push-image` fires, the HTTP response resolves and updates the browser canvas immediately—instead of waiting 3–8s for the CLI agent to write its final summary and exit.
3. **Keep Prompts Detailed:** Never shorten `fullInstruction` or `buildCompositePrompt`—detailed spatial + face-preservation instructions are essential for output quality.
4. **Compact JPEG Snapshots & Cached Binary Lookup:** `resolveAgentBin()` caches CLI paths in `binCache`, `writeSnapshotPng()` writes `.jpg` (`current-canvas.jpg`, `annotated.jpg`) when given JPEG data URLs, and `mask.png` is skipped unless `maskDataUrl` is provided.
5. **Local Instant Pixel Engine (<0.3s):** Deterministic non-generative requests (e.g. `grayscale`, `black and white`, `sepia`, `invert`, `blur`, `sharpen`, `rotate 90/180/270`, `flip horizontal/vertical`, `brighten`, `darken`, `contrast`) with no `@image` attachments or circled regions run directly via `python3` + Pillow on-device without spawning a CLI agent or calling an external API.

