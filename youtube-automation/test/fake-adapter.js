// Stand-in for real stage adapters: fabricates each stage's artifacts with ffmpeg.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const dir = process.env.ARTIFACTS_DIR;
const stage = process.env.STAGE;
const ff = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

if (process.env.FAIL_STAGE === stage && !fs.existsSync(path.join(dir, `.failed-${stage}`))) {
  fs.writeFileSync(path.join(dir, `.failed-${stage}`), '1');
  console.error('forced failure');
  process.exit(1);
}
if (stage === 'research') fs.writeFileSync(path.join(dir, 'research.json'), '{}');
if (stage === 'script') {
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify({ scenes: [
    { heading: 'a', narration: 'one two three four five six seven eight nine ten' },
    { heading: 'b', narration: 'short line' },
    { heading: 'c', narration: 'the last scene has some words too' }] }));
  fs.writeFileSync(path.join(dir, 'metadata.json'), process.env.BAD_METADATA
    ? JSON.stringify({ title: '', categoryId: 'x' })
    : JSON.stringify({ title: 'Test video', description: 'd', tags: ['a', 'b', 'c'] }));
}
if (stage === 'narration') {
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', path.join(dir, 'narration.wav')]);
  fs.writeFileSync(path.join(dir, 'timings.json'), JSON.stringify([
    { start: 0, end: 3, speech: 2.6 }, { start: 3, end: 4, speech: 0.8 }, { start: 4, end: 6, speech: 1.6 }]));
}
if (stage === 'visuals') {
  fs.mkdirSync(path.join(dir, 'scenes'), { recursive: true });
  ['red', 'green', 'blue'].forEach((c, i) =>
    ff(['-f', 'lavfi', '-i', `color=c=${c}:s=640x360`, '-frames:v', '1', path.join(dir, 'scenes', `s${i}.png`)]));
}
if (stage === 'publish') fs.writeFileSync(path.join(dir, 'publish-result.json'), JSON.stringify({ privacy: 'private' }));
