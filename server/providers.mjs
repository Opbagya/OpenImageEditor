import { resolveProviderKey, readVaultRaw, PROVIDER_CATALOG } from './vault.mjs';

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2], buffer: Buffer.from(match[2], 'base64') };
}

function friendlyServerApiError(providerLabel, status, bodyText) {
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
      return `${providerLabel}: ${msg.split('\n')[0].slice(0, 180)}`;
    }
  } catch {
    // Plain text fallback
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} did not accept this API key. Check your key in Settings.`;
  }
  return `${providerLabel} could not complete this request (${status}).`;
}

function buildCompositePrompt({ prompt, style, attachments = [], regions = [], queue = [] }) {
  const sections = [];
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
      return `- Selection #${idx + 1} (${r.tool}, label: ${r.label || `Region ${idx + 1}`}): box_2d=[${ymin}, ${xmin}, ${ymax}, ${xmax}] (x=${Math.round(r.bbox.x * 100)}%, y=${Math.round(r.bbox.y * 100)}%, w=${Math.round(r.bbox.w * 100)}%, h=${Math.round(r.bbox.h * 100)}%)${r.instruction ? ` — requested edit: "${r.instruction}"` : ''}`;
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

function resolveAutoModel(providerId, configuredModel, payload = {}) {
  if (configuredModel && configuredModel !== 'auto') return configuredModel;
  const attList = Array.isArray(payload.attachments) ? payload.attachments : [];
  const attCount = attList.length;
  const hasFontTransfer = attList.some((a) => a?.tag === '@fontref');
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
  return configuredModel;
}

async function getConfigFor(providerId, payload = {}) {
  const meta = PROVIDER_CATALOG.find((p) => p.id === providerId);
  const raw = await readVaultRaw();
  const resolved = await resolveProviderKey(providerId);
  let model = raw.models[providerId] || meta?.defaultModel;
  if (providerId === 'google' && model?.startsWith('imagen-')) model = 'auto';
  if (providerId === 'openai' && model === 'gpt-image-1') model = 'auto';
  model = resolveAutoModel(providerId, model, payload);
  return {
    meta,
    key: resolved.key,
    source: resolved.source,
    model,
    baseUrl: raw.baseUrls[providerId] || '',
    customKey: raw.customKey
  };
}

export async function testProviderConnection(providerId) {
  const cfg = await getConfigFor(providerId, payload);
  if (cfg.source === 'locked') return { ok: false, error: 'Vault is locked.' };

  if (providerId === 'custom') {
    const ck = cfg.customKey;
    if (!ck?.address || !ck?.model) return { ok: false, error: 'Enter Address and Model first.' };
    if (!cfg.key) return { ok: false, error: 'Paste your API key first.' };
    const cleanAddr = ck.address.replace(/\/$/, '');
    const headers =
      ck.format === 'anthropic-messages'
        ? { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' }
        : ck.format === 'google-gemini'
          ? { 'x-goog-api-key': cfg.key }
          : { Authorization: `Bearer ${cfg.key}` };
    const checkUrl = ck.format === 'google-gemini' ? `${cleanAddr}/models` : `${cleanAddr}/models`;
    const res = await fetch(checkUrl, { headers }).catch(() => null);
    if (!res || !res.ok) return { ok: false, error: `Could not verify ${cleanAddr} (${res ? res.status : 'unreachable'}).` };
    return { ok: true, message: `Connected to ${ck.name || ck.model}` };
  }

  if (!cfg.key) return { ok: false, error: 'Paste an API key first.' };

  if (providerId === 'google') {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': cfg.key }
    });
    if (!res.ok) return { ok: false, error: `Google did not accept this key (${res.status}).` };
    return { ok: true, message: `Connected to Google Gemini (${cfg.model})` };
  }

  if (providerId === 'openai') {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${cfg.key}` }
    });
    if (!res.ok) return { ok: false, error: `OpenAI did not accept this key (${res.status}).` };
    return { ok: true, message: `Connected to OpenAI (${cfg.model})` };
  }

  if (providerId === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/models', {
      headers: { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' }
    });
    if (!res.ok) return { ok: false, error: `Anthropic did not accept this key (${res.status}).` };
    return { ok: true, message: `Connected to Anthropic Claude (${cfg.model})` };
  }

  return { ok: false, error: 'Unsupported provider' };
}

async function runGoogleImage({ cfg, fullPrompt, baseImageDataUrl, annotatedDataUrl, attachments, faceReferences, baseAddress = 'https://generativelanguage.googleapis.com/v1beta' }) {
  const parts = [];
  const baseParsed = parseDataUrl(baseImageDataUrl);
  const annotatedParsed = parseDataUrl(annotatedDataUrl);

  if (baseParsed) {
    parts.push({ text: 'Base canvas image to edit:' });
    parts.push({ inlineData: { mimeType: baseParsed.mimeType, data: baseParsed.base64 } });
  }
  if (annotatedParsed) {
    parts.push({ text: 'Highlighted areas to edit:' });
    parts.push({ inlineData: { mimeType: annotatedParsed.mimeType, data: annotatedParsed.base64 } });
  }
  const faceRefs = Array.isArray(faceReferences) ? faceReferences : [];
  faceRefs.forEach((fUrl, idx) => {
    const parsedFace = parseDataUrl(fUrl);
    if (parsedFace) {
      parts.push({
        text: `CLOSE-UP IDENTITY REFERENCE #${idx + 1} (keep this exact face, eyes, eyebrows, nose, lips, jawline, expression & natural skin texture 100% unchanged):`
      });
      parts.push({ inlineData: { mimeType: parsedFace.mimeType, data: parsedFace.base64 } });
    }
  });
  for (const att of attachments || []) {
    const parsed = parseDataUrl(att.dataUrl);
    if (parsed) {
      parts.push({ text: `Reference image ${att.tag} (${att.name}):` });
      parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } });
    }
  }
  parts.push({ text: fullPrompt });

  const model = cfg.model || 'gemini-3.1-flash-image';
  const cleanBase = baseAddress.replace(/\/$/, '');
  const endpoint = `${cleanBase}/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
    })
  });

  if (!res.ok) throw new Error(friendlyServerApiError('Google Gemini', res.status, await res.text()));
  const data = await res.json();
  const images = [];
  let textReply = '';
  for (const cand of data?.candidates || []) {
    for (const part of cand?.content?.parts || []) {
      if (part.inlineData?.data) images.push(`data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`);
      else if (part.text) textReply += part.text + '\n';
    }
  }
  return { images, textReply: textReply.trim(), provider: 'google', model };
}

async function runOpenAIImages({ cfg, fullPrompt, baseImageDataUrl, annotatedDataUrl, attachments, baseAddress = 'https://api.openai.com/v1' }) {
  const model = cfg.model || 'gpt-image-2.6-flare';
  const cleanBase = baseAddress.replace(/\/$/, '');
  const baseParsed = parseDataUrl(baseImageDataUrl);

  if (!baseParsed) {
    const res = await fetch(`${cleanBase}/images/generations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: fullPrompt, n: 1, size: '1024x1024' })
    });
    if (!res.ok) throw new Error(friendlyServerApiError('OpenAI', res.status, await res.text()));
    const data = await res.json();
    const images = (data.data || []).map((d) => (d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url)).filter(Boolean);
    return { images, textReply: 'Generated with OpenAI.', provider: 'openai', model };
  }

  const form = new FormData();
  form.append('model', model);
  form.append('prompt', fullPrompt);
  form.append('image[]', new Blob([baseParsed.buffer], { type: baseParsed.mimeType }), 'canvas.png');
  for (const att of attachments || []) {
    const p = parseDataUrl(att.dataUrl);
    if (p) form.append('image[]', new Blob([p.buffer], { type: p.mimeType }), `${att.tag.replace('@', '')}.png`);
  }
  const markupParsed = parseDataUrl(annotatedDataUrl);
  if (markupParsed) {
    form.append('markup', new Blob([markupParsed.buffer], { type: 'image/png' }), 'markup.png');
  }

  const res = await fetch(`${cleanBase}/images/edits`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.key}` },
    body: form
  });
  if (!res.ok) throw new Error(friendlyServerApiError('OpenAI', res.status, await res.text()));
  const data = await res.json();
  const images = (data.data || []).map((d) => (d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url)).filter(Boolean);
  return { images, textReply: 'Edited with OpenAI.', provider: 'openai', model };
}

async function runOpenAIResponses({ cfg, fullPrompt, baseImageDataUrl, annotatedDataUrl, attachments, baseAddress = 'https://api.openai.com/v1' }) {
  const cleanBase = baseAddress.replace(/\/$/, '');
  const content = [{ type: 'input_text', text: fullPrompt }];
  for (const url of [baseImageDataUrl, annotatedDataUrl, ...(attachments || []).map((a) => a.dataUrl)]) {
    if (url) content.push({ type: 'input_image', image_url: url });
  }
  const res = await fetch(`${cleanBase}/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.model,
      input: [{ role: 'user', content }],
      tools: [{ type: 'image_generation' }]
    })
  });
  if (!res.ok) throw new Error(friendlyServerApiError('OpenAI Responses', res.status, await res.text()));
  const data = await res.json();
  const images = [];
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
  return { images, textReply: textReply.trim() || 'Completed.', provider: 'custom', model: cfg.model };
}

async function runAnthropicAgent({ cfg, fullPrompt, baseImageDataUrl, annotatedDataUrl, baseAddress = 'https://api.anthropic.com' }) {
  const cleanBase = baseAddress.replace(/\/$/, '').replace(/\/v1$/, '');
  const content = [];
  const guide = parseDataUrl(annotatedDataUrl) || parseDataUrl(baseImageDataUrl);
  if (guide) {
    content.push({ type: 'image', source: { type: 'base64', media_type: guide.mimeType, data: guide.base64 } });
  }
  content.push({
    type: 'text',
    text:
      `Analyze this image and request. If vector graphics, icons, badges, or callouts are needed, output valid SVG inside <svg_overlay>...</svg_overlay>.\n` +
      `Always also provide a refined prompt inside <refined_prompt>...</refined_prompt>.\n\n${fullPrompt}`
  });

  const res = await fetch(`${cleanBase}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': cfg.key,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: cfg.model || 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [{ role: 'user', content }]
    })
  });
  if (!res.ok) throw new Error(friendlyServerApiError('Claude', res.status, await res.text()));
  const data = await res.json();
  const text = (data.content || []).map((c) => c.text || '').join('\n');
  const svgMatch = text.match(/<svg_overlay>([\s\S]*?)<\/svg_overlay>/i);
  const refinedMatch = text.match(/<refined_prompt>([\s\S]*?)<\/refined_prompt>/i);

  return {
    images: [],
    svgOverlay: svgMatch ? svgMatch[1].trim() : null,
    refinedPrompt: refinedMatch ? refinedMatch[1].trim() : null,
    textReply: text.replace(/<svg_overlay>[\s\S]*?<\/svg_overlay>/gi, '').trim(),
    provider: 'anthropic',
    model: cfg.model
  };
}

export async function runImageEditJob(payload) {
  const vault = await readVaultRaw();
  const providerId = payload.providerId || vault.activeProvider || 'google';
  const cfg = await getConfigFor(providerId, payload);

  if (cfg.source === 'locked') throw new Error('Vault is locked.');
  if (!cfg.key) throw new Error('Add an API key in Settings to run AI edits.');

  const fullPrompt = buildCompositePrompt(payload);

  if (providerId === 'custom') {
    const ck = cfg.customKey;
    if (!ck?.address || !ck?.model) throw new Error('Set up Your own key in Settings first.');
    const customCfg = { ...cfg, model: ck.model };
    if (ck.format === 'openai-responses') return runOpenAIResponses({ cfg: customCfg, fullPrompt, ...payload, baseAddress: ck.address });
    if (ck.format === 'openai-images') return runOpenAIImages({ cfg: customCfg, fullPrompt, ...payload, baseAddress: ck.address });
    if (ck.format === 'anthropic-messages') return runAnthropicAgent({ cfg: customCfg, fullPrompt, ...payload, baseAddress: ck.address });
    if (ck.format === 'google-gemini') return runGoogleImage({ cfg: customCfg, fullPrompt, ...payload, baseAddress: ck.address });
    // openai-chat
    const cleanBase = ck.address.replace(/\/$/, '');
    const content = [{ type: 'text', text: fullPrompt }];
    for (const u of [payload.baseImageDataUrl, payload.annotatedDataUrl, ...(payload.attachments || []).map((a) => a.dataUrl)]) {
      if (u) content.push({ type: 'image_url', image_url: { url: u } });
    }
    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ck.model, messages: [{ role: 'user', content }], modalities: ['image', 'text'] })
    });
    if (!res.ok) throw new Error(friendlyServerApiError(ck.name || ck.model, res.status, await res.text()));
    const data = await res.json();
    const msg = data.choices?.[0]?.message || {};
    const images = (msg.images || []).map((i) => i.image_url?.url || i.url).filter(Boolean);
    return { images, textReply: typeof msg.content === 'string' ? msg.content : 'Done.', provider: 'custom', model: ck.model };
  }

  if (providerId === 'google') return runGoogleImage({ cfg, fullPrompt, ...payload });
  if (providerId === 'openai') return runOpenAIImages({ cfg, fullPrompt, ...payload });
  if (providerId === 'anthropic') return runAnthropicAgent({ cfg, fullPrompt, ...payload });

  throw new Error(`Unsupported provider: ${providerId}`);
}

const DETECT_PROMPT =
  'Detect ONLY up to 5 separate, distinct top-level subjects or objects in this image (e.g., person/man/woman, snow leopard, dog, car, building — never a whole-image background box). ' +
  'NEVER detect sub-parts, clothing, or accessories inside an already-detected person (do NOT return face, hair, sunglasses, glasses, scarf, jacket, shirt, hat, or watch). ' +
  'For each distinct subject, return ONLY a JSON object with "label" (1-3 words) and "box_2d" (tight [ymin, xmin, ymax, xmax] integers 0..1000). ' +
  'Return ONLY a JSON array.';

function buildDetectPrompt(knownTexts, targetBbox, facesOnly) {
  if (facesOnly) {
    return (
      'Detect ONLY every human face/head visible in this image (including small, side-profile, or partially visible faces). ' +
      'Return ONLY a JSON array with keys "label" ("face") and "box_2d" ([ymin, xmin, ymax, xmax] integers 0..1000 tightly enclosing each person\'s face, hair, and chin). ' +
      'If no human faces are visible, return [].'
    );
  }
  if (targetBbox && typeof targetBbox === 'object') {
    const ymin = Math.round((targetBbox.y || 0) * 1000);
    const xmin = Math.round((targetBbox.x || 0) * 1000);
    const ymax = Math.round(((targetBbox.y || 0) + (targetBbox.h || 0.1)) * 1000);
    const xmax = Math.round(((targetBbox.x || 0) + (targetBbox.w || 0.1)) * 1000);
    return (
      `The user highlighted a missed object inside region box_2d=[${ymin}, ${xmin}, ${ymax}, ${xmax}] (normalized 0..1000). ` +
      `Identify ONLY that 1 specific object/subject inside or overlapping that region. ` +
      `Return ONLY a JSON array with 1 object: [{"label": "1-3 words", "box_2d": [ymin, xmin, ymax, xmax]}].`
    );
  }
  const clean = Array.isArray(knownTexts)
    ? knownTexts.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 5)
    : [];
  if (!clean.length) return DETECT_PROMPT;
  return (
    `${DETECT_PROMPT} ` +
    `ALSO detect ONLY these user-generated text overlays if visible in the image: ${clean.map((t) => `"${t}"`).join(', ')} ` +
    `(include each visible one with its tight box_2d and label so the user can move or remove it; NEVER detect unrelated background signs or random text).`
  );
}

function parseDetectedObjectsServer(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = cleaned.match(/\[[\s\S]*\]/);
  let arr;
  try {
    arr = JSON.parse(match ? match[0] : cleaned);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const results = [];
  for (let i = 0; i < arr.length && results.length < 10; i++) {
    const item = arr[i];
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label || item.name || '').trim();
    const box = Array.isArray(item.box_2d) ? item.box_2d : Array.isArray(item.bbox) ? item.bbox : null;
    if (!label || !box || box.length < 4) continue;
    let [ymin, xmin, ymax, xmax] = box.map(Number);
    if ([ymin, xmin, ymax, xmax].some((n) => !Number.isFinite(n))) continue;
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
          .filter(Boolean)
      : undefined;
    results.push({ id: `obj-${Date.now()}-${i}`, label, bbox: { x, y, w, h }, ...(contour && contour.length >= 3 ? { contour } : {}) });
  }
  return results;
}

export async function detectObjectsJob({ providerId, baseImageDataUrl, knownTexts, targetBbox, facesOnly }) {
  const vault = await readVaultRaw();
  const pid = String(providerId || vault.activeProvider || 'google');
  const effectiveId = pid.startsWith('agent:') ? 'google' : pid;
  const cfg = await getConfigFor(effectiveId);
  if (cfg.source === 'locked') throw new Error('Vault is locked.');
  if (!cfg.key) throw new Error('Add an API key in Settings to scan objects.');

  const m = String(baseImageDataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) throw new Error('Invalid image for object scan.');
  const promptText = buildDetectPrompt(knownTexts, targetBbox, facesOnly);

  if (effectiveId === 'google' || (effectiveId === 'custom' && cfg.customKey?.format === 'google-gemini')) {
    const addr = effectiveId === 'custom' ? String(cfg.customKey?.address || '').replace(/\/$/, '') : 'https://generativelanguage.googleapis.com/v1beta';
    const model = effectiveId === 'custom' ? cfg.customKey?.model || 'gemini-3.8-flash' : 'gemini-3.8-flash';
    const res = await fetch(`${addr}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType: m[1], data: m[2] } }, { text: promptText }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          maxOutputTokens: 1024,
          thinkingConfig: { thinkingBudget: 0 }
        }
      })
    });
    if (!res.ok) throw new Error(friendlyServerApiError('Google Gemini', res.status, await res.text()));
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
    return parseDetectedObjectsServer(text);
  }

  if (effectiveId === 'anthropic' || (effectiveId === 'custom' && cfg.customKey?.format === 'anthropic-messages')) {
    const addr = effectiveId === 'custom' ? String(cfg.customKey?.address || '').replace(/\/$/, '') : 'https://api.anthropic.com';
    const model = effectiveId === 'custom' ? cfg.customKey?.model || 'claude-sonnet-4-20250514' : cfg.model || 'claude-sonnet-4-20250514';
    const res = await fetch(`${addr}/v1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        max_tokens: 800,
        messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }, { type: 'text', text: DETECT_PROMPT }] }]
      })
    });
    if (!res.ok) throw new Error(friendlyServerApiError('Anthropic Claude', res.status, await res.text()));
    const data = await res.json();
    const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text || '').join('\n');
    return parseDetectedObjectsServer(text);
  }

  const addr = effectiveId === 'custom' ? String(cfg.customKey?.address || 'https://api.openai.com/v1').replace(/\/$/, '') : 'https://api.openai.com/v1';
  const model = effectiveId === 'custom' ? cfg.customKey?.model || 'gpt-4o-mini' : 'gpt-4o-mini';
  const res = await fetch(`${addr}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 800,
      temperature: 0.1,
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: baseImageDataUrl } }, { type: 'text', text: DETECT_PROMPT }] }]
    })
  });
  if (!res.ok) throw new Error(friendlyServerApiError('OpenAI', res.status, await res.text()));
  const data = await res.json();
  return parseDetectedObjectsServer(data.choices?.[0]?.message?.content || '');
}
