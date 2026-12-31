const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { groupScenes, videoSceneClip } = require('../src/lib/sceneclips');
const assemble = require('../src/stages/assemble');

const ff = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const dur = f => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));
const size = f => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim();
const clip = (file, seconds, w = 320, h = 240) =>
  ff(['-f', 'lavfi', '-i', `testsrc=size=${w}x${h}:rate=24:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=duration=${seconds}`, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);

test('groupScenes: videos win over images, several clips per scene, ordered by scene number', () => {
  const g = groupScenes(['s02.jpg', 's00.png', 's01.jpg', 's01-b.mp4', 's01-a.mp4', 'notes.txt', 's10.png']);
  assert.deepStrictEqual(g.map(x => [x.index, x.kind, x.files]), [
    [0, 'image', ['s00.png']], [1, 'video', ['s01-a.mp4', 's01-b.mp4']], [2, 'image', ['s02.jpg']], [10, 'image', ['s10.png']]]);
});

test('videoSceneClip fits any source length to the scene: trim, slow, or boomerang', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-'));
  const long = path.join(dir, 'long.mp4'), short = path.join(dir, 'short.mp4'), tiny = path.join(dir, 'tiny.mp4');
  clip(long, 6); clip(short, 3); clip(tiny, 1);
  const opts = { width: 640, height: 360, fps: 24 };
  for (const [files, secs, mode] of [[[long], 4, /trim/], [[short], 4, /slow/], [[tiny], 5, /boomerang/], [[short, tiny], 8, /boomerang|slow/]]) {
    const out = path.join(dir, `o-${secs}-${path.basename(files[0])}`);
    const r = await videoSceneClip(files, secs, opts, dir, out);
    assert.match(r.mode, mode);
    assert.ok(Math.abs(dur(out) - secs) < 0.15, `${r.mode}: ${dur(out)} vs ${secs}`);
    assert.strictEqual(size(out), '640,360');
  }
});

test('assemble mixes motion clips and still pictures and matches the narration length', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asm-'));
  fs.mkdirSync(path.join(dir, 'scenes'));
  clip(path.join(dir, 'scenes', 's00.mp4'), 2.5, 480, 270);      // motion, shorter than its scene
  clip(path.join(dir, 'scenes', 's01-a.mp4'), 2, 480, 270);      // two motion clips in one scene
  clip(path.join(dir, 'scenes', 's01-b.mp4'), 2, 480, 270);
  ff(['-f', 'lavfi', '-i', 'color=c=orange:s=800x500', '-frames:v', '1', path.join(dir, 'scenes', 's02.jpg')]);
  ff(['-f', 'lavfi', '-i', 'sine=frequency=300:duration=9', path.join(dir, 'narration.wav')]);
  fs.writeFileSync(path.join(dir, 'timings.json'), JSON.stringify([{ start: 0, end: 3, speech: 2.6 }, { start: 3, end: 6, speech: 2.6 }, { start: 6, end: 9, speech: 2.6 }]));
  const r = await assemble({ artifacts: dir, profile: { video: { width: 640, height: 360, fps: 24 } } });
  assert.strictEqual(r.scenes, 3);
  assert.ok(Math.abs(dur(path.join(dir, 'video.mp4')) - 9) < 0.5);
});

test('a -rev file plays backwards, so clips from one picture join without a jump', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rev-'));
  const src = path.join(dir, 's00-1-rev.mp4');
  // a counter clip: the frame content changes steadily, so first/last frames differ a lot
  ff(['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src]);
  const out = path.join(dir, 'out.mp4');
  await videoSceneClip([src], 3, { width: 320, height: 240, fps: 24 }, dir, out);
  const grab = (file, args, png) => ff([...args, '-i', file, '-frames:v', '1', png]);
  grab(src, ['-sseof', '-0.05'], path.join(dir, 'src_last.png'));
  grab(out, [], path.join(dir, 'out_first.png'));
  grab(src, [], path.join(dir, 'src_first.png'));
  const psnr = (a, b) => {
    const r = require('child_process').spawnSync('ffmpeg', ['-i', a, '-i', b, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
    return parseFloat(/average:([\d.]+|inf)/.exec(r.stderr)[1]);
  };
  assert.ok(psnr(path.join(dir, 'out_first.png'), path.join(dir, 'src_last.png')) > 25, 'reversed clip starts on the source\'s last frame');
  assert.ok(psnr(path.join(dir, 'out_first.png'), path.join(dir, 'src_first.png')) < 20, 'and not on its first frame');
});
