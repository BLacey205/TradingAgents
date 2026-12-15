const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { generateScenes, pickProvider, buildPrompt } = require('../adapters/ai-images');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function mockServer(handler) {
  return new Promise(resolve => {
    const requests = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', () => {
        requests.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
        handler(requests.length, req, res);
      });
    }).listen(0, () => resolve({ server, requests, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

function workdir(scenes = 2) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'img-'));
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify({
    scenes: Array.from({ length: scenes }, (_, i) => ({ heading: `H${i}`, narration: `N${i}` }))
  }));
  return dir;
}
const quiet = () => {};

test('gemini: writes one image per scene, vertical aspect for shorts, key in header', async () => {
  const { server, requests, base } = await mockServer((n, req, res) => {
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }] } }] }));
  });
  try {
    const dir = workdir();
    const r = await generateScenes({ artifacts: dir, profile: 'shorts', log: quiet, env: { GEMINI_API_KEY: 'k', GEMINI_BASE_URL: base } });
    assert.strictEqual(r.generated, 2);
    assert.ok(fs.existsSync(path.join(dir, 'scenes', 's01.png')));
    assert.strictEqual(requests[0].headers['x-goog-api-key'], 'k');
    assert.strictEqual(requests[0].body.generationConfig.imageConfig.aspectRatio, '9:16');
    assert.match(requests[0].body.contents[0].parts[0].text, /No text, captions/);
  } finally { server.close(); }
});

test('openai: decodes b64_json and uses landscape size', async () => {
  const { server, requests, base } = await mockServer((n, req, res) => {
    res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }] }));
  });
  try {
    const dir = workdir(1);
    await generateScenes({ artifacts: dir, profile: 'longform', log: quiet, env: { OPENAI_API_KEY: 'k', OPENAI_BASE_URL: base } });
    assert.strictEqual(requests[0].body.size, '1536x1024');
    assert.strictEqual(requests[0].headers.authorization, 'Bearer k');
    assert.ok(fs.existsSync(path.join(dir, 'scenes', 's00.png')));
  } finally { server.close(); }
});

test('resume: existing scenes are skipped, and a 500 is retried', async () => {
  const { server, requests, base } = await mockServer((n, req, res) => {
    if (n === 1) { res.statusCode = 500; return res.end('boom'); }
    res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }] }));
  });
  try {
    const dir = workdir(2);
    fs.mkdirSync(path.join(dir, 'scenes'));
    fs.writeFileSync(path.join(dir, 'scenes', 's00.png'), PNG);
    const r = await generateScenes({ artifacts: dir, profile: 'longform', log: quiet, env: { OPENAI_API_KEY: 'k', OPENAI_BASE_URL: base } });
    assert.deepStrictEqual([r.generated, r.skipped], [1, 1]);
    assert.strictEqual(requests.length, 2);
  } finally { server.close(); }
});

test('safeguards: no key, scene cap, and dry run make no calls', async () => {
  const dir = workdir(3);
  await assert.rejects(generateScenes({ artifacts: dir, profile: 'longform', log: quiet, env: {} }), /No image provider/);
  await assert.rejects(generateScenes({ artifacts: dir, profile: 'longform', log: quiet, env: { VISUALS_MAX_SCENES: '2', GEMINI_API_KEY: 'k' } }), /exceeds/);
  const lines = [];
  const r = await generateScenes({ artifacts: dir, profile: 'longform', log: l => lines.push(l), env: { VISUALS_DRY_RUN: '1' } });
  assert.strictEqual(r.dryRun, true);
  assert.strictEqual(lines.length, 3);
  assert.throws(() => pickProvider({ VISUALS_PROVIDER: 'bogus' }), /Unknown/);
  assert.match(buildPrompt({ heading: 'a', narration: 'b', visual: 'a fox' }, 'S'), /a fox/);
});

test('manual provider makes no API call and reports missing scenes with their prompts', async () => {
  const dir = workdir(3);
  fs.mkdirSync(path.join(dir, 'scenes'));
  fs.writeFileSync(path.join(dir, 'scenes', 's00.png'), PNG);
  const env = { VISUALS_PROVIDER: 'manual', GEMINI_API_KEY: 'would-be-charged', GEMINI_BASE_URL: 'http://127.0.0.1:1' };
  await assert.rejects(generateScenes({ artifacts: dir, profile: 'longform', log: quiet, env }), /2 scene image\(s\) missing \(2, 3\)/);
  const prompts = JSON.parse(fs.readFileSync(path.join(dir, 'scene-prompts.json'), 'utf8'));
  assert.deepStrictEqual(prompts.map(p => p.scene), [2, 3]);
  fs.writeFileSync(path.join(dir, 'scenes', 's01.png'), PNG);
  fs.writeFileSync(path.join(dir, 'scenes', 's02.png'), PNG);
  assert.strictEqual((await generateScenes({ artifacts: dir, profile: 'longform', log: quiet, env })).provider, 'manual');
});
