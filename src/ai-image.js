// Turns a staff photo of a dish into a menu-quality photo with Google's Nano Banana image models.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getSettings } = require('./db');
const { HttpError } = require('./errors');

const API = process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-nano-banana-2.1';
const MODELS = [
  ['gemini-nano-banana-2.1', 'Nano Banana 2.1'],
  ['gemini-3.1-flash-lite-image', 'Nano Banana 2 Lite'],
  ['gemini-3-pro-image', 'Nano Banana Pro'],
];
const TIMEOUT_MS = 120000;

// The environment variable wins so the key can be kept out of the database if preferred.
function apiKey() {
  return process.env.GEMINI_API_KEY || getSettings().gemini_api_key || '';
}

function status() {
  const s = getSettings();
  return {
    configured: Boolean(apiKey()),
    fromEnv: Boolean(process.env.GEMINI_API_KEY),
    model: s.ai_image_model || DEFAULT_MODEL,
    auto: s.ai_auto_enhance !== '0',
    models: MODELS,
  };
}

function buildPrompt({ name, description, style }) {
  const dish = [name, description].filter(Boolean).join(' – ');
  return [
    `This is a photo of a dish from our restaurant${dish ? `: "${dish}"` : ''}.`,
    'Turn it into a professional, appetizing restaurant menu photo.',
    'Keep exactly the same food, ingredients, portion size and plate. Do not add, remove or change any food item, garnish or side.',
    'Improve lighting with soft natural light, make colours fresh and true to life, sharpen details, remove clutter, hands and messy table edges.',
    style || 'Use a clean, softly blurred neutral background with a slight 45-degree angle and shallow depth of field.',
    'No text, no logos, no watermark, no people.',
  ].join(' ');
}

// Finds the last generated image in either response format (Interactions API or generateContent).
function findImage(json) {
  let found = null;
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node.type === 'image' && typeof node.data === 'string') found = { data: node.data, mime: node.mime_type || node.mimeType || 'image/png' };
    const inline = node.inlineData || node.inline_data;
    if (inline && typeof inline.data === 'string') found = { data: inline.data, mime: inline.mimeType || inline.mime_type || 'image/png' };
    Object.values(node).forEach(walk);
  };
  // Only look at the model's output so the input photo is never mistaken for the result.
  const outputs = Array.isArray(json.steps) ? json.steps.filter((s) => s.type === 'model_output') : null;
  walk(outputs && outputs.length ? outputs : json.candidates || json.outputs || json);
  return found;
}

async function post(url, key, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => ({}));
    return { res, json };
  } catch (err) {
    if (err.name === 'AbortError') throw new HttpError(504, 'aiTimeout');
    throw new HttpError(502, 'aiFailed', { detail: err.message });
  } finally {
    clearTimeout(timer);
  }
}

function apiError(res, json) {
  // Google sometimes wraps the error object in an array.
  const e = (Array.isArray(json) ? json[0] : json)?.error || {};
  const text = `${e.status || ''} ${e.message || ''} ${JSON.stringify(e.details || '')}`;
  if (res.status === 400 && /API[_ ]KEY/i.test(text)) return new HttpError(400, 'aiBadKey');
  if (res.status === 401 || res.status === 403) return new HttpError(400, 'aiBadKey');
  if (res.status === 429) return new HttpError(429, 'aiQuota');
  return new HttpError(502, 'aiFailed', { detail: e.message || `HTTP ${res.status}` });
}

async function generate({ imageBase64, mime, prompt, model, key }) {
  // Interactions API (current), as documented for the Nano Banana models.
  let { res, json } = await post(`${API}/interactions`, key, {
    model,
    input: [
      { type: 'text', text: prompt },
      { type: 'image', mime_type: mime, data: imageBase64 },
    ],
    response_format: { type: 'image', aspect_ratio: '1:1', image_size: '1K' },
  });
  // Older accounts/models may only expose generateContent.
  if (res.status === 404) {
    ({ res, json } = await post(`${API}/models/${encodeURIComponent(model)}:generateContent`, key, {
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: imageBase64 } }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } },
    }));
  }
  if (!res.ok) throw apiError(res, json);
  const image = findImage(json);
  if (!image) throw new HttpError(502, 'aiNoImage');
  return image;
}

const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

// `imageUrl` is a file already uploaded to /uploads; the AI result is saved next to it.
async function enhance({ imageUrl, name, description, uploadDir }) {
  const key = apiKey();
  if (!key) throw new HttpError(400, 'aiNotConfigured');
  const file = path.basename(String(imageUrl || ''));
  const src = path.join(uploadDir, file);
  if (!/^\/uploads\/[\w.-]+$/.test(imageUrl || '') || !fs.existsSync(src)) throw new HttpError(400, 'aiImageMissing');
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext];
  if (!mime) throw new HttpError(400, 'badImage');

  const s = getSettings();
  const image = await generate({
    imageBase64: fs.readFileSync(src).toString('base64'),
    mime,
    prompt: buildPrompt({ name, description, style: s.ai_style_prompt }),
    model: s.ai_image_model || DEFAULT_MODEL,
    key,
  });
  const out = `ai-${crypto.randomBytes(8).toString('hex')}.${MIME_EXT[image.mime] || 'png'}`;
  fs.writeFileSync(path.join(uploadDir, out), Buffer.from(image.data, 'base64'));
  return { url: `/uploads/${out}` };
}

module.exports = { enhance, status, DEFAULT_MODEL };
