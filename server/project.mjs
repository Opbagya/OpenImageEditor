import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const STUDIO_SKILL_MD = `---
name: openimageeditor
description: Open OpenImageEditor Studio, edit images, attach reference layers (@image1, @image2), read circled pencil masks, and push live updates to the canvas.
---

# OpenImageEditor Agent Skill

You are connected to **OpenImageEditor**, a local-first image studio inspired by Google Pics & OpenFilm.
API keys live safely inside the user's sealed vault (\`~/.openimageeditor/vault.json\`) and are NEVER placed inside project folders.

## Commands (run inside project folder)
Use \`npx -y github:Opbagya/OpenImageEditor\` (or \`openimageeditor\` if installed globally):
- \`npx -y github:Opbagya/OpenImageEditor open [folder]\` — start OpenImageEditor Studio locally.
- \`npx -y github:Opbagya/OpenImageEditor status [folder]\` — inspect current canvas image, dimensions, \`@image1..N\` attachments, circled pencil/shape selections, and pending edit queue.
- \`npx -y github:Opbagya/OpenImageEditor look [folder]\` — export the current canvas (\`current-canvas.png\` or \`current-canvas.jpg\`) + annotated overlay into \`.openimageeditor/exports/\` so you can inspect them visually.
- \`npx -y github:Opbagya/OpenImageEditor attach <file>\` — attach an image as \`@imageN\` on the canvas.
- \`npx -y github:Opbagya/OpenImageEditor edit --prompt "<instruction>" [--mask mask.png]\` — run an AI edit using the user's active BYOK provider (no raw API keys exposed to you).
- \`npx -y github:Opbagya/OpenImageEditor push-image <file> --label "Agent Edit"\` — commit a new image version (from Python/Pillow, Sharp, ImageMagick, or SVG) directly into Studio's live canvas & history.
- \`npx -y github:Opbagya/OpenImageEditor push-svg '<svg>...</svg>'\` — add a crisp vector/SVG overlay onto the live canvas.

## Rules
1. Only edit the circled/selected region or referenced \`@imageN\` attachments unless asked for a full-image regeneration.
2. Check \`.openimageeditor/exports/\` (the file may be \`current-canvas.jpg\` or \`current-canvas.png\`) and run \`status\` before making changes.
3. Never ask the user to paste API keys into chat—direct them to Studio → Settings → AI Keys.
`;

export function projectDirFor(rootDir) {
  return resolve(rootDir || process.cwd());
}

export function stateDirFor(rootDir) {
  return join(projectDirFor(rootDir), '.openimageeditor');
}

export function stateFileFor(rootDir) {
  return join(stateDirFor(rootDir), 'project.json');
}

export function defaultProjectState(name = 'Untitled image') {
  return {
    id: randomUUID(),
    name,
    updatedAt: Date.now(),
    canvasWidth: 1024,
    canvasHeight: 1024,
    baseImageDataUrl: null,
    attachments: [],
    regions: [],
    textLayers: [],
    queue: [],
    history: [],
    historyIndex: -1,
    adjustments: {
      brightness: 100,
      contrast: 100,
      saturate: 100,
      warmth: 0,
      blur: 0,
      grayscale: 0,
      sepia: 0
    }
  };
}

async function writeAtomic(filePath, data) {
  await mkdir(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  await writeFile(tmp, data, 'utf8');
  await rename(tmp, filePath);
}

export async function installGlobalSkill() {
  const globalSkillPath = join(homedir(), '.agents', 'skills', 'openimageeditor', 'SKILL.md');
  await writeAtomic(globalSkillPath, STUDIO_SKILL_MD);
  return globalSkillPath;
}

export async function ensureAgentFiles(rootDir) {
  const dir = stateDirFor(rootDir);
  await mkdir(join(dir, 'exports'), { recursive: true });
  await writeAtomic(join(dir, 'SKILL.md'), STUDIO_SKILL_MD);
  await installGlobalSkill().catch(() => {});
}

export async function loadProjectState(rootDir) {
  await ensureAgentFiles(rootDir);
  const file = stateFileFor(rootDir);
  try {
    const raw = await readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch {
    const initial = defaultProjectState();
    await writeAtomic(file, JSON.stringify(initial, null, 2));
    return initial;
  }
}

export async function saveProjectState(rootDir, nextState) {
  await ensureAgentFiles(rootDir);
  const merged = {
    ...defaultProjectState(),
    ...nextState,
    updatedAt: Date.now()
  };
  await writeAtomic(stateFileFor(rootDir), JSON.stringify(merged, null, 2));
  return merged;
}

export async function writeSnapshotPng(rootDir, name, dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1].includes('png') ? 'png' : match[1].includes('jpeg') ? 'jpg' : 'png';
  const dir = join(stateDirFor(rootDir), 'exports');
  await mkdir(dir, { recursive: true });
  const out = join(dir, `${name}.${ext}`);
  await writeFile(out, Buffer.from(match[2], 'base64'));
  return out;
}
