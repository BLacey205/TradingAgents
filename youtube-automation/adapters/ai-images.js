// AI scene visuals: one generated image per scene (Gemini or OpenAI), written to
// $ARTIFACTS_DIR/scenes. Resume-safe: scenes that already exist are never regenerated,
// so a retry after a failure only pays for the missing images.
//
// Env: GEMINI_API_KEY | OPENAI_API_KEY   (VISUALS_PROVIDER=gemini|openai overrides auto-pick)
//      GEMINI_IMAGE_MODEL, OPENAI_IMAGE_MODEL, VISUALS_STYLE, VISUALS_MAX_SCENES, VISUALS_DRY_RUN=1
//      GEMINI_BASE_URL, OPENAI_BASE_URL (override for testing/proxies)
const fs = require('fs');
const path = require('path');

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function pickProvider(env) {
  const wanted = (env.VISUALS_PROVIDER || '').toLowerCase();
  if (wanted && wanted !== 'manual') {
    if (!['gemini', 'openai'].includes(wanted)) throw new Error(`Unknown VISUALS_PROVIDER "${wanted}"`);
    if (!env[`${wanted.toUpperCase()}_API_KEY`]) throw new Error(`${wanted.toUpperCase()}_API_KEY is not set`);
    return wanted;
  }
  if (env.GEMINI_API_KEY) return 'gemini';
  if (env.OPENAI_API_KEY) return 'openai';
  throw new Error('No image provider configured: set GEMINI_API_KEY or OPENAI_API_KEY');
}

function buildPrompt(scene, style) {
  const subject = scene.visual || `${scene.heading}. ${scene.narration}`;
  return `${style}. Subject: ${subject}. No text, captions, logos or watermarks in the image.`;
}

async function withRetry(fn, attempts = 3) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    try { return await fn(); } catch (error) {
      last = error;
      if (!error.retryable || i === attempts) break;
      await new Promise(r => setTimeout(r, 500 * 2 ** i));
    }
  }
  throw last;
}

async function post(url, headers, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) {
    const error = new Error(`${res.status} from ${new URL(url).host}: ${text.slice(0, 300)}`);
    error.retryable = res.status === 429 || res.status >= 500;
    throw error;
  }
  return JSON.parse(text);
}

async function gemini(prompt, { vertical }, env) {
  const model = env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
  const base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const data = await post(`${base}/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': env.GEMINI_API_KEY }, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: vertical ? '9:16' : '16:9' } }
  });
  const part = (data.candidates?.[0]?.content?.parts || []).find(p => (p.inlineData || p.inline_data)?.data);
  if (!part) throw new Error(`Gemini returned no image (${data.candidates?.[0]?.finishReason || 'no candidates'})`);
  const inline = part.inlineData || part.inline_data;
  return { bytes: Buffer.from(inline.data, 'base64'), mime: inline.mimeType || inline.mime_type || 'image/png' };
}

async function openai(prompt, { vertical }, env) {
  const model = env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare';
  const base = env.OPENAI_BASE_URL || 'https://api.openai.com';
  const data = await post(`${base}/v1/images/generations`, { authorization: `Bearer ${env.OPENAI_API_KEY}` }, {
    model, prompt, n: 1, size: vertical ? '1024x1536' : '1536x1024'
  });
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('OpenAI returned no image data');
  return { bytes: Buffer.from(b64, 'base64'), mime: 'image/png' };
}

async function generateScenes({ artifacts, profile, env = process.env, log = console.log }) {
  const { scenes } = JSON.parse(fs.readFileSync(path.join(artifacts, 'script.json'), 'utf8'));
  const max = parseInt(env.VISUALS_MAX_SCENES || '12', 10);
  if (scenes.length > max) throw new Error(`${scenes.length} scenes exceeds VISUALS_MAX_SCENES=${max}`);
  const style = env.VISUALS_STYLE || 'Clean modern flat illustration, bold shapes, cohesive color palette, cinematic lighting';
  const vertical = profile === 'shorts';
  const dir = path.join(artifacts, 'scenes');
  fs.mkdirSync(dir, { recursive: true });

  const prompts = scenes.map(s => buildPrompt(s, style));
  if (env.VISUALS_DRY_RUN === '1') {
    prompts.forEach((p, i) => log(`[dry run] scene ${i + 1}: ${p}`));
    return { generated: 0, skipped: 0, dryRun: true };
  }
  if ((env.VISUALS_PROVIDER || '').toLowerCase() === 'manual') {
    // No API calls: every scene image must already be in scenes/. Otherwise list what is missing.
    const have = fs.readdirSync(dir);
    const missing = scenes.map((_, i) => i).filter(i => !have.some(f => f.startsWith(`s${String(i).padStart(2, '0')}.`)));
    if (missing.length) {
      fs.writeFileSync(path.join(artifacts, 'scene-prompts.json'),
        JSON.stringify(missing.map(i => ({ scene: i + 1, file: `s${String(i).padStart(2, '0')}`, prompt: prompts[i] })), null, 2));
      throw new Error(`Manual visuals: ${missing.length} scene image(s) missing (${missing.map(i => i + 1).join(', ')}); prompts in scene-prompts.json`);
    }
    return { generated: 0, skipped: scenes.length, provider: 'manual' };
  }
  const provider = pickProvider(env);
  const generate = provider === 'gemini' ? gemini : openai;
  let generated = 0, skipped = 0;
  for (let i = 0; i < scenes.length; i++) {
    const base = `s${String(i).padStart(2, '0')}`;
    if (fs.readdirSync(dir).some(f => f.startsWith(`${base}.`))) { skipped++; continue; }
    const { bytes, mime } = await withRetry(() => generate(prompts[i], { vertical }, env));
    const ext = EXT[mime];
    if (!ext) throw new Error(`Unsupported image type ${mime}`);
    fs.writeFileSync(path.join(dir, `${base}.${ext}`), bytes);
    generated++;
    log(`scene ${i + 1}/${scenes.length} via ${provider}`);
  }
  return { generated, skipped, provider };
}

module.exports = { generateScenes, pickProvider, buildPrompt };

if (require.main === module) {
  generateScenes({ artifacts: process.env.ARTIFACTS_DIR, profile: process.env.PROFILE })
    .then(r => console.log(JSON.stringify(r)))
    .catch(e => { console.error(e.message); process.exit(1); });
}
