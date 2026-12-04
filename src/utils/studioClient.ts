import type {
  AgentBridgeInfo,
  AttachmentItem,
  BBox,
  CustomApiFormat,
  CustomKeyConfig,
  DetectedObject,
  EditRegion,
  ProjectState,
  ProviderInfo,
  ProvidersState,
  QueuedEdit
} from '../types';
import { dataUrlToPngBlob, toOpenAiAlphaMaskBlob } from './canvasMath';

const BROWSER_VAULT_KEY = 'oie_browser_providers_v1';
const BROWSER_PROJECT_KEY = 'oie_browser_project_v1';
const LAN_PIN_KEY = 'oie_lan_pin';

const BROWSER_PROVIDER_CATALOG: Omit<
  ProviderInfo,
  'configured' | 'source' | 'envName' | 'last4' | 'selectedModel' | 'baseUrl'
>[] = [
  {
    id: 'google',
    name: 'Google Gemini',
    shortName: 'Gemini',
    badge: 'Image + Edit',
    description: 'Gemini image generation, object editing, and in-image text translation.',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyLabel: 'Get Gemini Key',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation',
    envVars: ['GEMINI_API_KEY'],
    defaultModel: 'auto',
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
    defaultModel: 'auto',
    models: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'],
    capabilities: ['generate', 'edit', 'inpaint', 'vision']
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    badge: 'Vision + SVG',
    description: 'Analyzes circled areas, creates crisp vector SVG overlays, and refines prompts.',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyLabel: 'Get Claude Key',
    docsUrl: 'https://docs.anthropic.com/en/docs/build-with-claude/vision',
    envVars: ['ANTHROPIC_API_KEY'],
    defaultModel: 'auto',
    models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    capabilities: ['vision', 'svg', 'plan']
  }
];

function headersWithPin(extra: Record<string, string> = {}) {
  const pin = sessionStorage.getItem(LAN_PIN_KEY) || localStorage.getItem(LAN_PIN_KEY);
  return pin ? { ...extra, 'X-OIE-Pin': pin } : extra;
}

export function saveLanPin(pin: string) {
  localStorage.setItem(LAN_PIN_KEY, pin.trim());
}

export async function checkLocalStudio(): Promise<{ available: boolean; requiresPin?: boolean; projectDir?: string }> {
  try {
    const res = await fetch('/api/health', { headers: headersWithPin(), cache: 'no-store' });
    if (!res.ok) return { available: false };
    const data = await res.json();
    if (!data?.ok) return { available: false };
    const provCheck = await fetch('/api/providers', { headers: headersWithPin(), cache: 'no-store' });
    if (provCheck.status === 401) {
      return { available: true, requiresPin: true, projectDir: data.projectDir };
    }
    return { available: true, requiresPin: false, projectDir: data.projectDir };
  } catch {
    return { available: false };
  }
}

function readBrowserVault() {
  try {
    return JSON.parse(localStorage.getItem(BROWSER_VAULT_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeBrowserVault(next: unknown) {
  localStorage.setItem(BROWSER_VAULT_KEY, JSON.stringify(next));
}

function normalizeModel(id: string, saved: string | undefined, fallback: string) {
  if (!saved) return fallback;
  if (id === 'google' && saved.startsWith('imagen-')) return fallback;
  if (id === 'openai' && saved === 'gpt-image-1') return fallback;
  return saved;
}

function getBrowserProvidersState(): ProvidersState {
  const raw = readBrowserVault();
  const keys = raw.keys || {};
  const models = raw.models || {};
  const ck = raw.customKey || {
    enabled: false,
    name: '',
    format: 'openai-responses',
    address: 'https://api.openai.com/v1',
    model: ''
  };
  let active = raw.activeProvider || 'google';
  if (active !== 'custom' && !BROWSER_PROVIDER_CATALOG.some((p) => p.id === active)) {
    active = 'google';
  }
  return {
    activeProvider: active,
    vaultLocked: false,
    passphraseProtected: false,
    vaultPath: 'This device only',
    filePermissions: 'device-only',
    providers: BROWSER_PROVIDER_CATALOG.map((m) => ({
      ...m,
      configured: Boolean(keys[m.id]),
      source: keys[m.id] ? 'browser' : 'none',
      envName: null,
      last4: keys[m.id] ? String(keys[m.id]).slice(-4) : null,
      selectedModel: normalizeModel(m.id, models[m.id], m.defaultModel),
      baseUrl: ''
    })),
    customKey: {
      enabled: Boolean(ck.enabled),
      name: ck.name || '',
      format: (ck.format || 'openai-responses') as CustomApiFormat,
      address: ck.address || 'https://api.openai.com/v1',
      model: ck.model || '',
      configured: Boolean(keys.custom && ck.model && ck.address),
      last4: keys.custom ? String(keys.custom).slice(-4) : null
    }
  };
}

export async function fetchProvidersState(serverAvailable: boolean): Promise<ProvidersState> {
  if (!serverAvailable) return getBrowserProvidersState();
  const res = await fetch('/api/providers', { headers: headersWithPin() });
  if (!res.ok) throw new Error('Could not load saved keys');
  return res.json();
}

export async function saveProvider(
  serverAvailable: boolean,
  payload: {
    providerId: string;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
    setActive?: boolean;
    customConfig?: Partial<CustomKeyConfig>;
  }
): Promise<ProvidersState> {
  if (!serverAvailable) {
    const raw = readBrowserVault();
    raw.keys = raw.keys || {};
    raw.models = raw.models || {};
    if (payload.providerId === 'custom') {
      const prev = raw.customKey || {
        enabled: true,
        name: '',
        format: 'openai-responses',
        address: 'https://api.openai.com/v1',
        model: ''
      };
      raw.customKey = { ...prev, ...(payload.customConfig || {}) };
      if (payload.apiKey !== undefined) {
        if (payload.apiKey.trim()) raw.keys.custom = payload.apiKey.trim();
        else delete raw.keys.custom;
      }
      if (payload.setActive && raw.customKey.enabled) raw.activeProvider = 'custom';
      else if (raw.activeProvider === 'custom' && !raw.customKey.enabled) raw.activeProvider = 'google';
    } else {
      if (payload.apiKey !== undefined) {
        if (payload.apiKey.trim()) raw.keys[payload.providerId] = payload.apiKey.trim();
        else delete raw.keys[payload.providerId];
      }
      if (payload.model !== undefined) raw.models[payload.providerId] = payload.model;
      if (payload.setActive) raw.activeProvider = payload.providerId;
    }
    writeBrowserVault(raw);
    return getBrowserProvidersState();
  }
  const res = await fetch('/api/providers/save', {
    method: 'POST',
    headers: headersWithPin({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not save key');
  return data;
}

export async function activateProvider(serverAvailable: boolean, providerId: string): Promise<ProvidersState> {
  if (!serverAvailable) {
    const raw = readBrowserVault();
    raw.activeProvider = providerId;
    writeBrowserVault(raw);
    return getBrowserProvidersState();
  }
  const res = await fetch('/api/providers/active', {
    method: 'POST',
    headers: headersWithPin({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ providerId })
  });
  return res.json();
}

export async function testProvider(
  serverAvailable: boolean,
  providerId: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  if (!serverAvailable) {
    const raw = readBrowserVault();
    const key = raw.keys?.[providerId];

    if (providerId === 'custom') {
      const ck = raw.customKey || {};
      if (!ck.address || !ck.model) return { ok: false, error: 'Enter an Address and Model first.' };
      if (!key) return { ok: false, error: 'Paste your API key first.' };
      const cleanAddr = String(ck.address).replace(/\/$/, '');
      try {
        const headers: Record<string, string> =
          ck.format === 'anthropic-messages'
            ? {
                'x-api-key': key,
                'anthropic-version': '2023-06-01',
                'anthropic-dangerous-direct-browser-access': 'true'
              }
            : ck.format === 'google-gemini'
              ? { 'x-goog-api-key': key }
              : { Authorization: `Bearer ${key}` };
        const r = await fetch(`${cleanAddr}/models`, { headers });
        return r.ok
          ? { ok: true, message: `Connected to ${ck.name || ck.model}` }
          : { ok: false, error: `Service returned ${r.status}. Check your key and address.` };
      } catch {
        return { ok: false, error: `Could not reach ${cleanAddr}.` };
      }
    }

    if (!key) return { ok: false, error: 'Paste an API key first.' };
    try {
      if (providerId === 'google') {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
          headers: { 'x-goog-api-key': key }
        });
        return r.ok ? { ok: true, message: 'Google Gemini key verified.' } : { ok: false, error: 'Google did not accept this key.' };
      }
      if (providerId === 'openai') {
        const r = await fetch('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${key}` }
        });
        return r.ok ? { ok: true, message: 'OpenAI key verified.' } : { ok: false, error: 'OpenAI did not accept this key.' };
      }
      if (providerId === 'anthropic') {
        const r = await fetch('https://api.anthropic.com/v1/models', {
          headers: {
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          }
        });
        return r.ok ? { ok: true, message: 'Claude key verified.' } : { ok: false, error: 'Anthropic did not accept this key.' };
      }
      return { ok: true, message: 'Saved on this device.' };
    } catch {
      return { ok: false, error: 'Could not reach the provider right now.' };
    }
  }
  const res = await fetch('/api/providers/test', {
    method: 'POST',
    headers: headersWithPin({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ providerId })
  });
  return res.json();
}

export async function fetchAgentBridgeInfo(serverAvailable: boolean): Promise<AgentBridgeInfo | null> {
  if (!serverAvailable) return null;
  const res = await fetch('/api/agent/info', { headers: headersWithPin() });
  if (!res.ok) return null;
  return res.json();
}

export async function loadSavedProject(serverAvailable: boolean): Promise<ProjectState | null> {
  if (serverAvailable) {
    try {
      const res = await fetch('/api/project', { headers: headersWithPin() });
      if (res.ok) {
        const data = await res.json();
        return data.state;
      }
    } catch {
      // Fallback
    }
  }
  try {
    const raw = localStorage.getItem(BROWSER_PROJECT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function persistProject(serverAvailable: boolean, state: ProjectState): Promise<void> {
  try {
    localStorage.setItem(BROWSER_PROJECT_KEY, JSON.stringify(state));
  } catch {
    // Ignore localStorage quota limits
  }
  if (serverAvailable) {
    await fetch('/api/project', {
      method: 'POST',
      headers: headersWithPin({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ state, source: 'ui' })
    }).catch(() => {});
  }
}

function buildCompositePrompt({
  prompt,
  style,
  attachments = [],
  regions = [],
  queue = []
}: {
  prompt?: string;
  style?: string;
  attachments?: AttachmentItem[];
  regions?: EditRegion[];
  queue?: QueuedEdit[];
}) {
  const sections: string[] = [];
  sections.push(
    'ABSOLUTE RULE #1 — IDENTITY & FACE PRESERVATION (NON-NEGOTIABLE): When generating or editing images based on my reference photo, keep my facial features and every person’s facial features 100% true to the original. Do NOT change facial structure, proportions, or unique characteristics. Do NOT modify the original expression, eyes, eyebrows, nose, lips, beard, glasses, or jawline. Do NOT beautify, reshape, smooth, or artificially enhance any face. Keep the original expression and natural skin texture exactly consistent with the reference. Maintain every person’s identity and make sure they remain instantly recognizable.'
  );
  if (prompt?.trim()) sections.push(`Primary instruction: ${prompt.trim()}`);
  if (style && style !== 'None') sections.push(`Visual style: ${style}`);

  if (attachments.length > 0) {
    const attachLines = attachments.map(
      (a) =>
        `- ${a.tag} (${a.name}): placed at x=${Math.round(a.x * 100)}%, y=${Math.round(a.y * 100)}%, width=${Math.round(a.w * 100)}%, height=${Math.round(a.h * 100)}%${a.mode === 'reference' ? ' [reference only]' : ' [placed on canvas]'}${a.instruction ? ` — note: "${a.instruction}"` : ''}`
    );
    sections.push(`Attached reference/layer images:\n${attachLines.join('\n')}`);
  }

  if (regions.length > 0) {
    const regionLines = regions.map((r, idx) => {
      const ymin = Math.round(r.bbox.y * 1000);
      const xmin = Math.round(r.bbox.x * 1000);
      const ymax = Math.round((r.bbox.y + r.bbox.h) * 1000);
      const xmax = Math.round((r.bbox.x + r.bbox.w) * 1000);
      return `- Selection #${idx + 1} (${r.tool}, label: ${r.label}): box_2d=[${ymin}, ${xmin}, ${ymax}, ${xmax}] (x=${Math.round(r.bbox.x * 100)}%, y=${Math.round(r.bbox.y * 100)}%, w=${Math.round(r.bbox.w * 100)}%, h=${Math.round(r.bbox.h * 100)}%)${r.instruction ? ` — requested edit: "${r.instruction}"` : ''}`;
    });
    sections.push(`Highlighted areas (normalized 0..1000 [ymin, xmin, ymax, xmax]):\n${regionLines.join('\n')}`);
  }

  if (queue.length > 0) {
    const qLines = queue.map((q, i) => `${i + 1}. [${q.targetTag || 'Canvas'}] ${q.instruction}`);
    sections.push(`Queued edits:\n${qLines.join('\n')}`);
  }

  sections.push(
    'EXACT SCALE, FRAMING, ASPECT RATIO & BODY PROPORTIONS LOCK: Output the EXACT same width-to-height aspect ratio, natural human body proportions (never elongate, stretch, or squash torso, legs, height, or build), camera framing, zoom, and background crop as the input image. Any added, styled, or moved element MUST stay strictly inside its specified Selection box_2d / target coordinates at realistic scale.'
  );
  sections.push(
    'SCENE, SURROUNDINGS & CULTURAL/ARCHITECTURAL FIT: Before adding or modifying anything, carefully analyze the entire scene — the venue/location type (e.g., Indian luxury hotel lobby vs. Western minimalist boutique hotel vs. cozy home vs. snowy alpine outdoors vs. urban street), architecture, interior decor, furniture, cultural cues, time of day, and ambient lighting. Every added element (e.g., potted plant & planter material, chauffeur/person & uniform/attire, animal, prop, signage, or lettering) MUST authentically belong to that exact setting and regional/architectural style (for example, an indoor hotel lobby gets a manicured indoor architectural planter suited to that hotel, never a wild outdoor jungle bush). Match camera perspective, depth-of-field blur, lighting direction, color temperature, and ground/surface contact shadows so nothing ever looks pasted-on.'
  );
  sections.push(
    'CLEAN SUBJECT CUTOUT (ZERO BACKGROUND LEAKAGE): When replacing or changing the background, cleanly separate every subject (hair, shoulders, arms, fingers, torso, clothing, shoes) down to the exact silhouette edge. NEVER leave behind halos, glowing patches, wall fragments, arches, shelves, furniture, or smears of the original background clinging to the subject. Seamlessly adapt edge lighting to the new environment.'
  );
  sections.push(
    'CRITICAL IDENTITY & FACE PRESERVATION (REINFORCED): Keep facial features, structure, proportions, eyes, eyebrows, nose, lips, jawline, expression, and natural skin texture 100% consistent with the reference photo and close-up face references so every person remains instantly recognizable.'
  );
  return sections.join('\n\n');
}

function friendlyApiError(providerLabel: string, status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText);
    const msg = parsed?.error?.message || parsed?.message || parsed?.error;
    if (status === 429 && providerLabel === 'Google Gemini') {
      return 'Google AI Studio free keys have 0 image quota. Enable billing in AI Studio, use OpenAI / Your own key, or ask Antigravity to edit via local Coding Agents.';
    }
    if (status === 429) {
      return `${providerLabel} quota or billing limit reached on this key.`;
    }
    if (typeof msg === 'string' && msg.trim()) {
      return `${providerLabel}: ${msg.split('\n')[0]}`;
    }
  } catch {
    // Plain text fallback
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} did not accept this API key. Check your key in Settings.`;
  }
  return `${providerLabel} could not complete this request (${status}).`;
}

async function callGoogle({
  key,
  model,
  address = 'https://generativelanguage.googleapis.com/v1beta',
  fullPrompt,
  payload
}: {
  key: string;
  model: string;
  address?: string;
  fullPrompt: string;
  payload: Record<string, unknown>;
}) {
  const parts: Array<Record<string, unknown>> = [];
  const addImg = (label: string, url: unknown) => {
    if (typeof url !== 'string') return;
    const m = url.match(/^data:([^;]+);base64,(.+)$/);
    if (m) {
      parts.push({ text: label });
      parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
    }
  };
  addImg('Base image:', payload.baseImageDataUrl);
  addImg('Highlighted guide:', payload.annotatedDataUrl);
  const faceRefs = Array.isArray(payload.faceReferences) ? payload.faceReferences : [];
  faceRefs.forEach((fUrl, idx) => {
    addImg(
      `CLOSE-UP IDENTITY REFERENCE #${idx + 1} (keep this exact face, eyes, eyebrows, nose, lips, jawline, expression & natural skin texture 100% unchanged):`,
      fUrl
    );
  });
  for (const att of (payload.attachments as AttachmentItem[]) || []) {
    addImg(`Reference ${att.tag}:`, att.dataUrl);
  }
  parts.push({ text: fullPrompt });

  const cleanAddr = address.replace(/\/$/, '');
  const res = await fetch(`${cleanAddr}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } })
  });
  if (!res.ok) throw new Error(friendlyApiError('Google Gemini', res.status, await res.text()));
  const data = await res.json();
  const images: string[] = [];
  let textReply = '';
  for (const c of data.candidates || []) {
    for (const p of c.content?.parts || []) {
      if (p.inlineData?.data) images.push(`data:${p.inlineData.mimeType || 'image/png'};base64,${p.inlineData.data}`);
      else if (p.text) textReply += p.text + '\n';
    }
  }
  return { images, textReply: textReply.trim(), provider: 'google', model };
}

async function callOpenAIImages({
  key,
  model,
  address = 'https://api.openai.com/v1',
  fullPrompt,
  payload
}: {
  key: string;
  model: string;
  address?: string;
  fullPrompt: string;
  payload: Record<string, unknown>;
}) {
  const cleanAddr = address.replace(/\/$/, '');
  const baseDataUrl = payload.baseImageDataUrl as string | null;

  if (!baseDataUrl) {
    const res = await fetch(`${cleanAddr}/images/generations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: fullPrompt, n: 1, size: '1024x1024' })
    });
    if (!res.ok) throw new Error(friendlyApiError('OpenAI', res.status, await res.text()));
    const data = await res.json();
    const images = (data.data || [])
      .map((d: { b64_json?: string; url?: string }) => (d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url))
      .filter(Boolean) as string[];
    return { images, textReply: 'Generated with OpenAI.', provider: 'openai', model };
  }

  const form = new FormData();
  form.append('model', model);
  form.append('prompt', fullPrompt);
  form.append('image[]', await dataUrlToPngBlob(baseDataUrl), 'canvas.png');
  for (const att of (payload.attachments as AttachmentItem[]) || []) {
    form.append('image[]', await dataUrlToPngBlob(att.dataUrl), `${att.tag.replace('@', '')}.png`);
  }
  if (typeof payload.maskDataUrl === 'string' && payload.maskDataUrl) {
    form.append('mask', await toOpenAiAlphaMaskBlob(payload.maskDataUrl), 'mask.png');
  } else if (typeof payload.annotatedDataUrl === 'string' && payload.annotatedDataUrl) {
    form.append('markup', await dataUrlToPngBlob(payload.annotatedDataUrl), 'markup.png');
  }

  const res = await fetch(`${cleanAddr}/images/edits`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form
  });
  if (!res.ok) throw new Error(friendlyApiError('OpenAI', res.status, await res.text()));
  const data = await res.json();
  const images = (data.data || [])
    .map((d: { b64_json?: string; url?: string }) => (d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url))
    .filter(Boolean) as string[];
  return { images, textReply: 'Edited with OpenAI.', provider: 'openai', model };
}

async function callOpenAIResponses({
  key,
  model,
  address = 'https://api.openai.com/v1',
  fullPrompt,
  payload
}: {
  key: string;
  model: string;
  address?: string;
  fullPrompt: string;
  payload: Record<string, unknown>;
}) {
  const cleanAddr = address.replace(/\/$/, '');
  const content: Array<Record<string, unknown>> = [{ type: 'input_text', text: fullPrompt }];
  for (const url of [payload.baseImageDataUrl, payload.annotatedDataUrl, ...((payload.attachments as AttachmentItem[]) || []).map((a) => a.dataUrl)]) {
    if (typeof url === 'string' && url) {
      content.push({ type: 'input_image', image_url: url });
    }
  }
  const res = await fetch(`${cleanAddr}/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      input: [{ role: 'user', content }],
      tools: [{ type: 'image_generation' }]
    })
  });
  if (!res.ok) throw new Error(friendlyApiError('OpenAI Responses', res.status, await res.text()));
  const data = await res.json();
  const images: string[] = [];
  let textReply = '';
  for (const item of data.output || []) {
    if (item.type === 'image_generation_call' && item.result) {
      images.push(`data:image/png;base64,${item.result}`);
    } else if (item.type === 'message') {
      for (const part of item.content || []) {
        if (part.text) textReply += part.text + '\n';
      }
    }
  }
  return { images, textReply: textReply.trim() || 'Done.', provider: 'custom', model };
}

async function callAnthropic({
  key,
  model,
  address = 'https://api.anthropic.com',
  fullPrompt,
  payload
}: {
  key: string;
  model: string;
  address?: string;
  fullPrompt: string;
  payload: Record<string, unknown>;
}) {
  const cleanAddr = address.replace(/\/$/, '').replace(/\/v1$/, '');
  const content: Array<Record<string, unknown>> = [];
  const guide = (payload.annotatedDataUrl || payload.baseImageDataUrl) as string | null;
  if (guide) {
    const m = guide.match(/^data:([^;]+);base64,(.+)$/);
    if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  }
  content.push({
    type: 'text',
    text:
      `Analyze this image and request. If vector graphics, icons, badges, or callouts are needed, wrap valid SVG inside <svg_overlay>...</svg_overlay>.\n` +
      `Also provide a clear prompt inside <refined_prompt>...</refined_prompt>.\n\n${fullPrompt}`
  });
  const res = await fetch(`${cleanAddr}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ model, max_tokens: 2048, messages: [{ role: 'user', content }] })
  });
  if (!res.ok) throw new Error(friendlyApiError('Claude', res.status, await res.text()));
  const data = await res.json();
  const text = (data.content || []).map((c: { text?: string }) => c.text || '').join('\n');
  const svgMatch = text.match(/<svg_overlay>([\s\S]*?)<\/svg_overlay>/i);
  const refinedMatch = text.match(/<refined_prompt>([\s\S]*?)<\/refined_prompt>/i);
  return {
    images: [],
    svgOverlay: svgMatch ? svgMatch[1].trim() : null,
    refinedPrompt: refinedMatch ? refinedMatch[1].trim() : null,
    textReply: text.replace(/<svg_overlay>[\s\S]*?<\/svg_overlay>/gi, '').trim(),
    provider: 'anthropic',
    model
  };
}

function resolveAutoModel(providerId: string, configuredModel: string | undefined, payload: Record<string, unknown>): string {
  if (configuredModel && configuredModel !== 'auto') return configuredModel;
  const attList = Array.isArray(payload.attachments) ? payload.attachments : [];
  const attCount = attList.length;
  const hasFontTransfer = attList.some((a: { tag?: string }) => a?.tag === '@fontref');
  const regCount = Array.isArray(payload.regions) ? payload.regions.length : 0;
  const qCount = Array.isArray(payload.queue) ? payload.queue.length : 0;
  const promptLen = String(payload.prompt || '').trim().length;

  if (providerId === 'google') {
    if (hasFontTransfer || attCount >= 2 || regCount >= 3 || qCount >= 2 || promptLen > 220) return 'gemini-3-pro-image';
    return 'gemini-3.1-flash-image';
  }
  if (providerId === 'openai') {
    if (hasFontTransfer || attCount >= 2 || regCount >= 3 || qCount >= 2 || promptLen > 220) return 'gpt-image-2.6-sunburst';
    return 'gpt-image-2.6-flare';
  }
  if (providerId === 'anthropic') {
    if (attCount === 0 && regCount === 0 && promptLen < 90) return 'claude-3-5-haiku-latest';
    return 'claude-sonnet-4-20250514';
  }
  return configuredModel || '';
}

export async function runAiEdit(
  serverAvailable: boolean,
  payload: Record<string, unknown>
): Promise<{
  images: string[];
  textReply?: string;
  svgOverlay?: string | null;
  refinedPrompt?: string | null;
  provider: string;
  model: string;
}> {
  if (serverAvailable) {
    const pid = String(payload.providerId || '');
    if (pid.startsWith('agent:')) {
      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: headersWithPin({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...payload, agentId: pid.slice('agent:'.length) })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Coding agent could not finish this edit');
      return data;
    }
    const res = await fetch('/api/edit', {
      method: 'POST',
      headers: headersWithPin({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not complete this edit');
    return data;
  }

  const raw = readBrowserVault();
  const providerId = String(payload.providerId || raw.activeProvider || 'google');

  if (providerId.startsWith('agent:')) {
    const rawAgentId = providerId.slice('agent:'.length);
    const agentName =
      rawAgentId === 'antigravity'
        ? 'Antigravity'
        : rawAgentId === 'claude-code'
          ? 'Claude Code'
          : rawAgentId === 'codex'
            ? 'Codex'
            : rawAgentId === 'opencode'
              ? 'OpenCode'
              : rawAgentId;

    const fullPrompt = buildCompositePrompt({
      prompt: payload.prompt as string,
      style: payload.style as string,
      attachments: (payload.attachments as AttachmentItem[]) || [],
      regions: (payload.regions as EditRegion[]) || [],
      queue: (payload.queue as QueuedEdit[]) || []
    });

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(fullPrompt);
      }
    } catch {
      // ignore clipboard error
    }

    return {
      images: [],
      textReply: `Copied edit to clipboard! Switch to terminal where ${agentName} is waiting and paste it to apply your edit.`,
      provider: agentName,
      model: 'CLI Agent'
    };
  }

  const key = raw.keys?.[providerId];

  if (!key) {
    throw new Error('Add an API key in Settings to run AI edits, or use the offline tools in the toolbar.');
  }

  const fullPrompt = buildCompositePrompt({
    prompt: payload.prompt as string,
    style: payload.style as string,
    attachments: payload.attachments as AttachmentItem[],
    regions: payload.regions as EditRegion[],
    queue: payload.queue as QueuedEdit[]
  });

  if (providerId === 'custom') {
    const ck = raw.customKey || {};
    if (!ck.address || !ck.model) throw new Error('Set up Your own key in Settings first.');
    if (ck.format === 'openai-responses') return callOpenAIResponses({ key, model: ck.model, address: ck.address, fullPrompt, payload });
    if (ck.format === 'openai-images') return callOpenAIImages({ key, model: ck.model, address: ck.address, fullPrompt, payload });
    if (ck.format === 'anthropic-messages') return callAnthropic({ key, model: ck.model, address: ck.address, fullPrompt, payload });
    if (ck.format === 'google-gemini') return callGoogle({ key, model: ck.model, address: ck.address, fullPrompt, payload });

    // openai-chat
    const cleanAddr = String(ck.address).replace(/\/$/, '');
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: fullPrompt }];
    for (const u of [payload.baseImageDataUrl, payload.annotatedDataUrl, ...((payload.attachments as AttachmentItem[]) || []).map((a) => a.dataUrl)]) {
      if (typeof u === 'string' && u) content.push({ type: 'image_url', image_url: { url: u } });
    }
    const res = await fetch(`${cleanAddr}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ck.model, messages: [{ role: 'user', content }], modalities: ['image', 'text'] })
    });
    if (!res.ok) throw new Error(friendlyApiError(ck.name || ck.model, res.status, await res.text()));
    const data = await res.json();
    const msg = data.choices?.[0]?.message || {};
    const images = (msg.images || []).map((i: { image_url?: { url?: string }; url?: string }) => i.image_url?.url || i.url).filter(Boolean);
    return { images, textReply: typeof msg.content === 'string' ? msg.content : 'Done.', provider: 'custom', model: ck.model };
  }

  if (providerId === 'google') {
    const model = resolveAutoModel('google', normalizeModel('google', raw.models?.google, 'auto'), payload);
    return callGoogle({ key, model, fullPrompt, payload });
  }

  if (providerId === 'openai') {
    const model = resolveAutoModel('openai', normalizeModel('openai', raw.models?.openai, 'auto'), payload);
    return callOpenAIImages({ key, model, fullPrompt, payload });
  }

  if (providerId === 'anthropic') {
    const model = resolveAutoModel('anthropic', raw.models?.anthropic || 'auto', payload);
    return callAnthropic({ key, model, fullPrompt, payload });
  }

  throw new Error('Choose a valid key in Settings.');
}

const DETECT_PROMPT =
  'Detect ONLY up to 5 separate, distinct top-level subjects or objects in this image (e.g., person/man/woman, snow leopard, dog, car, building — never a whole-image background box). ' +
  'NEVER detect sub-parts, clothing, or accessories inside an already-detected person (do NOT return face, hair, sunglasses, glasses, scarf, jacket, shirt, hat, or watch). ' +
  'For each distinct subject, return ONLY a JSON object with "label" (1-3 words) and "box_2d" (tight [ymin, xmin, ymax, xmax] integers 0..1000). ' +
  'Return ONLY a JSON array.';

function buildDetectPrompt(knownTexts?: string[], targetBbox?: BBox, facesOnly?: boolean): string {
  if (facesOnly) {
    return (
      'Detect ONLY every human face/head visible in this image (including small, side-profile, or partially visible faces). ' +
      'Return ONLY a JSON array with keys "label" ("face") and "box_2d" ([ymin, xmin, ymax, xmax] integers 0..1000 tightly enclosing each person\'s face, hair, and chin). ' +
      'If no human faces are visible, return [].'
    );
  }
  if (targetBbox) {
    const ymin = Math.round(targetBbox.y * 1000);
    const xmin = Math.round(targetBbox.x * 1000);
    const ymax = Math.round((targetBbox.y + targetBbox.h) * 1000);
    const xmax = Math.round((targetBbox.x + targetBbox.w) * 1000);
    return (
      `The user highlighted a missed object inside region box_2d=[${ymin}, ${xmin}, ${ymax}, ${xmax}] (normalized 0..1000). ` +
      `Identify ONLY that 1 specific object/subject inside or overlapping that region. ` +
      `Return ONLY a JSON array with 1 object: [{"label": "1-3 words", "box_2d": [ymin, xmin, ymax, xmax]}].`
    );
  }
  const clean = (knownTexts || []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 5);
  if (!clean.length) return DETECT_PROMPT;
  return (
    `${DETECT_PROMPT} ` +
    `ALSO detect ONLY these user-generated text overlays if visible in the image: ${clean.map((t) => `"${t}"`).join(', ')} ` +
    `(include each visible one with its tight box_2d and label so the user can move or remove it; NEVER detect unrelated background signs or random text).`
  );
}

async function downscaleForVision(dataUrl: string, maxDim = 640): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || 512;
      const h = img.naturalHeight || 512;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const tw = Math.max(1, Math.round(w * scale));
      const th = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      try {
        ctx.drawImage(img, 0, 0, tw, th);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function parseDetectedObjects(rawText: string): DetectedObject[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = cleaned.match(/\[[\s\S]*\]/);
  const jsonStr = match ? match[0] : cleaned;
  let arr: unknown;
  try {
    arr = JSON.parse(jsonStr);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];

  const results: DetectedObject[] = [];
  for (let i = 0; i < arr.length && results.length < 12; i++) {
    const item = arr[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label || item.name || '').trim();
    const box = Array.isArray(item.box_2d) ? item.box_2d : Array.isArray(item.bbox) ? item.bbox : null;
    if (!label || !box || box.length < 4) continue;
    let [ymin, xmin, ymax, xmax] = box.map(Number);
    if ([ymin, xmin, ymax, xmax].some((n) => !Number.isFinite(n))) continue;
    // Support either 0..1000 or 0..1 coordinates
    if (Math.max(ymin, xmin, ymax, xmax) > 1.5) {
      ymin /= 1000;
      xmin /= 1000;
      ymax /= 1000;
      xmax /= 1000;
    }
    const x = Math.max(0, Math.min(1, xmin));
    const y = Math.max(0, Math.min(1, ymin));
    const w = Math.max(0, Math.min(1 - x, xmax - x));
    const h = Math.max(0, Math.min(1 - y, ymax - y));
    if (w < 0.025 || h < 0.025 || w * h > 0.82) continue;
    const rawContour = Array.isArray(item.contour) ? item.contour : null;
    const contour = rawContour
      ? rawContour
          .map((pt) => {
            if (!Array.isArray(pt) || pt.length < 2) return null;
            let [py, px] = pt.map(Number);
            if (!Number.isFinite(py) || !Number.isFinite(px)) return null;
            if (py > 1.5 || px > 1.5) {
              py /= 1000;
              px /= 1000;
            }
            return { x: Math.max(0, Math.min(1, px)), y: Math.max(0, Math.min(1, py)) };
          })
          .filter((p): p is { x: number; y: number } => Boolean(p))
      : undefined;
    results.push({ id: `obj-${Date.now()}-${i}`, label, bbox: { x, y, w, h }, ...(contour && contour.length >= 3 ? { contour } : {}) });
  }
  return results;
}

export async function detectObjectsWithAi(
  serverAvailable: boolean,
  payload: { providerId?: string; baseImageDataUrl: string; knownTexts?: string[]; targetBbox?: BBox; facesOnly?: boolean }
): Promise<DetectedObject[]> {
  const compactImage = await downscaleForVision(payload.baseImageDataUrl);
  const promptText = buildDetectPrompt(payload.knownTexts, payload.targetBbox, payload.facesOnly);

  if (serverAvailable) {
    const res = await fetch('/api/detect-objects', {
      method: 'POST',
      headers: headersWithPin({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        providerId: payload.providerId,
        baseImageDataUrl: compactImage,
        knownTexts: payload.knownTexts || [],
        targetBbox: payload.targetBbox,
        facesOnly: Boolean(payload.facesOnly)
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not scan objects');
    return Array.isArray(data.objects) ? data.objects : [];
  }

  const raw = readBrowserVault();
  const providerId = String(payload.providerId || raw.activeProvider || 'google');
  const effectiveId = providerId.startsWith('agent:') ? 'google' : providerId;
  const key = raw.keys?.[effectiveId];
  if (!key) {
    throw new Error('Add an AI API key in Settings to scan objects.');
  }

  const m = compactImage.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) throw new Error('Invalid image format for object scan.');

  if (effectiveId === 'google' || (effectiveId === 'custom' && raw.customKey?.format === 'google-gemini')) {
    const addr = effectiveId === 'custom' ? String(raw.customKey?.address || '').replace(/\/$/, '') : 'https://generativelanguage.googleapis.com/v1beta';
    const model = effectiveId === 'custom' ? raw.customKey?.model || 'gemini-3.8-flash' : 'gemini-3.8-flash';
    const res = await fetch(`${addr}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ inlineData: { mimeType: m[1], data: m[2] } }, { text: promptText }]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          maxOutputTokens: 1024,
          thinkingConfig: { thinkingBudget: 0 }
        }
      })
    });
    if (!res.ok) throw new Error(friendlyApiError('Google Gemini', res.status, await res.text()));
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('\n') || '';
    return parseDetectedObjects(text);
  }

  if (effectiveId === 'anthropic' || (effectiveId === 'custom' && raw.customKey?.format === 'anthropic-messages')) {
    const addr = effectiveId === 'custom' ? String(raw.customKey?.address || '').replace(/\/$/, '') : 'https://api.anthropic.com';
    const model = effectiveId === 'custom' ? raw.customKey?.model || 'claude-sonnet-4-20250514' : raw.models?.anthropic || 'claude-sonnet-4-20250514';
    const res = await fetch(`${addr}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model,
        max_tokens: 800,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
              { type: 'text', text: DETECT_PROMPT }
            ]
          }
        ]
      })
    });
    if (!res.ok) throw new Error(friendlyApiError('Anthropic Claude', res.status, await res.text()));
    const data = await res.json();
    const text = (data.content || []).filter((c: { type?: string }) => c.type === 'text').map((c: { text?: string }) => c.text || '').join('\n');
    return parseDetectedObjects(text);
  }

  // OpenAI or OpenAI-compatible custom endpoint
  const addr =
    effectiveId === 'custom'
      ? String(raw.customKey?.address || 'https://api.openai.com/v1').replace(/\/$/, '')
      : 'https://api.openai.com/v1';
  const model = effectiveId === 'custom' ? raw.customKey?.model || 'gpt-4o-mini' : 'gpt-4o-mini';
  const res = await fetch(`${addr}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 800,
      temperature: 0.1,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: compactImage } },
            { type: 'text', text: DETECT_PROMPT }
          ]
        }
      ]
    })
  });
  if (!res.ok) throw new Error(friendlyApiError(effectiveId === 'custom' ? raw.customKey?.name || model : 'OpenAI', res.status, await res.text()));
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || '';
  return parseDetectedObjects(text);
}
