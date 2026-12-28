const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { validate, buildDescription, main } = require('../adapters/gemini-script');

const channel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'channel.json'), 'utf8'));
const words = n => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');
const good = (scenes = 6, per = 50) => ({
  angle: 'a', title: 'T', description: 'Body', tags: ['a', 'b', 'c'],
  fictional: ['Maya'], real_brand_claims: [],
  scenes: Array.from({ length: scenes }, (_, i) => ({ heading: `h${i}`, narration: words(per), visual: 'v' }))
});

function mock(payload, onRequest) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let b = '';
      req.on('data', c => b += c);
      req.on('end', () => {
        onRequest && onRequest(JSON.parse(b), req);
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }));
      });
    }).listen(0, () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('validate enforces scene count, word range and no URLs in narration', () => {
  assert.ok(validate(good(), 'longform') > 200);
  assert.throws(() => validate(good(2, 100), 'longform'), /scenes/);
  assert.throws(() => validate(good(6, 5), 'longform'), /words/);
  const bad = good(); bad.scenes[0].narration += ' visit https://x.com';
  assert.throws(() => validate(bad, 'longform'), /URL/);
});

test('code, not the model, adds the offer block, fiction notice and shorts rule', () => {
  const long = buildDescription('Body', good(), channel, 'longform');
  assert.match(long, /Maya\) are fictional/);
  assert.ok(long.includes(channel.offer.name) && long.includes(channel.offer.url));
  const short = buildDescription('Body', good(), channel, 'shorts');
  assert.ok(!short.includes(channel.offer.url));
  assert.match(short, /related video/);
});

test('research and script stages share one model call and write all artifacts', async () => {
  let calls = 0, request;
  const { server, base } = await mock(good(), body => { calls++; request = body; });
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-'));
    const env = { ARTIFACTS_DIR: dir, PROFILE: 'longform', TOPIC: 'my topic', GEMINI_API_KEY: 'k', GEMINI_BASE_URL: base };
    await main({ ...env, STAGE: 'research' });
    await main({ ...env, STAGE: 'script' });
    assert.strictEqual(calls, 1);
    assert.match(request.systemInstruction.parts[0].text, /no health, legal or financial advice/i);
    assert.match(request.contents[0].parts[0].text, /my topic/);
    for (const f of ['research.json', 'script.json', 'metadata.json', 'review-notes.md']) assert.ok(fs.existsSync(path.join(dir, f)), f);
    const notes = fs.readFileSync(path.join(dir, 'review-notes.md'), 'utf8');
    if (channel.offer.url === 'OFFER_URL_PLACEHOLDER') assert.match(notes, /OFFER_URL_PLACEHOLDER/);
    else assert.ok(!notes.includes('## Offer link'), 'no placeholder warning once the offer URL is real');
  } finally { server.close(); }
});

test('review approval is refused while the offer link is a placeholder', async () => {
  const orchestrator = require('../src/orchestrator');
  const state = require('../src/lib/state');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-'));
  const config = { runsDir: 'runs' };
  const dir = state.runDir(config, 'r', root);
  fs.mkdirSync(path.join(dir, 'artifacts'), { recursive: true });
  state.save(dir, { id: 'r', stages: { review: { status: 'awaiting_approval' } }, approvals: {} });
  fs.writeFileSync(path.join(dir, 'artifacts', 'metadata.normalized.json'), '{"description":"x OFFER_URL_PLACEHOLDER"}');
  assert.throws(() => orchestrator.approve({ config, root, runId: 'r', stage: 'review' }), /PLACEHOLDER/);
  orchestrator.approve({ config, root, runId: 'r', stage: 'review', allowPlaceholder: true });
  assert.ok(state.load(dir).approvals.review);
});
