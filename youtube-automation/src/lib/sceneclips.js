const fs = require('fs');
const path = require('path');
const { ffmpeg, duration } = require('./ffmpeg');

const VIDEO = /\.(mp4|mov|webm)$/i;
const IMAGE = /\.(png|jpe?g)$/i;

// Groups files in scenes/ by scene number: s00.jpg, s00.mp4, s03-1.mp4, s03-2.mp4 ...
// A scene with any video uses its videos (in name order); otherwise its first image.
function groupScenes(files) {
  const groups = new Map();
  for (const f of files.slice().sort()) {
    const m = /^s(\d+)(?:[-_.][^.]*)?\.(png|jpe?g|mp4|mov|webm)$/i.exec(f);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (!groups.has(n)) groups.set(n, []);
    groups.get(n).push(f);
  }
  return [...groups.keys()].sort((a, b) => a - b).map(n => {
    const list = groups.get(n);
    const videos = list.filter(f => VIDEO.test(f));
    return videos.length ? { index: n, kind: 'video', files: videos } : { index: n, kind: 'image', files: [list.find(f => IMAGE.test(f))] };
  });
}

// Builds exactly `seconds` of silent video at the output size from one or more source clips:
// clips are joined in order; if the result is short it is slowed down (at most 1.4x) and then
// looped forward-and-backward ("boomerang") so the motion never jumps; if long it is trimmed.
async function videoSceneClip(files, seconds, { width, height, fps }, work, out) {
  const frames = Math.max(1, Math.round(seconds * fps));
  const fit = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps},format=yuv420p`;
  const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-an'];
  const norm = [];
  for (const [i, f] of files.entries()) {
    const o = path.join(work, `${path.basename(out, '.mp4')}-n${i}.mp4`);
    await ffmpeg(['-i', f, '-vf', fit, ...enc, o]);
    norm.push(o);
  }
  let joined = norm[0];
  if (norm.length > 1) {
    const list = path.join(work, `${path.basename(out, '.mp4')}-list.txt`);
    fs.writeFileSync(list, norm.map(n => `file '${n.replace(/'/g, "'\\''")}'`).join('\n'));
    joined = path.join(work, `${path.basename(out, '.mp4')}-joined.mp4`);
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, ...enc, joined]);
  }
  const have = await duration(joined);
  if (have >= seconds) {
    await ffmpeg(['-i', joined, '-frames:v', String(frames), ...enc, out]);
    return { sourceSeconds: have, mode: 'trim' };
  }
  const slow = Math.min(1.4, seconds / have);
  const slowed = path.join(work, `${path.basename(out, '.mp4')}-slow.mp4`);
  await ffmpeg(['-i', joined, '-vf', `setpts=PTS*${slow.toFixed(4)},fps=${fps}`, ...enc, slowed]);
  if (have * slow >= seconds) {
    await ffmpeg(['-i', slowed, '-frames:v', String(frames), ...enc, out]);
    return { sourceSeconds: have, mode: `slow x${slow.toFixed(2)}` };
  }
  const boom = path.join(work, `${path.basename(out, '.mp4')}-boom.mp4`);
  await ffmpeg(['-i', slowed, '-filter_complex', '[0:v]split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', ...enc, boom]);
  await ffmpeg(['-stream_loop', '-1', '-i', boom, '-frames:v', String(frames), ...enc, out]);
  return { sourceSeconds: have, mode: `slow x${slow.toFixed(2)} + boomerang` };
}

module.exports = { groupScenes, videoSceneClip };
