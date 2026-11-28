import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { execFile } from 'node:child_process';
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

async function resolveAgentBin(binName) {
  const candidates = [
    join(homedir(), '.local', 'bin', binName),
    `/opt/homebrew/bin/${binName}`,
    `/usr/local/bin/${binName}`
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  try {
    const { stdout } = await execFileAsync(process.platform === 'win32' ? 'where' : 'which', [binName], {
      env: agentEnv(),
      timeout: 3000
    });
    const first = stdout.trim().split(/\r?\n/)[0];
    return first || null;
  } catch {
    return null;
  }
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
  const lanPin = lan ? String(randomInt(100000, 999999)) : null;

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
        if (body.baseImageDataUrl) {
          await writeSnapshotPng(activeProjectRoot, 'current-canvas', body.baseImageDataUrl);
        }
        if (body.maskDataUrl) {
          await writeSnapshotPng(activeProjectRoot, 'mask', body.maskDataUrl);
        }
        if (body.annotatedDataUrl) {
          await writeSnapshotPng(activeProjectRoot, 'annotated', body.annotatedDataUrl);
        }

        const portNum = server.address().port;
        const localCliPath = resolve(dirname(fileURLToPath(import.meta.url)), '../bin/openimageeditor.mjs');
        const workDir = stateDirFor(activeProjectRoot);
        const userPrompt = String(body.prompt || '').trim();
        const extraQueue = Array.isArray(body.queue) && body.queue.length > 0
          ? `\nQueued targeted edits:\n${body.queue.map((q) => `- ${q.targetTag}: ${q.instruction}`).join('\n')}`
          : '';
        const fullInstruction = [
          `You are editing the active canvas image at "${join(workDir, 'exports/current-canvas.png')}" (see "${join(workDir, 'exports/annotated.png')}" and "${join(workDir, 'exports/mask.png')}" if present).`,
          `User request: ${userPrompt || 'Edit the active image according to the circled annotations.'}${extraQueue}`,
          `CRITICAL: Preserve all faces 100% identically — do NOT alter facial structure, features, or likeness unless explicitly requested. Keep all unedited regions unchanged.`,
          `How to apply and push your edit live:`,
          `- If this requires AI image generation/inpainting (adding/swapping objects, sunglasses, cars, backgrounds), run:\n  cd "${activeProjectRoot}" && node "${localCliPath}" edit --prompt "${(userPrompt || 'Edit circled region').replace(/"/g, '\\"')}"`,
          `- Or if you edit pixels directly with Python/PIL/sips/ffmpeg, save to "${join(workDir, 'exports/agent-output.png')}" and push it live with:\n  node "${localCliPath}" push-image "${join(workDir, 'exports/agent-output.png')}" --label "Agent Edit" --server http://127.0.0.1:${portNum}`
        ].join('\n\n');

        let cliArgs;
        if (binName === 'agy') {
          cliArgs = ['--dangerously-skip-permissions', '--disable-slash-commands', '--model', 'gemini-3.8-flash-low', '-p', fullInstruction];
        } else if (binName === 'claude') {
          cliArgs = ['--dangerously-skip-permissions', '-p', fullInstruction];
        } else if (binName === 'codex') {
          cliArgs = ['exec', fullInstruction];
        } else {
          cliArgs = ['run', fullInstruction];
        }

        try {
          const { stdout, stderr } = await execFileAsync(binPath, cliArgs, {
            cwd: workDir,
            env: agentEnv(),
            timeout: 180000,
            maxBuffer: 10 * 1024 * 1024
          });
          const afterState = await loadProjectState(activeProjectRoot);
          const pushedNewImage =
            Boolean(afterState.baseImageDataUrl) &&
            (afterState.updatedAt || 0) > beforeUpdatedAt &&
            afterState.baseImageDataUrl !== beforeState.baseImageDataUrl;
          return sendJson(res, 200, {
            ok: true,
            images: pushedNewImage ? [afterState.baseImageDataUrl] : [],
            textReply: (stdout || stderr || 'Agent finished.').trim().slice(0, 600),
            provider: agentId,
            model: 'Coding Agent'
          });
        } catch (err) {
          const msg = err?.stderr || err?.message || 'Coding agent failed to run';
          return sendJson(res, 500, { error: String(msg).slice(0, 400) });
        }
      }

      if (url.pathname === '/api/proxy-image' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(targetUrl)) {
          return sendJson(res, 400, { error: 'Invalid image URL' });
        }
        try {
          const upstream = await fetch(targetUrl, {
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

  return {
    server,
    port: chosenPort,
    url: `http://127.0.0.1:${chosenPort}`,
    lanUrls: lan ? getLanIps().map((ip) => `http://${ip}:${chosenPort}`) : [],
    lanPin,
    projectDir: activeProjectRoot,
    close: () => new Promise((r) => server.close(r))
  };
}
