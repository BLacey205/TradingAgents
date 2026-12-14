// Script adapter (Gemini). Reads channel.json (niche, offer, guardrails) and $TOPIC, writes
//   research.json  - the angle the script takes
//   script.json    - scenes: {heading, narration, visual}, plus review fields
//   metadata.json  - title, description (offer block added by code, never by the model), tags
//   review-notes.md - what a human must check at the review gate
// Stage research and script share this adapter: STAGE=research writes only research.json.
//
// Env: GEMINI_API_KEY (or GOOGLE_API_KEY), GEMINI_TEXT_MODEL (default gemini-flash-latest),
//      GEMINI_BASE_URL (testing), PROFILE (longform|shorts)
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const PLACEHOLDER = 'OFFER_URL_PLACEHOLDER';

function systemPrompt(channel, profile) {
  const shorts = profile === 'shorts';
  return [
    `You write scripts for a faceless narrated YouTube channel.`,
    `Niche: ${channel.niche}.`,
    `Formats: ${channel.formats.join('; ')}.`,
    `Each video must have its own specific angle and real value for the viewer; never write generic template filler.`,
    `Guardrails (hard rules): ${channel.guardrails.join('. ')}.`,
    `Prefer invented characters. Any invented character or brand must be flagged fictional in "fictional". If you name a REAL brand or company, list each factual claim about it in "real_brand_claims"; if you are not certain a claim is true, do not make it.`,
    shorts
      ? `Format: a vertical Short, 4 or 5 scenes, 35-50 seconds of narration in total (about 90-130 words). Hook in the first sentence. Do not include any URL or ask viewers to click a link; end by telling them to watch the full video linked below the Short.`
      : `Format: a long-form video, 6 to 8 scenes, 2-3 minutes of narration (about 300-450 words). Hook in the first sentence. Close with a one-sentence soft mention of the playbook "${channel.offer.name}" without a URL (the link is added separately).`,
    `Narration is spoken text only: no stage directions, no emoji, numbers spelled the way they are spoken. Each scene's "visual" is a concrete image description for an illustrator: no text, logos or real people.`,
    `Return JSON only.`
  ].join('\n');
}

const SCHEMA = {
  type: 'object',
  properties: {
    angle: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    fictional: { type: 'array', items: { type: 'string' } },
    real_brand_claims: { type: 'array', items: { type: 'object', properties: { brand: { type: 'string' }, claim: { type: 'string' } }, required: ['brand', 'claim'] } },
    scenes: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, narration: { type: 'string' }, visual: { type: 'string' } }, required: ['heading', 'narration', 'visual'] } }
  },
  required: ['angle', 'title', 'description', 'tags', 'fictional', 'real_brand_claims', 'scenes']
};

async function generate({ topic, channel, profile, env }) {
  const model = env.GEMINI_TEXT_MODEL || 'gemini-flash-latest';
  const base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const key = env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY (or GOOGLE_API_KEY) is not set');
  let last;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt(channel, profile) }] },
        contents: [{ parts: [{ text: `Topic for this video: ${topic}` }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.9 }
      })
    });
    const text = await res.text();
    if (res.ok) {
      const part = JSON.parse(text).candidates?.[0]?.content?.parts?.find(p => p.text);
      if (!part) throw new Error('Gemini returned no text');
      return JSON.parse(part.text);
    }
    last = new Error(`${res.status} from Gemini: ${text.slice(0, 300)}`);
    if (res.status !== 429 && res.status < 500) throw last;
    await new Promise(r => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw last;
}

function validate(out, profile) {
  const shorts = profile === 'shorts';
  const [min, max] = shorts ? [3, 6] : [5, 9];
  if (!Array.isArray(out.scenes) || out.scenes.length < min || out.scenes.length > max) {
    throw new Error(`Expected ${min}-${max} scenes, got ${out.scenes?.length}`);
  }
  for (const [i, s] of out.scenes.entries()) {
    if (!s.narration?.trim() || !s.visual?.trim() || !s.heading?.trim()) throw new Error(`Scene ${i + 1} is incomplete`);
    if (/https?:\/\/|www\./i.test(s.narration)) throw new Error(`Scene ${i + 1} narration contains a URL`);
  }
  const words = out.scenes.reduce((n, s) => n + s.narration.split(/\s+/).length, 0);
  const [lo, hi] = shorts ? [60, 170] : [200, 600];
  if (words < lo || words > hi) throw new Error(`Narration is ${words} words; expected ${lo}-${hi}`);
  return words;
}

// The model writes the body; code adds the offer block, fiction notice and disclosures.
function buildDescription(body, out, channel, profile) {
  const lines = [body.trim()];
  if (out.fictional?.length) lines.push(`Characters in this video (${out.fictional.join(', ')}) are fictional.`);
  if (profile === 'shorts') {
    lines.push('Watch the full video for the whole story (see the related video link).');
  } else {
    lines.push(`Get the playbook: ${channel.offer.name} (${channel.offer.type}, $${channel.offer.price_usd}): ${channel.offer.url}`);
  }
  return lines.join('\n\n');
}

function reviewNotes(out, metadata, profile, channel) {
  const out_ = ['# Review notes', '', `Title: ${metadata.title}`, ''];
  out_.push('## Check before approving', '- Script matches the niche and adds real value (not generic).', '- No health, legal or financial advice.');
  out_.push('', '## Fictional characters/brands (must be labelled fictional)', ...(out.fictional.length ? out.fictional.map(f => `- ${f}`) : ['- none']));
  out_.push('', '## Claims about real brands (verify each)', ...(out.real_brand_claims.length ? out.real_brand_claims.map(c => `- ${c.brand}: ${c.claim}`) : ['- none']));
  if (profile !== 'shorts' && channel.offer.url === PLACEHOLDER) {
    out_.push('', '## Offer link', `- Still the placeholder ${PLACEHOLDER}; approval is refused until channel.json has the real URL.`);
  }
  return out_.join('\n') + '\n';
}

async function main(env = process.env) {
  const dir = env.ARTIFACTS_DIR;
  const profile = env.PROFILE || 'longform';
  const channel = JSON.parse(fs.readFileSync(path.join(root, 'channel.json'), 'utf8'));
  const research = path.join(dir, 'research.json');
  const scriptFile = path.join(dir, 'script.json');

  // One model call serves both stages: it is cached in .generated.json so a resume of the
  // script stage never pays for (or changes) the research angle.
  const cache = path.join(dir, '.generated.json');
  let out;
  if (fs.existsSync(cache)) {
    out = JSON.parse(fs.readFileSync(cache, 'utf8'));
  } else {
    out = await generate({ topic: env.TOPIC, channel, profile, env });
    validate(out, profile);
    fs.writeFileSync(cache, JSON.stringify(out));
  }
  if (env.STAGE === 'research') {
    fs.writeFileSync(research, JSON.stringify({ topic: env.TOPIC, angle: out.angle }, null, 2));
    return;
  }
  const metadata = {
    title: out.title,
    description: buildDescription(out.description, out, channel, profile),
    tags: out.tags,
    categoryId: '22',
    defaultLanguage: 'en'
  };
  fs.writeFileSync(scriptFile, JSON.stringify({
    scenes: out.scenes, fictional: out.fictional, real_brand_claims: out.real_brand_claims
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify(metadata, null, 2));
  fs.writeFileSync(path.join(dir, 'review-notes.md'), reviewNotes(out, metadata, profile, channel));
}

module.exports = { systemPrompt, validate, buildDescription, reviewNotes, generate, main };

if (require.main === module) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
