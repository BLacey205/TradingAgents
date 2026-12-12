const fs = require('fs');
const path = require('path');
const { ffmpeg, duration } = require('../lib/ffmpeg');
const { toSrt, window } = require('../lib/captions');
const { burn } = require('../lib/burn');

// Cuts evenly spaced vertical 9:16 clips from the caption-free long video and burns captions
// back in for the vertical layout (burned-in 16:9 captions would be cropped off). Clips are
// drafts: they still go through review before anything is published.
module.exports = async function shorts(ctx) {
  const plain = path.join(ctx.artifacts, 'video_nocaps.mp4');
  const video = fs.existsSync(plain) ? plain : path.join(ctx.artifacts, 'video.mp4');
  if (!fs.existsSync(video)) throw new Error('video.mp4 is missing');
  const cuesFile = path.join(ctx.artifacts, 'captions.json');
  const cues = fs.existsSync(cuesFile) ? JSON.parse(fs.readFileSync(cuesFile, 'utf8')) : [];

  const { count = 3, seconds = 45 } = ctx.profile.shorts || {};
  const total = await duration(video);
  const length = Math.min(seconds, total);
  const out = path.join(ctx.artifacts, 'shorts');
  fs.mkdirSync(out, { recursive: true });
  const clips = [];
  for (let i = 0; i < count; i++) {
    const start = count === 1 ? 0 : ((total - length) * i) / (count - 1);
    const file = path.join(out, `short-${i + 1}.mp4`);
    const raw = path.join(out, `.raw-${i + 1}.mp4`);
    await ffmpeg(['-ss', start.toFixed(2), '-t', length.toFixed(2), '-i', video,
      '-vf', 'crop=ih*9/16:ih,scale=1080:1920,format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', raw]);
    const inside = window(cues, start, start + length);
    if (inside.length) {
      const srt = path.join(out, `.short-${i + 1}.srt`);
      fs.writeFileSync(srt, toSrt(inside));
      await burn(raw, srt, file, { vertical: true });
      fs.rmSync(srt);
    } else {
      fs.renameSync(raw, file);
    }
    fs.rmSync(raw, { force: true });
    clips.push({ file: path.relative(ctx.artifacts, file), start: +start.toFixed(2), seconds: +length.toFixed(2), captions: inside.length });
  }
  fs.writeFileSync(path.join(out, 'clips.json'), JSON.stringify(clips, null, 2));
  return { clips: clips.length };
};
