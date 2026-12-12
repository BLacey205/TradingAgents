const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const orchestrator = require('../src/orchestrator');
const base = require('../pipeline.config.json');

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-'));
  const adapter = ['node', path.join(__dirname, 'fake-adapter.js')];
  const config = JSON.parse(JSON.stringify(base));
  for (const stage of ['research', 'script', 'narration', 'visuals', 'publish']) config.stages[stage].command = adapter;
  config.profiles.longform.shorts = { count: 2, seconds: 2 };
  config.profiles.longform.video = { width: 640, height: 360, fps: 15 };
  return { root, config };
}
const quiet = () => {};

test('longform run pauses at review, resumes after approval and completes', async () => {
  const { root, config } = setup();
  const args = { config, root, profile: 'longform', topic: 't', runId: 'a', log: quiet };
  const first = await orchestrator.run(args);
  assert.strictEqual(first.status, 'paused');
  assert.strictEqual(first.stage, 'review');

  // publish must not run before approval
  assert.ok(!fs.existsSync(path.join(first.dir, 'artifacts', 'publish-result.json')));

  orchestrator.approve({ config, root, runId: 'a', stage: 'review' });
  const second = await orchestrator.run(args);
  assert.strictEqual(second.status, 'complete');
  const art = path.join(first.dir, 'artifacts');
  assert.ok(fs.existsSync(path.join(art, 'video.mp4')));
  assert.ok(fs.existsSync(path.join(art, 'shorts', 'short-2.mp4')));
  assert.ok(fs.existsSync(path.join(art, 'metadata.normalized.json')));
  assert.ok(fs.existsSync(path.join(art, 'video_nocaps.mp4')));
  assert.match(fs.readFileSync(path.join(art, 'captions.srt'), 'utf8'), /one two three four five six/);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(art, 'shorts', 'clips.json'), 'utf8'))[0].captions > 0, true);
});

test('a done stage whose artifact was deleted is regenerated on resume', async () => {
  const { root, config } = setup();
  const args = { config, root, profile: 'longform', topic: 't', runId: 'b', log: quiet };
  await orchestrator.run(args);
  const file = path.join(root, 'runs', 'b', 'artifacts', 'narration.wav');
  fs.rmSync(file);
  const lines = [];
  await orchestrator.run({ ...args, log: l => lines.push(l) });
  assert.ok(lines.some(l => l.startsWith('run    narration')));
  assert.ok(fs.existsSync(file));
});

test('a failing stage is retried once and then succeeds', async () => {
  const { root, config } = setup();
  process.env.FAIL_STAGE = 'research';
  try {
    const result = await orchestrator.run({ config, root, profile: 'longform', topic: 't', runId: 'c', log: quiet });
    assert.strictEqual(result.status, 'paused');
    assert.strictEqual(orchestrator.status({ config, root, runId: 'c' }).stages.research.attempts, 2);
  } finally { delete process.env.FAIL_STAGE; }
});

test('invalid metadata fails the metadata stage and blocks review', async () => {
  const { root, config } = setup();
  process.env.BAD_METADATA = '1';
  try {
    const result = await orchestrator.run({ config, root, profile: 'longform', topic: 't', runId: 'd', log: quiet });
    assert.strictEqual(result.status, 'failed');
    assert.strictEqual(result.stage, 'metadata');
  } finally { delete process.env.BAD_METADATA; }
});

test('an unconfigured command stage fails with a clear message', async () => {
  const { root, config } = setup();
  config.stages.research.command = null;
  const result = await orchestrator.run({ config, root, profile: 'longform', topic: 't', runId: 'e', log: quiet });
  assert.strictEqual(result.status, 'failed');
  assert.match(result.error, /not configured/);
});

test('approve refuses a stage that is not awaiting approval', async () => {
  const { root, config } = setup();
  await orchestrator.run({ config, root, profile: 'longform', topic: 't', runId: 'f', log: quiet });
  assert.throws(() => orchestrator.approve({ config, root, runId: 'f', stage: 'publish' }), /not awaiting/);
});

test('shorts profile produces a vertical video', async () => {
  const { root, config } = setup();
  config.profiles.shorts.video = { width: 360, height: 640, fps: 15 };
  const args = { config, root, profile: 'shorts', topic: 't', runId: 'g', log: quiet };
  await orchestrator.run(args);
  orchestrator.approve({ config, root, runId: 'g', stage: 'review' });
  assert.strictEqual((await orchestrator.run(args)).status, 'complete');
  const size = require('child_process').execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(root, 'runs', 'g', 'artifacts', 'video.mp4')]).toString().trim();
  assert.strictEqual(size, '360,640');
});

test('assemble handles mixed PNG/JPEG scenes of different sizes without truncating', async () => {
  const { root, config } = setup();
  const args = { config, root, profile: 'longform', topic: 't', runId: 'h', log: quiet };
  await orchestrator.run(args);
  const art = path.join(root, 'runs', 'h', 'artifacts');
  const { execFileSync } = require('child_process');
  // replace the last two scenes with JPEGs of another size
  for (const n of ['s1', 's2']) {
    fs.rmSync(path.join(art, 'scenes', `${n}.png`));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=orange:s=800x500', '-frames:v', '1', path.join(art, 'scenes', `${n}.jpg`)]);
  }
  fs.rmSync(path.join(art, 'video.mp4'));
  const state = require('../src/lib/state');
  const saved = state.load(path.join(root, 'runs', 'h'));
  saved.stages.assemble.status = 'pending';
  state.save(path.join(root, 'runs', 'h'), saved);
  await orchestrator.run(args);
  const seconds = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(art, 'video.mp4')]));
  assert.ok(Math.abs(seconds - 6) < 1, `video was ${seconds}s`);
});
