#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { startStudioServer } from '../server/server.mjs';
import { loadProjectState, saveProjectState, writeSnapshotPng, installGlobalSkill } from '../server/project.mjs';
import { runImageEditJob } from '../server/providers.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'help';

function getFlag(name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] || '';
}

function hasFlag(name) {
  return args.includes(name);
}

function openBrowser(url) {
  if (process.platform === 'darwin') {
    execFile('open', [url], () => {});
  } else if (process.platform === 'win32') {
    execFile('cmd', ['/c', 'start', '', url], () => {});
  } else {
    execFile('xdg-open', [url], () => {});
  }
}

function mimeFromFile(file) {
  const ext = extname(file).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

async function fileToDataUrl(filePath) {
  const buf = await readFile(resolve(filePath));
  return `data:${mimeFromFile(filePath)};base64,${buf.toString('base64')}`;
}

async function main() {
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(`OpenImageEditor CLI — offline-first, BYOK & coding-agent image studio

Commands:
  openimageeditor open [folder] [--port 4319] [--lan] [--no-browser]
      Start local OpenImageEditor Studio on 127.0.0.1 (or --lan for Android/iOS Wi-Fi pairing)

  openimageeditor status [folder]
      Print active canvas, @image1..N attachments, circled regions, and edit queue

  openimageeditor look [folder]
      Export current canvas to .openimageeditor/exports/current-canvas.png and print paths

  openimageeditor attach <image-file>
      Attach an image from disk as the next @imageN reference on the canvas

  openimageeditor push-image <image-file> [--label "Agent Edit"] [--server http://127.0.0.1:4319]
      Push an edited image from your coding agent into Studio's live canvas & history

  openimageeditor edit --prompt "<instruction>" [--provider google|openai|anthropic|fal|openrouter|local]
      Run an AI edit through your sealed local BYOK vault without exposing keys
`);
    return;
  }

  if (cmd === 'install-skill') {
    const p = await installGlobalSkill();
    console.log(`Installed global OpenImageEditor skill at ${p}`);
    return;
  }

  if (cmd === 'open') {
    process.on('uncaughtException', (err) => {
      console.error('Studio server uncaughtException:', err?.message || err);
    });
    process.on('unhandledRejection', (reason) => {
      console.error('Studio server unhandledRejection:', reason);
    });
    const folder = args[1] && !args[1].startsWith('--') ? args[1] : process.cwd();
    const port = Number(getFlag('--port')) || 4319;
    const lan = hasFlag('--lan');
    const started = await startStudioServer({ projectDir: folder, port, lan });

    console.log(`\n  OpenImageEditor Studio is running!`);
    console.log(`  Local:   ${started.url}`);
    console.log(`  Project: ${started.projectDir}`);
    if (lan && started.lanUrls.length > 0) {
      console.log(`  Mobile (Android / iOS on same Wi-Fi):`);
      for (const u of started.lanUrls) console.log(`    ${u}`);
      console.log(`  Pairing PIN: ${started.lanPin}`);
    }
    console.log(`\n  Press Ctrl+C to stop.\n`);
    if (!hasFlag('--no-browser')) openBrowser(started.url);
    return;
  }

  if (cmd === 'status') {
    const folder = args[1] && !args[1].startsWith('--') ? args[1] : process.cwd();
    const state = await loadProjectState(folder);
    console.log(
      JSON.stringify(
        {
          name: state.name,
          dimensions: `${state.canvasWidth}x${state.canvasHeight}`,
          hasBaseImage: Boolean(state.baseImageDataUrl),
          attachments: (state.attachments || []).map((a) => ({
            tag: a.tag,
            name: a.name,
            mode: a.mode,
            placement: { x: a.x, y: a.y, w: a.w, h: a.h },
            instruction: a.instruction || ''
          })),
          regions: (state.regions || []).map((r, i) => ({
            index: i + 1,
            tool: r.tool,
            label: r.label,
            bbox: r.bbox,
            instruction: r.instruction || ''
          })),
          queue: state.queue || [],
          historyCount: (state.history || []).length
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === 'look') {
    const folder = args[1] && !args[1].startsWith('--') ? args[1] : process.cwd();
    const state = await loadProjectState(folder);
    const out = await writeSnapshotPng(folder, 'current-canvas', state.baseImageDataUrl);
    console.log(JSON.stringify({ canvasPath: out, attachments: (state.attachments || []).length, regions: (state.regions || []).length }, null, 2));
    return;
  }

  if (cmd === 'attach') {
    const file = args[1];
    if (!file) throw new Error('Usage: openimageeditor attach <image-file>');
    const state = await loadProjectState(process.cwd());
    const nextNum = (state.attachments || []).length + 1;
    const dataUrl = await fileToDataUrl(file);
    const attachment = {
      id: `att-${Date.now()}`,
      tag: `@image${nextNum}`,
      name: file.split('/').pop(),
      dataUrl,
      x: 0.28,
      y: 0.25,
      w: 0.44,
      h: 0.44,
      opacity: 1,
      mode: 'overlay',
      instruction: ''
    };
    await saveProjectState(process.cwd(), {
      ...state,
      attachments: [...(state.attachments || []), attachment]
    });
    console.log(`Attached ${attachment.tag} (${attachment.name})`);
    return;
  }

  if (cmd === 'push-image') {
    const file = args[1];
    if (!file) throw new Error('Usage: openimageeditor push-image <image-file> [--label "..."]');
    const label = getFlag('--label') || 'Agent Edit';
    const serverUrl = getFlag('--server') || 'http://127.0.0.1:4319';
    const dataUrl = await fileToDataUrl(file);

    try {
      const res = await fetch(`${serverUrl}/api/project/push-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, label, agent: 'cli-agent' })
      });
      if (res.ok) {
        console.log(`Pushed ${file} live to Studio (${label})`);
        return;
      }
    } catch {
      // Fall back to direct file state write when Studio server isn't running
    }

    const state = await loadProjectState(process.cwd());
    const version = { id: `v-${Date.now()}`, label, provider: 'cli-agent', dataUrl, createdAt: Date.now() };
    const nextHistory = [...(state.history || []), version].slice(-30);
    await saveProjectState(process.cwd(), {
      ...state,
      baseImageDataUrl: dataUrl,
      history: nextHistory,
      historyIndex: nextHistory.length - 1
    });
    console.log(`Saved ${file} to project state (${label})`);
    return;
  }

  if (cmd === 'edit') {
    const prompt = getFlag('--prompt');
    if (!prompt) throw new Error('Usage: openimageeditor edit --prompt "<instruction>"');
    const providerId = getFlag('--provider') || undefined;
    const state = await loadProjectState(process.cwd());
    const result = await runImageEditJob({
      providerId,
      prompt,
      baseImageDataUrl: state.baseImageDataUrl,
      attachments: state.attachments,
      regions: state.regions,
      queue: state.queue
    });
    if (result.images?.length) {
      const version = {
        id: `v-${Date.now()}`,
        label: prompt.slice(0, 48),
        provider: result.provider,
        dataUrl: result.images[0],
        createdAt: Date.now()
      };
      const nextHistory = [...(state.history || []), version].slice(-30);
      await saveProjectState(process.cwd(), {
        ...state,
        baseImageDataUrl: result.images[0],
        history: nextHistory,
        historyIndex: nextHistory.length - 1
      });
      await writeSnapshotPng(process.cwd(), 'current-canvas', result.images[0]);
      console.log(`Updated canvas via ${result.provider} (${result.model}).`);
    } else {
      console.log(result.textReply || 'Completed without image pixels.');
    }
    return;
  }

  console.error(`Unknown command: ${cmd}. Run "openimageeditor --help".`);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
