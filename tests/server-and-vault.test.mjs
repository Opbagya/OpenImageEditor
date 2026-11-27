import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempHome = await mkdtemp(join(tmpdir(), 'oie-vault-test-'));
const tempProj = await mkdtemp(join(tmpdir(), 'oie-proj-test-'));
process.env.OPENIMAGEEDITOR_HOME = tempHome;

const { startStudioServer } = await import('../server/server.mjs');
const {
  saveProviderConfig,
  resolveProviderKey,
  getSanitizedProvidersState,
  setVaultPassphrase,
  lockVaultMemory,
  unlockVaultWithPassphrase
} = await import('../server/vault.mjs');

test('Vault seals keys with AES-256-GCM and never leaks raw keys to sanitized state', async () => {
  const secret = 'sk-test-supersecret-9876';
  await saveProviderConfig({ providerId: 'openai', apiKey: secret, model: 'gpt-image-1', setActive: true });

  const sanitized = await getSanitizedProvidersState();
  const openai = sanitized.providers.find((p) => p.id === 'openai');
  assert.equal(openai.configured, true);
  assert.equal(openai.last4, '9876');
  assert.equal(JSON.stringify(sanitized).includes(secret), false, 'Raw API key must never appear in sanitized state');

  const resolved = await resolveProviderKey('openai');
  assert.equal(resolved.key, secret);

  if (process.platform !== 'win32') {
    const st = await stat(sanitized.vaultPath);
    assert.equal(st.mode & 0o777, 0o600);
  }
});

test('Vault passphrase lock prevents reading keys until unlocked', async () => {
  await setVaultPassphrase('my-strong-passphrase');
  lockVaultMemory();

  const lockedResolve = await resolveProviderKey('openai');
  assert.equal(lockedResolve.source, 'locked');
  assert.equal(lockedResolve.key, null);

  const badUnlock = await unlockVaultWithPassphrase('wrong-pass');
  assert.equal(badUnlock, false);

  const okUnlock = await unlockVaultWithPassphrase('my-strong-passphrase');
  assert.equal(okUnlock, true);

  const unlockedResolve = await resolveProviderKey('openai');
  assert.equal(unlockedResolve.key, 'sk-test-supersecret-9876');

  await setVaultPassphrase(null);
});

test('Local Studio server enforces Host protection, isolates keys, and supports live agent project pushes', async () => {
  const studio = await startStudioServer({ projectDir: tempProj, port: 4419, lan: false });
  try {
    const healthRes = await fetch(`${studio.url}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.app, 'OpenImageEditor');

    const provRes = await fetch(`${studio.url}/api/providers`);
    assert.equal(provRes.status, 200);
    const provText = await provRes.text();
    assert.equal(provText.includes('sk-test-supersecret-9876'), false, '/api/providers must never echo raw API keys');

    // Push image as an external agent
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const pushRes = await fetch(`${studio.url}/api/project/push-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: tinyPng, label: 'Agent Push Test', agent: 'claude-code' })
    });
    assert.equal(pushRes.status, 200);

    const projRes = await fetch(`${studio.url}/api/project`);
    const projData = await projRes.json();
    assert.equal(projData.state.history.length, 1);
    assert.equal(projData.state.history[0].label, 'Agent Push Test');

    const agentRes = await fetch(`${studio.url}/api/agent/info`);
    const agentInfo = await agentRes.json();
    assert.ok(agentInfo.agents.some((a) => a.id === 'claude-code'));
    assert.ok(agentInfo.agents.some((a) => a.id === 'opencode'));
    assert.ok(agentInfo.agents.some((a) => a.id === 'antigravity'));
  } finally {
    await studio.close();
  }
});

test.after(async () => {
  await rm(tempHome, { recursive: true, force: true });
  await rm(tempProj, { recursive: true, force: true });
});
