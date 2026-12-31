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
    // a file with "-rev" in its name plays backwards, so two clips cut from the same picture
    // can be joined on that picture: s03-1-rev.mp4 (ends on the picture) then s03-2.mp4 (starts on it)
    const reversed = /-rev\./i.test(path.basename(f));
    await ffmpeg(['-i', f, '-vf', reversed ? `${fit},reverse` : fit, ...enc, o]);
    norm.push(o);
  }
  let joined = norm[0];
  if (norm.length > 1) {
    // Join with a short crossfade: generated clips drift slightly from the picture they start on,
    // so a hard cut would pop. Each fade eats FADE seconds of overlap.
    const FADE = 0.5;
    const lens = [];
    for (const n of norm) lens.push(await duration(n));
    const parts = [];
    let soFar = lens[0];
    let prev = '[0:v]';
    for (let k = 1; k < norm.length; k++) {
      const label = k === norm.length - 1 ? '[v]' : `[x${k}]`;
      parts.push(`${prev}[${k}:v]xfade=transition=fade:duration=${FADE}:offset=${(soFar - FADE).toFixed(3)}${label}`);
      soFar += lens[k] - FADE;
      prev = label;
    }
    joined = path.join(work, `${path.basename(out, '.mp4')}-joined.mp4`);
    await ffmpeg([...norm.flatMap(n => ['-i', n]), '-filter_complex', parts.join(';'), '-map', '[v]', ...enc, joined]);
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
