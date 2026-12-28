const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const { main } = require('../adapters/gemini-script');
const shorts = require('../src/stages/shorts');

const realOverrides = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'brand1', 'overrides.json'), 'utf8'));
const channel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'channel.json'), 'utf8'));
const words = n => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

test('overrides file is internally consistent with channel.json', () => {
  assert.strictEqual(realOverrides.outline.length, 7);
  assert.ok(realOverrides.metadata.description.includes(channel.offer.url));
  assert.ok(!JSON.stringify(realOverrides).includes('OFFER_URL_PLACEHOLDER'));
  // Short groups are contiguous and cover scenes 1..7 once
  const groups = realOverrides.shorts.map(s => s.scenes);
  assert.deepStrictEqual(groups, [[1, 2], [3, 4], [5, 7]]);
  for (const s of realOverrides.shorts) {
    assert.ok(s.title.length <= 100);
    assert.ok(!/https?:\/\//.test(s.description), 'Shorts descriptions carry no link');
  }
});

test('outline fixes headings, visuals and exact metadata; script is pinned and reused', async () => {
  let calls = 0, prompt = '';
  const server = http.createServer((req, res) => {
    let b = '';
    req.on('data', c => b += c);
    req.on('end', () => {
      calls++;
      prompt = JSON.parse(b).contents[0].parts[0].text;
      const out = { angle: 'a', title: 'MODEL TITLE', description: 'model desc', tags: ['a', 'b', 'c'], fictional: ['Clara'], real_brand_claims: [],
        scenes: Array.from({ length: 7 }, (_, i) => ({ heading: `model ${i}`, narration: words(40), visual: 'model visual' })) };
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
    });
  });
  await new Promise(r => server.listen(0, r));
  try {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-'));
    const overridesFile = path.join(tmp, 'overrides.json');
    fs.writeFileSync(overridesFile, JSON.stringify(realOverrides));
    const env = { PROFILE: 'longform', TOPIC: 't', GEMINI_API_KEY: 'k', GEMINI_BASE_URL: `http://127.0.0.1:${server.address().port}`, OVERRIDES_FILE: overridesFile };

    const a = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-a-'));
    await main({ ...env, ARTIFACTS_DIR: a, STAGE: 'research' });
    await main({ ...env, ARTIFACTS_DIR: a, STAGE: 'script' });
    assert.match(prompt, /EXACTLY these 7 scenes/);
    assert.match(prompt, /Meet Mallow/);
    const script = JSON.parse(fs.readFileSync(path.join(a, 'script.json'), 'utf8'));
    assert.deepStrictEqual(script.scenes.map(s => s.heading), realOverrides.outline.map(o => o.heading));
    assert.deepStrictEqual(script.scenes.map(s => s.visual), realOverrides.outline.map(o => o.visual));
    const meta = JSON.parse(fs.readFileSync(path.join(a, 'metadata.json'), 'utf8'));
    assert.strictEqual(meta.title, realOverrides.metadata.title);
    assert.strictEqual(meta.description, realOverrides.metadata.description);
    assert.ok(fs.existsSync(path.join(tmp, 'script.pinned.json')));

    // a fresh run dir reuses the pinned script without calling the model
    const b = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-b-'));
    await main({ ...env, ARTIFACTS_DIR: b, STAGE: 'script' });
    assert.strictEqual(calls, 1);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(b, 'script.json'), 'utf8')).scenes, script.scenes);
  } finally { server.close(); }
});

test('Shorts use the explicit scene groups and exact titles and descriptions', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=15:duration=21',
    '-f', 'lavfi', '-i', 'sine=frequency=300:duration=21', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'video_nocaps.mp4')]);
  fs.writeFileSync(path.join(dir, 'timings.json'), JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ start: i * 3, end: (i + 1) * 3, speech: 2.6 }))));
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify({ fictional: ['Clara'], scenes: realOverrides.outline.map(o => ({ heading: o.heading, narration: 'one two three four five six' })) }));
  fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ title: 'Long', tags: ['a', 'b', 'c'] }));
  fs.writeFileSync(path.join(dir, 'overrides.json'), JSON.stringify(realOverrides));
  fs.writeFileSync(path.join(dir, 'captions.json'), JSON.stringify([{ start: 0.2, end: 2, text: 'hello there' }, { start: 7, end: 9, text: 'again' }]));
  await shorts({ artifacts: dir, profile: { shorts: { count: 3 } } });
  const clips = JSON.parse(fs.readFileSync(path.join(dir, 'shorts', 'clips.json'), 'utf8'));
  assert.deepStrictEqual(clips.map(c => c.scenes), [[1, 2], [3, 4], [5, 7]]);
  assert.deepStrictEqual(clips.map(c => c.seconds), [6, 6, 9]);
  realOverrides.shorts.forEach((s, i) => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'shorts', `short-${i + 1}.metadata.json`), 'utf8'));
    assert.strictEqual(m.title, s.title);
    assert.strictEqual(m.description, s.description);
  });
});
