import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { chmod, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const PROVIDER_CATALOG = [
  {
    id: 'google',
    name: 'Google Gemini',
    shortName: 'Gemini',
    badge: 'Image + Edit',
    description: 'Gemini image generation, object editing, and in-image text translation.',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyLabel: 'Get Gemini Key',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation',
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    defaultModel: 'gemini-3.1-flash-image',
    models: ['gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image'],
    capabilities: ['generate', 'edit', 'inpaint', 'text-edit', 'vision']
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    badge: 'Image + Mask',
    description: 'GPT Image generation, @image1 blending, and masked edits.',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyLabel: 'Get OpenAI Key',
    docsUrl: 'https://platform.openai.com/docs/guides/image-generation',
    envVars: ['OPENAI_API_KEY'],
    defaultModel: 'gpt-image-2.6-flare',
    models: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'],
    capabilities: ['generate', 'edit', 'inpaint', 'vision']
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    badge: 'Vision + SVG',
    description: 'Analyzes circled areas, builds vector SVG overlays, and refines prompts.',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyLabel: 'Get Claude Key',
    docsUrl: 'https://docs.anthropic.com/en/docs/build-with-claude/vision',
    envVars: ['ANTHROPIC_API_KEY'],
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    capabilities: ['vision', 'svg', 'plan']
  }
];

export function vaultDir() {
  return process.env.OPENIMAGEEDITOR_HOME || join(homedir(), '.openimageeditor');
}

export function vaultFilePath() {
  return join(vaultDir(), 'vault.json');
}

export function masterKeyPath() {
  return join(vaultDir(), 'vault.key');
}

async function ensurePrivateDir(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    await chmod(dir, 0o700);
  } catch {
    // Windows ignores POSIX chmod
  }
}

async function writeAtomicPrivate(filePath, content) {
  const dir = dirname(filePath);
  await ensurePrivateDir(dir);
  const tmp = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, content, { encoding: 'utf8', mode: 0o600 });
  await rename(tmp, filePath);
  try {
    await chmod(filePath, 0o600);
  } catch {
    // Ignore on Windows
  }
}

async function getOrCreateMachineKey() {
  const keyFile = masterKeyPath();
  try {
    const raw = (await readFile(keyFile, 'utf8')).trim();
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === 32) return buf;
  } catch {
    // Generate fresh key
  }
  const fresh = randomBytes(32);
  await writeAtomicPrivate(keyFile, fresh.toString('base64') + '\n');
  return fresh;
}

function derivePassphraseKey(passphrase, saltHex) {
  return scryptSync(passphrase, Buffer.from(saltHex, 'hex'), 32);
}

function sealSecret(plaintext, keyBuf, aad) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBuf, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function unsealSecret(sealed, keyBuf, aad) {
  if (!sealed || typeof sealed !== 'string' || !sealed.startsWith('v1:')) return null;
  const parts = sealed.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const ciphertext = Buffer.from(parts[3], 'base64');
    const decipher = createDecipheriv('aes-256-gcm', keyBuf, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

let unlockedPassphrase = null;

export function lockVaultMemory() {
  unlockedPassphrase = null;
}

export async function readVaultRaw() {
  try {
    const raw = await readFile(vaultFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      activeProvider: parsed.activeProvider || 'google',
      passphraseSalt: parsed.passphraseSalt || null,
      passphraseCheck: parsed.passphraseCheck || null,
      models: parsed.models && typeof parsed.models === 'object' ? parsed.models : {},
      baseUrls: parsed.baseUrls && typeof parsed.baseUrls === 'object' ? parsed.baseUrls : {},
      sealedKeys: parsed.sealedKeys && typeof parsed.sealedKeys === 'object' ? parsed.sealedKeys : {},
      customKey: parsed.customKey && typeof parsed.customKey === 'object' ? parsed.customKey : null
    };
  } catch {
    return {
      version: 1,
      activeProvider: 'google',
      passphraseSalt: null,
      passphraseCheck: null,
      models: {},
      baseUrls: {},
      sealedKeys: {},
      customKey: null
    };
  }
}

async function getActiveVaultKey(rawVault, passphrase) {
  if (rawVault.passphraseSalt) {
    const activePass = passphrase ?? unlockedPassphrase;
    if (!activePass) return null;
    const keyBuf = derivePassphraseKey(activePass, rawVault.passphraseSalt);
    if (rawVault.passphraseCheck) {
      const ok = unsealSecret(rawVault.passphraseCheck, keyBuf, 'vault-check');
      if (ok !== 'openimageeditor-ok') return null;
    }
    return keyBuf;
  }
  return getOrCreateMachineKey();
}

export async function unlockVaultWithPassphrase(passphrase) {
  const raw = await readVaultRaw();
  if (!raw.passphraseSalt) return true;
  const key = await getActiveVaultKey(raw, passphrase);
  if (!key) return false;
  unlockedPassphrase = passphrase;
  return true;
}

export async function setVaultPassphrase(newPassphrase) {
  const raw = await readVaultRaw();
  const currentKey = await getActiveVaultKey(raw);
  if (raw.passphraseSalt && !currentKey) {
    throw new Error('Unlock vault with current passphrase before changing it.');
  }

  const decrypted = {};
  if (currentKey) {
    for (const [id, val] of Object.entries(raw.sealedKeys)) {
      const plain = unsealSecret(val, currentKey, `provider:${id}`);
      if (plain) decrypted[id] = plain;
    }
  }

  if (!newPassphrase) {
    const machineKey = await getOrCreateMachineKey();
    const resealed = {};
    for (const [id, plain] of Object.entries(decrypted)) {
      resealed[id] = sealSecret(plain, machineKey, `provider:${id}`);
    }
    raw.passphraseSalt = null;
    raw.passphraseCheck = null;
    raw.sealedKeys = resealed;
    unlockedPassphrase = null;
    await writeAtomicPrivate(vaultFilePath(), JSON.stringify(raw, null, 2));
    return;
  }

  const saltHex = randomBytes(16).toString('hex');
  const nextKey = derivePassphraseKey(newPassphrase, saltHex);
  const resealed = {};
  for (const [id, plain] of Object.entries(decrypted)) {
    resealed[id] = sealSecret(plain, nextKey, `provider:${id}`);
  }
  raw.passphraseSalt = saltHex;
  raw.passphraseCheck = sealSecret('openimageeditor-ok', nextKey, 'vault-check');
  raw.sealedKeys = resealed;
  unlockedPassphrase = newPassphrase;
  await writeAtomicPrivate(vaultFilePath(), JSON.stringify(raw, null, 2));
}

export function getEnvKeyForProvider(providerId) {
  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
  if (!meta) return null;
  for (const envName of meta.envVars) {
    const val = process.env[envName];
    if (val && val.trim()) return { key: val.trim(), envName };
  }
  return null;
}

export async function resolveProviderKey(providerId) {
  const envHit = getEnvKeyForProvider(providerId);
  if (envHit) return { key: envHit.key, source: 'env', envName: envHit.envName };

  const raw = await readVaultRaw();
  const sealed = raw.sealedKeys[providerId];
  if (!sealed) return { key: null, source: 'none' };

  const keyBuf = await getActiveVaultKey(raw);
  if (!keyBuf) return { key: null, source: 'locked' };
  const plain = unsealSecret(sealed, keyBuf, `provider:${providerId}`);
  if (!plain) return { key: null, source: 'invalid' };
  return { key: plain, source: 'vault' };
}

export async function saveProviderConfig({ providerId, apiKey, model, baseUrl, setActive, customConfig }) {
  const raw = await readVaultRaw();

  if (providerId === 'custom') {
    const prev = raw.customKey || {};
    const nextCustom = {
      enabled: customConfig?.enabled ?? prev.enabled ?? true,
      name: customConfig?.name ?? prev.name ?? '',
      format: customConfig?.format ?? prev.format ?? 'openai-responses',
      address: customConfig?.address ?? prev.address ?? 'https://api.openai.com/v1',
      model: customConfig?.model ?? prev.model ?? ''
    };
    raw.customKey = nextCustom;
    if (apiKey !== undefined) {
      const trimmed = String(apiKey).trim();
      if (!trimmed) {
        delete raw.sealedKeys.custom;
      } else {
        const keyBuf = await getActiveVaultKey(raw);
        if (!keyBuf) throw new Error('Vault is locked.');
        raw.sealedKeys.custom = sealSecret(trimmed, keyBuf, 'provider:custom');
      }
    }
    if (setActive && nextCustom.enabled) {
      raw.activeProvider = 'custom';
    }
    await writeAtomicPrivate(vaultFilePath(), JSON.stringify(raw, null, 2));
    return getSanitizedProvidersState();
  }

  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
  if (!meta) throw new Error(`Unknown provider: ${providerId}`);

  if (apiKey !== undefined) {
    const trimmed = String(apiKey).trim();
    if (!trimmed) {
      delete raw.sealedKeys[providerId];
    } else {
      const keyBuf = await getActiveVaultKey(raw);
      if (!keyBuf) throw new Error('Vault is locked.');
      raw.sealedKeys[providerId] = sealSecret(trimmed, keyBuf, `provider:${providerId}`);
    }
  }
  if (model !== undefined) {
    raw.models[providerId] = String(model).trim() || meta.defaultModel;
  }
  if (baseUrl !== undefined) {
    const cleanUrl = String(baseUrl).trim();
    if (cleanUrl) raw.baseUrls[providerId] = cleanUrl;
    else delete raw.baseUrls[providerId];
  }
  if (setActive) {
    raw.activeProvider = providerId;
  }
  await writeAtomicPrivate(vaultFilePath(), JSON.stringify(raw, null, 2));
  return getSanitizedProvidersState();
}

export async function setActiveProvider(providerId) {
  if (providerId !== 'custom' && !PROVIDER_CATALOG.some((p) => p.id === providerId)) {
    throw new Error(`Unknown provider: ${providerId}`);
  }
  const raw = await readVaultRaw();
  raw.activeProvider = providerId;
  await writeAtomicPrivate(vaultFilePath(), JSON.stringify(raw, null, 2));
  return getSanitizedProvidersState();
}

function normalizeModelChoice(providerId, model, fallback) {
  if (!model) return fallback;
  if (providerId === 'google' && model.startsWith('imagen-')) return fallback;
  if (providerId === 'openai' && model === 'gpt-image-1') return fallback;
  return model;
}

export async function getSanitizedProvidersState() {
  const raw = await readVaultRaw();
  const vaultLocked = Boolean(raw.passphraseSalt && !unlockedPassphrase);

  let filePerms = null;
  try {
    const st = await stat(vaultFilePath());
    filePerms = '0' + (st.mode & 0o777).toString(8);
  } catch {
    filePerms = 'not-created-yet';
  }

  const providers = await Promise.all(
    PROVIDER_CATALOG.map(async (meta) => {
      const resolved = await resolveProviderKey(meta.id);
      const last4 = resolved.key ? resolved.key.slice(-4) : null;
      return {
        ...meta,
        configured: Boolean(resolved.key),
        source: resolved.source,
        envName: resolved.envName || null,
        last4,
        selectedModel: normalizeModelChoice(meta.id, raw.models[meta.id], meta.defaultModel),
        baseUrl: raw.baseUrls[meta.id] || ''
      };
    })
  );

  const customResolved = await resolveProviderKey('custom');
  const ck = raw.customKey || {
    enabled: false,
    name: '',
    format: 'openai-responses',
    address: 'https://api.openai.com/v1',
    model: ''
  };

  return {
    activeProvider: raw.activeProvider,
    vaultLocked,
    passphraseProtected: Boolean(raw.passphraseSalt),
    vaultPath: vaultFilePath(),
    filePermissions: filePerms,
    providers,
    customKey: {
      enabled: Boolean(ck.enabled),
      name: ck.name || '',
      format: ck.format || 'openai-responses',
      address: ck.address || 'https://api.openai.com/v1',
      model: ck.model || '',
      configured: Boolean(customResolved.key && ck.model && ck.address),
      last4: customResolved.key ? customResolved.key.slice(-4) : null
    }
  };
}
