import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { networkInterfaces, homedir, tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createWsHub } from './websocket.mjs';
import {
  getSanitizedProvidersState,
  lockVaultMemory,
  saveProviderConfig,
  setActiveProvider,
  setVaultPassphrase,
  unlockVaultWithPassphrase
} from './vault.mjs';
import { detectObjectsJob, runImageEditJob, testProviderConnection } from './providers.mjs';
import {
  ensureAgentFiles,
  loadProjectState,
  projectDirFor,
  saveProjectState,
  stateDirFor,
  writeSnapshotPng
} from './project.mjs';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));

function agentEnv() {
  const localBin = join(homedir(), '.local', 'bin');
  const curPath = process.env.PATH || '';
  return {
    ...process.env,
    PATH: curPath.includes(localBin) ? curPath : `${localBin}:${curPath}`
  };
}

const binCache = new Map();
async function resolveAgentBin(binName) {
  if (binCache.has(binName)) return binCache.get(binName);
  const candidates = [
    join(homedir(), '.local', 'bin', binName),
    `/opt/homebrew/bin/${binName}`,
    `/usr/local/bin/${binName}`
  ];
  for (const c of candidates) {
    if (existsSync(c)) {
      binCache.set(binName, c);
      return c;
    }
  }
  try {
    const { stdout } = await execFileAsync(process.platform === 'win32' ? 'where' : 'which', [binName], {
      env: agentEnv(),
      timeout: 3000
    });
    const first = stdout.trim().split(/\r?\n/)[0];
    if (first) binCache.set(binName, first);
    return first || null;
  } catch {
    return null;
  }
}

function detectInstantPixelOp(prompt, body) {
  if (!prompt || (Array.isArray(body?.attachments) && body.attachments.length > 0) || (Array.isArray(body?.regions) && body.regions.length > 0)) {
    return null;
  }
  const p = prompt.toLowerCase().trim();
  if (/\b(add|remove|replace|swap|put|wear|background|person|face|car|glasses|text|generate|draw|change .+ to)\b/.test(p)) {
    return null;
  }
  if (/^(make (it |this )?)?(black and white|b&w|grayscale|greyscale|monochrome)$/.test(p)) return 'grayscale';
  if (/^(apply )?(sepia|vintage sepia)( filter| tone)?$/.test(p)) return 'sepia';
  if (/^(invert|negative)( colors?)?$/.test(p)) return 'invert';
  if (/^(blur|gaussian blur|soft blur)( it| image)?$/.test(p)) return 'blur';
  if (/^(sharpen|make sharper|crisp)( it| image)?$/.test(p)) return 'sharpen';
  if (/^rotate (90|right|clockwise)$/.test(p)) return 'rotate_cw';
  if (/^rotate (270|left|counter[- ]?clockwise)$/.test(p)) return 'rotate_ccw';
  if (/^rotate 180$/.test(p)) return 'rotate_180';
  if (/^(flip horizontal(ly)?|mirror( image)?)$/.test(p)) return 'flip_h';
  if (/^flip vertical(ly)?$/.test(p)) return 'flip_v';
  if (/^(brighten|increase brightness|make brighter)$/.test(p)) return 'brighten';
  if (/^(darken|decrease brightness|make darker)$/.test(p)) return 'darken';
  if (/^(increase contrast|high contrast|more contrast)$/.test(p)) return 'contrast';
  return null;
}

async function runInstantPixelOp(op, inputPath, outputPath) {
  const pyScript = `
import sys
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

op, inp, outp = sys.argv[1], sys.argv[2], sys.argv[3]
img = Image.open(inp).convert('RGB')
if op == 'grayscale':
    img = ImageOps.grayscale(img).convert('RGB')
elif op == 'sepia':
    g = ImageOps.grayscale(img)
    r = g.point(lambda x: min(255, int(x * 1.07)))
    gr = g.point(lambda x: min(255, int(x * 0.90)))
    b = g.point(lambda x: min(255, int(x * 0.72)))
    img = Image.merge('RGB', (r, gr, b))
elif op == 'invert':
    img = ImageOps.invert(img)
elif op == 'blur':
    img = img.filter(ImageFilter.GaussianBlur(radius=4))
elif op == 'sharpen':
    img = img.filter(ImageFilter.UnsharpMask(radius=2, percent=150, threshold=3))
elif op == 'rotate_cw':
    img = img.rotate(-90, expand=True)
elif op == 'rotate_ccw':
    img = img.rotate(90, expand=True)
elif op == 'rotate_180':
    img = img.rotate(180, expand=True)
elif op == 'flip_h':
    img = ImageOps.mirror(img)
elif op == 'flip_v':
    img = ImageOps.flip(img)
elif op == 'brighten':
    img = ImageEnhance.Brightness(img).enhance(1.22)
elif op == 'darken':
    img = ImageEnhance.Brightness(img).enhance(0.78)
elif op == 'contrast':
    img = ImageEnhance.Contrast(img).enhance(1.28)
img.save(outp, format='PNG')
`;
  await execFileAsync('python3', ['-c', pyScript, op, inputPath, outputPath], { timeout: 8000 });
  const buf = await readFile(outputPath);
  return `data:image/png;base64,${buf.toString('base64')}`;
}
const PKG_ROOT = resolve(__dirname, '..');
const DIST_DIR = existsSync(join(PKG_ROOT, 'dist', 'index.html'))
  ? join(PKG_ROOT, 'dist')
  : join(PKG_ROOT, 'website', 'studio');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 64 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new Error('Payload too large (max 64MB)');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function getLanIps() {
  const nets = networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) ips.push(info.address);
    }
  }
  return ips;
}

function isAllowedHost(hostHeader, lanEnabled) {
  if (!hostHeader) return false;
  const host = hostHeader.split(':')[0].toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost' || host === '[::1]') return true;
  if (lanEnabled) {
    return getLanIps().includes(host);
  }
  return false;
}

export async function startStudioServer({ projectDir, port = 4319, lan = false } = {}) {
  const activeProjectRoot = projectDirFor(projectDir);
  await ensureAgentFiles(activeProjectRoot);

  const wsHub = createWsHub();
  const liveEvents = new EventEmitter();
  const lanPin = lan ? String(randomInt(100000, 999999)) : null;

  // Idea 2: Persistent Warm Agent Pool for Antigravity (`agy` stream-json)
  const warmAgy = (() => {
    const workDir = stateDirFor(activeProjectRoot);
    let worker = null; // { child, ready, busy, turns, binPath, initPromise, activeTurn, lineBuf }

    const disposeWorker = (w) => {
      if (!w) return;
      try { w.child.kill('SIGTERM'); } catch {}
      if (worker === w) worker = null;
    };

    const spawnWorker = async () => {
      const binPath = await resolveAgentBin('agy');
      if (!binPath) return null;

      let resolveInit;
      let rejectInit;
      const initPromise = new Promise((res, rej) => {
        resolveInit = res;
        rejectInit = rej;
      });

      const child = spawn(
        binPath,
        [
          '--dangerously-skip-permissions',
          '--disable-slash-commands',
          '--effort',
          'low',
          '--input-format',
          'stream-json',
          '--output-format',
          'stream-json',
          '-p',
          ''
        ],
        { cwd: workDir, env: agentEnv(), stdio: ['pipe', 'pipe', 'pipe'] }
      );

      const w = { child, ready: false, busy: false, turns: 0, binPath, initPromise, activeTurn: null, lineBuf: '' };
      worker = w;

      const initTimer = setTimeout(() => {
        if (!w.ready) {
          rejectInit(new Error('agy warm init timed out'));
          disposeWorker(w);
        }
      }, 15000);

      const handleLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) return;
        let msg;
        try { msg = JSON.parse(trimmed); } catch { return; }

        if (msg.event === 'init') {
          if (!w.ready) {
            w.ready = true;
            clearTimeout(initTimer);
            resolveInit(w);
          }
          return;
        }

        if (msg.event === 'result' && w.activeTurn) {
          const turn = w.activeTurn;
          w.activeTurn = null;
          w.busy = false;
          turn.onResult(msg.result || {});
          if (w.turns >= 8 && !w.busy) {
            // Recycle cleanly in background to prevent context bloat
            disposeWorker(w);
            spawnWorker().catch(() => {});
          }
        }
      };

      child.stdout?.on('data', (chunk) => {
        w.lineBuf += chunk.toString('utf8');
        let nl;
        while ((nl = w.lineBuf.indexOf('\n')) !== -1) {
          const line = w.lineBuf.slice(0, nl);
          w.lineBuf = w.lineBuf.slice(nl + 1);
          handleLine(line);
        }
      });

      child.on('error', (err) => {
        clearTimeout(initTimer);
        if (!w.ready) rejectInit(err);
        if (w.activeTurn) {
          const turn = w.activeTurn;
          w.activeTurn = null;
          turn.onCrash(err);
        }
        disposeWorker(w);
      });

      child.on('close', (code) => {
        clearTimeout(initTimer);
        if (!w.ready) rejectInit(new Error(`agy exited (${code}) before init`));
        if (w.activeTurn) {
          const turn = w.activeTurn;
          w.activeTurn = null;
          turn.onCrash(new Error(`agy warm worker exited with code ${code}`));
        }
        if (worker === w) worker = null;
      });

      return w;
    };

    const ensureReady = async () => {
      if (worker?.ready && !worker.child.killed) return worker;
      try {
        const w = worker || (await spawnWorker());
        if (!w) return null;
        await w.initPromise;
        return w;
      } catch {
        return null;
      }
    };

    const runTurn = async (instruction, beforeUpdatedAt) => {
      let w = await ensureReady();
      if (!w) return null;

      // If previous turn's goodbye summary is still wrapping up, wait briefly; else fall back to parallel spawn
      if (w.busy) {
        const waited = await new Promise((res) => {
          const start = Date.now();
          const iv = setInterval(() => {
            if (!w.busy || !worker || Date.now() - start > 2500) {
              clearInterval(iv);
              res(!w.busy && worker === w);
            }
          }, 80);
        });
        if (!waited) return null;
      }

      w.busy = true;
      w.turns += 1;

      return new Promise((resolveRun, rejectRun) => {
        let settled = false;

        const cleanup = () => {
          clearTimeout(timer);
          liveEvents.off('push', onLivePush);
        };

        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanup();
            w.activeTurn = null;
            w.busy = false;
            disposeWorker(w);
            spawnWorker().catch(() => {});
            rejectRun(new Error('Coding agent timed out after 180s'));
          }
        }, 180000);

        const onLivePush = ({ dataUrl, label }) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolveRun({
            ok: true,
            images: [dataUrl],
            textReply: `${label || 'Applied live'} (warm antigravity).`,
            provider: 'antigravity',
            model: 'Coding Agent'
          });
        };

        w.activeTurn = {
          onResult: async (resObj) => {
            if (settled) return;
            settled = true;
            cleanup();
            try {
              const afterState = await loadProjectState(activeProjectRoot);
              const pushedNewImage =
                Boolean(afterState.baseImageDataUrl) &&
                (afterState.updatedAt || 0) > beforeUpdatedAt &&
                afterState.baseImageDataUrl !== beforeStateRef(afterState);
              if (resObj.status === 'ERROR' && !pushedNewImage) {
                return rejectRun(new Error(resObj.error || 'Coding agent returned an error'));
              }
              resolveRun({
                ok: true,
                images: pushedNewImage ? [afterState.baseImageDataUrl] : [],
                textReply: String(resObj.response || 'Agent finished.').trim().slice(0, 600),
                provider: 'antigravity',
                model: 'Coding Agent'
              });
            } catch (e) {
              rejectRun(e);
            }
          },
          onCrash: (err) => {
            if (!settled) {
              settled = true;
              cleanup();
              rejectRun(err);
            }
            // Auto-respawn warm worker for next request
            spawnWorker().catch(() => {});
          }
        };

        // Helper closure check: we compare updatedAt against beforeUpdatedAt
        function beforeStateRef() { return ''; }

        liveEvents.once('push', onLivePush);
        try {
          w.child.stdin.write(
            JSON.stringify({ event: 'user', message: { role: 'user', content: instruction } }) + '\n'
          );
        } catch (err) {
          if (!settled) {
            settled = true;
            cleanup();
            w.activeTurn = null;
            w.busy = false;
            disposeWorker(w);
            rejectRun(err);
          }
        }
      });
    };

    return {
      prewarm: () => ensureReady().catch(() => null),
      runTurn,
      dispose: () => disposeWorker(worker)
    };
  })();

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      if (!isAllowedHost(req.headers.host, lan)) {
        return sendJson(res, 403, { error: 'Forbidden host header' });
      }

      if (lan && url.pathname.startsWith('/api/') && url.pathname !== '/api/health') {
        const hostOnly = (req.headers.host || '').split(':')[0];
        const isLocal = hostOnly === '127.0.0.1' || hostOnly === 'localhost';
        const providedPin = req.headers['x-oie-pin'] || url.searchParams.get('pin');
        if (!isLocal && providedPin !== lanPin) {
          return sendJson(res, 401, { error: 'LAN PIN required', requiresPin: true });
        }
      }

      // API Routes
      if (url.pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          app: 'OpenImageEditor',
          version: '1.0.0',
          mode: 'local-studio',
          projectDir: activeProjectRoot,
          lan,
          wsClients: wsHub.clientCount()
        });
      }

      if (url.pathname === '/api/providers' && req.method === 'GET') {
        return sendJson(res, 200, await getSanitizedProvidersState());
      }

      if (url.pathname === '/api/providers/save' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const state = await saveProviderConfig(body);
        wsHub.broadcast('providers-updated', { activeProvider: state.activeProvider });
        return sendJson(res, 200, state);
      }

      if (url.pathname === '/api/providers/active' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const state = await setActiveProvider(body.providerId);
        wsHub.broadcast('providers-updated', { activeProvider: state.activeProvider });
        return sendJson(res, 200, state);
      }

      if (url.pathname === '/api/providers/test' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await testProviderConnection(body.providerId);
        return sendJson(res, 200, result);
      }

      if (url.pathname === '/api/vault/unlock' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const ok = await unlockVaultWithPassphrase(body.passphrase || '');
        if (!ok) return sendJson(res, 401, { ok: false, error: 'Incorrect vault passphrase' });
        return sendJson(res, 200, { ok: true, state: await getSanitizedProvidersState() });
      }

      if (url.pathname === '/api/vault/lock' && req.method === 'POST') {
        lockVaultMemory();
        return sendJson(res, 200, { ok: true, state: await getSanitizedProvidersState() });
      }

      if (url.pathname === '/api/vault/passphrase' && req.method === 'POST') {
        const body = await readJsonBody(req);
        await setVaultPassphrase(body.passphrase || null);
        return sendJson(res, 200, { ok: true, state: await getSanitizedProvidersState() });
      }

      if (url.pathname === '/api/project' && req.method === 'GET') {
        const state = await loadProjectState(activeProjectRoot);
        return sendJson(res, 200, { projectDir: activeProjectRoot, state });
      }

      if (url.pathname === '/api/project' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const saved = await saveProjectState(activeProjectRoot, body.state || body);
        if (saved.baseImageDataUrl) {
          await writeSnapshotPng(activeProjectRoot, 'current-canvas', saved.baseImageDataUrl);
        }
        wsHub.broadcast('project-updated', { updatedAt: saved.updatedAt, source: body.source || 'ui' });
        return sendJson(res, 200, { ok: true, updatedAt: saved.updatedAt });
      }

      if (url.pathname === '/api/project/push-image' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const current = await loadProjectState(activeProjectRoot);
        const version = {
          id: `v-${Date.now()}`,
          label: body.label || 'Agent Edit',
          provider: body.agent || 'external-agent',
          dataUrl: body.dataUrl,
          createdAt: Date.now()
        };
        const nextHistory = [...(current.history || []).slice(0, (current.historyIndex ?? -1) + 1), version].slice(-30);
        const updated = await saveProjectState(activeProjectRoot, {
          ...current,
          baseImageDataUrl: body.dataUrl,
          history: nextHistory,
          historyIndex: nextHistory.length - 1
        });
        await writeSnapshotPng(activeProjectRoot, 'current-canvas', body.dataUrl);
        wsHub.broadcast('project-reload', { label: version.label, updatedAt: updated.updatedAt });
        liveEvents.emit('push', { dataUrl: body.dataUrl, label: version.label });
        return sendJson(res, 200, { ok: true, versionId: version.id });
      }

      if (url.pathname === '/api/edit' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await runImageEditJob(body);
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (url.pathname === '/api/detect-objects' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const objects = await detectObjectsJob(body);
        return sendJson(res, 200, { ok: true, objects });
      }

      if (url.pathname === '/api/agent/info' && req.method === 'GET') {
        const skillPath = join(stateDirFor(activeProjectRoot), 'SKILL.md');
        const [hasClaude, hasOpencode, hasCodex, hasAgy] = await Promise.all([
          resolveAgentBin('claude'),
          resolveAgentBin('opencode'),
          resolveAgentBin('codex'),
          resolveAgentBin('agy')
        ]);
        return sendJson(res, 200, {
          projectDir: activeProjectRoot,
          skillPath,
          serverUrl: `http://127.0.0.1:${server.address().port}`,
          lanUrls: lan ? getLanIps().map((ip) => `http://${ip}:${server.address().port}`) : [],
          lanPin,
          agents: [
            {
              id: 'claude-code',
              name: 'Claude Code',
              docsUrl: 'https://docs.anthropic.com/en/docs/claude-code/overview',
              installed: Boolean(hasClaude),
              command: `cd "${activeProjectRoot}" && claude`,
              prompt: `Read "${skillPath}" and inspect the current OpenImageEditor canvas via \`npx -y github:Opbagya/OpenImageEditor status\`. Keep API keys sealed in Studio.`
            },
            {
              id: 'opencode',
              name: 'OpenCode',
              docsUrl: 'https://opencode.ai/docs',
              installed: Boolean(hasOpencode),
              command: `cd "${activeProjectRoot}" && opencode`,
              prompt: `Follow "${skillPath}" to read the active canvas, circled mask, and @image attachments, then push updates back to OpenImageEditor.`
            },
            {
              id: 'codex',
              name: 'OpenAI Codex CLI',
              docsUrl: 'https://github.com/openai/codex',
              installed: Boolean(hasCodex),
              command: `cd "${activeProjectRoot}" && codex`,
              prompt: `Read "${skillPath}" and work on the active OpenImageEditor workspace.`
            },
            {
              id: 'antigravity',
              name: 'Antigravity',
              docsUrl: 'https://antigravity.google',
              installed: Boolean(hasAgy),
              command: `npx -y github:Opbagya/OpenImageEditor open "${activeProjectRoot}"`,
              prompt: `Read "${skillPath}" and inspect the current canvas image in .openimageeditor/exports/ before editing.`
            }
          ]
        });
      }

      if (url.pathname === '/api/agent/run' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || 'antigravity');
        const binMap = {
          antigravity: 'agy',
          'claude-code': 'claude',
          codex: 'codex',
          opencode: 'opencode'
        };
        const binName = binMap[agentId] || 'agy';
        const binPath = await resolveAgentBin(binName);
        if (!binPath) {
          return sendJson(res, 400, {
            error: `${agentId} CLI ("${binName}") was not found on this computer. Install it first or pick another agent/key.`
          });
        }

        const beforeState = await loadProjectState(activeProjectRoot);
        const beforeUpdatedAt = beforeState.updatedAt || 0;
        const canvasSnapPath = body.baseImageDataUrl
          ? await writeSnapshotPng(activeProjectRoot, 'current-canvas', body.baseImageDataUrl)
          : join(stateDirFor(activeProjectRoot), 'exports/current-canvas.png');
        const maskSnapPath = body.maskDataUrl
          ? await writeSnapshotPng(activeProjectRoot, 'mask', body.maskDataUrl)
          : null;
        const annotatedSnapPath = body.annotatedDataUrl
          ? await writeSnapshotPng(activeProjectRoot, 'annotated', body.annotatedDataUrl)
          : null;

        const workDir = stateDirFor(activeProjectRoot);
        const userPrompt = String(body.prompt || '').trim();

        // Idea 3: Local Instant Pixel Engine (<0.3s for deterministic filters/transforms)
        const instantOp = detectInstantPixelOp(userPrompt, body);
        if (instantOp && canvasSnapPath && existsSync(canvasSnapPath)) {
          try {
            const outPath = join(workDir, 'exports/instant-output.png');
            const outDataUrl = await runInstantPixelOp(instantOp, canvasSnapPath, outPath);
            const curState = await loadProjectState(activeProjectRoot);
            const version = {
              id: `v-${Date.now()}`,
              label: userPrompt.slice(0, 42) || `Instant ${instantOp}`,
              provider: 'local-instant',
              dataUrl: outDataUrl,
              createdAt: Date.now()
            };
            const nextHistory = [...(curState.history || []).slice(0, (curState.historyIndex ?? -1) + 1), version].slice(-30);
            const updated = await saveProjectState(activeProjectRoot, {
              ...curState,
              baseImageDataUrl: outDataUrl,
              history: nextHistory,
              historyIndex: nextHistory.length - 1
            });
            await writeSnapshotPng(activeProjectRoot, 'current-canvas', outDataUrl);
            wsHub.broadcast('project-reload', { label: version.label, updatedAt: updated.updatedAt });
            return sendJson(res, 200, {
              ok: true,
              images: [outDataUrl],
              textReply: `Applied "${instantOp}" instantly on-device.`,
              provider: 'local-instant',
              model: 'Local Pixel Engine'
            });
          } catch {
            // Fall back cleanly to Coding Agent if python3/Pillow is unavailable
          }
        }

        const portNum = server.address().port;
        const localCliPath = resolve(dirname(fileURLToPath(import.meta.url)), '../bin/openimageeditor.mjs');
        const extraQueue = Array.isArray(body.queue) && body.queue.length > 0
          ? `\nQueued targeted edits:\n${body.queue.map((q) => `- ${q.targetTag}: ${q.instruction}`).join('\n')}`
          : '';
        const snapNotes = [
          annotatedSnapPath ? `"${annotatedSnapPath}"` : null,
          maskSnapPath ? `"${maskSnapPath}"` : null
        ].filter(Boolean);
        const fullInstruction = [
          `You are editing the active canvas image at "${canvasSnapPath}"${snapNotes.length ? ` (see ${snapNotes.join(' and ')} for highlighted regions)` : ''}.`,
          `User request: ${userPrompt || 'Edit the active image according to the circled annotations.'}${extraQueue}`,
          `CRITICAL: Preserve all faces 100% identically — do NOT alter facial structure, features, or likeness unless explicitly requested. Keep all unedited regions unchanged.`,
          `How to apply and push your edit live:`,
          `- If this requires AI image generation/inpainting (adding/swapping objects, sunglasses, cars, backgrounds), run:\n  cd "${activeProjectRoot}" && node "${localCliPath}" edit --prompt "${(userPrompt || 'Edit circled region').replace(/"/g, '\\"')}"`,
          `- Or if you edit pixels directly with Python/PIL/sips/ffmpeg, save to "${join(workDir, 'exports/agent-output.png')}" and push it live with:\n  node "${localCliPath}" push-image "${join(workDir, 'exports/agent-output.png')}" --label "Agent Edit" --server http://127.0.0.1:${portNum}`
        ].join('\n\n');

        // Idea 2: Try Persistent Warm Agent first for Antigravity (`agy`), else fall back cleanly to spawn() + Live Push
        if (binName === 'agy') {
          try {
            const warmResult = await warmAgy.runTurn(fullInstruction, beforeUpdatedAt);
            if (warmResult) {
              return sendJson(res, 200, warmResult);
            }
          } catch {
            // Fall through to one-shot spawn() fallback for maximum reliability
          }
        }

        let cliArgs;
        if (binName === 'agy') {
          cliArgs = ['--dangerously-skip-permissions', '--disable-slash-commands', '--effort', 'low', '-p', fullInstruction];
        } else if (binName === 'claude') {
          cliArgs = ['--dangerously-skip-permissions', '-p', fullInstruction];
        } else if (binName === 'codex') {
          cliArgs = ['exec', fullInstruction];
        } else {
          cliArgs = ['run', fullInstruction];
        }

        // Idea 1: Live Push — return as soon as push-image arrives without waiting for CLI exit
        try {
          const result = await new Promise((resolveRun, rejectRun) => {
            let settled = false;
            let stdout = '';
            let stderr = '';
            const child = spawn(binPath, cliArgs, {
              cwd: workDir,
              env: agentEnv(),
              stdio: ['ignore', 'pipe', 'pipe']
            });

            const timer = setTimeout(() => {
              if (!settled) {
                settled = true;
                liveEvents.off('push', onLivePush);
                try { child.kill('SIGTERM'); } catch {}
                rejectRun(new Error('Coding agent timed out after 180s'));
              }
            }, 180000);

            const cleanup = () => {
              clearTimeout(timer);
              liveEvents.off('push', onLivePush);
            };

            const onLivePush = ({ dataUrl, label }) => {
              if (settled) return;
              settled = true;
              cleanup();
              resolveRun({
                ok: true,
                images: [dataUrl],
                textReply: `${label || 'Applied live'} (via ${agentId}).`,
                provider: agentId,
                model: 'Coding Agent'
              });
            };

            liveEvents.once('push', onLivePush);
            child.stdout?.on('data', (d) => { if (stdout.length < 4096) stdout += d.toString(); });
            child.stderr?.on('data', (d) => { if (stderr.length < 4096) stderr += d.toString(); });

            child.on('error', (err) => {
              if (settled) return;
              settled = true;
              cleanup();
              rejectRun(err);
            });

            child.on('close', async (code) => {
              if (settled) return;
              settled = true;
              cleanup();
              try {
                const afterState = await loadProjectState(activeProjectRoot);
                const pushedNewImage =
                  Boolean(afterState.baseImageDataUrl) &&
                  (afterState.updatedAt || 0) > beforeUpdatedAt &&
                  afterState.baseImageDataUrl !== beforeState.baseImageDataUrl;
                if (code !== 0 && !pushedNewImage) {
                  return rejectRun(new Error(stderr || `Coding agent exited with code ${code}`));
                }
                resolveRun({
                  ok: true,
                  images: pushedNewImage ? [afterState.baseImageDataUrl] : [],
                  textReply: (stdout || stderr || 'Agent finished.').trim().slice(0, 600),
                  provider: agentId,
                  model: 'Coding Agent'
                });
              } catch (e) {
                rejectRun(e);
              }
            });
          });
          return sendJson(res, 200, result);
        } catch (err) {
          const msg = err?.stderr || err?.message || 'Coding agent failed to run';
          return sendJson(res, 500, { error: String(msg).slice(0, 400) });
        }
      }

      if (url.pathname === '/api/proxy-image' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetUrl = String(body.url || '').trim();
        let parsedTarget;
        try {
          parsedTarget = new URL(targetUrl);
        } catch {
          return sendJson(res, 400, { error: 'Invalid image URL' });
        }
        if (parsedTarget.protocol !== 'http:' && parsedTarget.protocol !== 'https:') {
          return sendJson(res, 400, { error: 'Invalid image URL protocol' });
        }
        const h = parsedTarget.hostname.toLowerCase();
        const isPrivateHost =
          h === 'localhost' ||
          h === '0.0.0.0' ||
          h === '[::1]' ||
          h === '::1' ||
          h.endsWith('.local') ||
          /^127\./.test(h) ||
          /^10\./.test(h) ||
          /^192\.168\./.test(h) ||
          /^169\.254\./.test(h) ||
          /^172\.(1[6-9]|2\d|3[01])\./.test(h);
        if (isPrivateHost) {
          return sendJson(res, 403, { error: 'Private network URLs are blocked' });
        }
        try {
          const upstream = await fetch(parsedTarget.toString(), {
            signal: AbortSignal.timeout(15000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'image/*,*/*;q=0.8'
            }
          });
          if (!upstream.ok) {
            return sendJson(res, 502, { error: `Upstream returned ${upstream.status}` });
          }
          const ct = (upstream.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
          const mime = ct.startsWith('image/') ? ct : 'image/jpeg';
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.byteLength > 20 * 1024 * 1024) {
            return sendJson(res, 413, { error: 'Image exceeds 20 MB limit' });
          }
          return sendJson(res, 200, { dataUrl: `data:${mime};base64,${buf.toString('base64')}` });
        } catch (err) {
          return sendJson(res, 502, { error: err?.message || 'Failed to fetch image' });
        }
      }

      if (url.pathname === '/api/convert/heic' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const match = String(body.dataUrl || '').match(/^data:[^;]+;base64,(.+)$/);
        if (!match) return sendJson(res, 400, { error: 'Invalid image payload' });
        const tmp = await mkdtemp(join(tmpdir(), 'oie-heic-'));
        try {
          const inPath = join(tmp, 'input.heic');
          const outPath = join(tmp, 'output.png');
          await writeFile(inPath, Buffer.from(match[1], 'base64'));
          if (process.platform === 'darwin') {
            await execFileAsync('sips', ['-s', 'format', 'png', inPath, '--out', outPath]);
          } else {
            await execFileAsync('ffmpeg', ['-y', '-i', inPath, outPath]);
          }
          const pngBuf = await readFile(outPath);
          return sendJson(res, 200, { dataUrl: `data:image/png;base64,${pngBuf.toString('base64')}` });
        } finally {
          await rm(tmp, { recursive: true, force: true });
        }
      }

      // Static frontend serving (with SPA fallback)
      const relPath = url.pathname === '/' ? 'index.html' : normalize(url.pathname).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^\/+/, '');
      let filePath = join(DIST_DIR, relPath);
      try {
        const st = await stat(filePath);
        if (st.isDirectory()) filePath = join(filePath, 'index.html');
      } catch {
        filePath = join(DIST_DIR, 'index.html');
      }

      try {
        const content = await readFile(filePath);
        const ext = extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer'
        });
        res.end(content);
      } catch {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body style="font-family:system-ui;background:#131314;color:#e3e3e3;padding:32px">
          <h2>OpenImageEditor Studio</h2>
          <p>Build UI assets first with <code>npm run build</code>, or run <code>npm run dev</code> during development.</p>
        </body></html>`);
      }
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal Studio error' });
    }
  });

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (url.pathname === '/ws' && isAllowedHost(req.headers.host, lan)) {
      wsHub.handleUpgrade(req, socket);
    } else {
      socket.destroy();
    }
  });

  const listenHost = lan ? '0.0.0.0' : '127.0.0.1';
  let chosenPort = port;

  await new Promise((resolveStart, rejectStart) => {
    const tryListen = (p) => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && p < port + 20) {
          tryListen(p + 1);
        } else {
          rejectStart(err);
        }
      });
      server.listen(p, listenHost, () => {
        chosenPort = server.address().port;
        resolveStart();
      });
    };
    tryListen(chosenPort);
  });

  // Pre-warm Antigravity CLI in background so first agent edit has zero cold start
  warmAgy.prewarm();

  return {
    server,
    port: chosenPort,
    url: `http://127.0.0.1:${chosenPort}`,
    lanUrls: lan ? getLanIps().map((ip) => `http://${ip}:${chosenPort}`) : [],
    lanPin,
    projectDir: activeProjectRoot,
    close: () => {
      warmAgy.dispose();
      return new Promise((r) => server.close(r));
    }
  };
}
